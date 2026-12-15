import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser } from "@/lib/auth";
import { withTransaction } from "@/lib/db";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (user.role === "murid") {
      return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
    }

    const { id } = await context.params;
    const sessionId = Number(id);

    const activeToken = await withTransaction(async (client) => {
      const sessRes = await client.query<{
        id: number;
        teacherid: number;
        status: string;
      }>(`SELECT id, teacherid, status FROM sessions WHERE id = $1 LIMIT 1`, [
        sessionId,
      ]);
      const sess = sessRes.rows[0];
      if (!sess) throw new Error("Sesi tidak ditemukan.");
      if (user.role === "guru" && sess.teacherid !== user.id) {
        throw new Error("Bukan pemilik sesi.");
      }
      if (sess.status !== "active") {
        throw new Error("Sesi sudah ditutup.");
      }

      await client.query(
        `UPDATE qrtokens SET isused = true WHERE sessionid = $1 AND isused = false`,
        [sessionId]
      );

      const maxRes = await client.query<{ maxseq: number }>(
        `SELECT COALESCE(MAX(seqno), 0)::int AS maxseq FROM qrtokens WHERE sessionid = $1`,
        [sessionId]
      );
      const nextSeq = (maxRes.rows[0]?.maxseq ?? 0) + 1;
      const newToken = `MYABS-${sessionId}-${crypto.randomBytes(12).toString("hex")}`;

      const ins = await client.query<{
        id: number;
        token: string;
        seqno: number;
        expiresat: string;
        secondsleft: number;
      }>(
        `INSERT INTO qrtokens (sessionid, token, seqno, isused, expiresat)
         VALUES ($1, $2, $3, false, NOW() + INTERVAL '60 seconds')
         RETURNING id, token, seqno, expiresat, 60 AS secondsleft`,
        [sessionId, newToken, nextSeq]
      );
      return ins.rows[0];
    });

    return NextResponse.json({ activeToken });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memutar kode QR.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
