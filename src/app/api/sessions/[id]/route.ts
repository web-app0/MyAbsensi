import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { generateSequentialCode } from "@/lib/codegen";
import type { AttendanceStatus } from "@/types";

export async function GET(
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
      return NextResponse.json(
        { error: "Akses QR sesi hanya untuk Guru dan Admin." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const sessionId = Number(id);
    if (!sessionId || Number.isNaN(sessionId)) {
      return NextResponse.json({ error: "ID sesi tidak valid." }, { status: 400 });
    }

    const data = await withTransaction(async (client) => {
      const sessRes = await client.query<{
        id: number;
        sessioncode: string;
        classsubjectid: number;
        classid: number;
        classname: string;
        subjectname: string;
        teacherid: number;
        teachername: string;
        topic: string;
        status: "active" | "closed";
        lateminutes: number;
        startedat: string;
        latethreshold: string;
        closedat: string | null;
      }>(
        `SELECT s.id, s.sessioncode, s.classsubjectid, cs.classid, c.classname,
                sub.subjectname, s.teacherid, t.fullname AS teachername,
                COALESCE(s.topic, '') AS topic, s.status, s.lateminutes,
                s.startedat, s.latethreshold, s.closedat
         FROM sessions s
         JOIN classsubjects cs ON cs.id = s.classsubjectid
         JOIN classes c ON c.id = cs.classid
         JOIN subjects sub ON sub.id = cs.subjectid
         JOIN users t ON t.id = s.teacherid
         WHERE s.id = $1
         LIMIT 1`,
        [sessionId]
      );
      const session = sessRes.rows[0];
      if (!session) {
        throw new Error("Sesi absensi tidak ditemukan.");
      }
      if (user.role === "guru" && session.teacherid !== user.id) {
        throw new Error("Anda tidak memiliki izin mengakses sesi guru lain.");
      }

      let activeToken: {
        id: number;
        token: string;
        seqno: number;
        expiresat: string;
        secondsleft: number;
      } | null = null;

      if (session.status === "active") {
        const tokRes = await client.query<{
          id: number;
          token: string;
          seqno: number;
          expiresat: string;
          secondsleft: number;
        }>(
          `SELECT id, token, seqno, expiresat,
                  GREATEST(0, EXTRACT(EPOCH FROM (expiresat - NOW()))::int) AS secondsleft
           FROM qrtokens
           WHERE sessionid = $1 AND isused = false AND expiresat > NOW()
           ORDER BY seqno DESC
           LIMIT 1`,
          [sessionId]
        );

        if (tokRes.rows[0]) {
          activeToken = tokRes.rows[0];
        } else {
          // Auto-issue next token if previous expired without being scanned
          const maxRes = await client.query<{ maxseq: number }>(
            `SELECT COALESCE(MAX(seqno), 0)::int AS maxseq FROM qrtokens WHERE sessionid = $1`,
            [sessionId]
          );
          const nextSeq = (maxRes.rows[0]?.maxseq ?? 0) + 1;
          const newToken = `MYABS-${sessionId}-${crypto.randomBytes(12).toString("hex")}`;
          const insRes = await client.query<{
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
          activeToken = insRes.rows[0];
        }
      }

      const attendeesRes = await client.query<{
        id: number;
        attendancecode: string;
        studentid: number;
        fullname: string;
        identitynumber: string;
        status: AttendanceStatus;
        scannedat: string;
        note: string;
      }>(
        `SELECT a.id, a.attendancecode, a.studentid, u.fullname,
                COALESCE(u.identitynumber, '') AS identitynumber,
                a.status, a.scannedat, COALESCE(a.note, '') AS note
         FROM attendances a
         JOIN users u ON u.id = a.studentid
         WHERE a.sessionid = $1
         ORDER BY a.scannedat DESC`,
        [sessionId]
      );

      const rosterRes = await client.query<{
        id: number;
        fullname: string;
        identitynumber: string;
        status: AttendanceStatus | null;
      }>(
        `SELECT u.id, u.fullname, COALESCE(u.identitynumber, '') AS identitynumber, a.status
         FROM users u
         LEFT JOIN attendances a ON a.studentid = u.id AND a.sessionid = $1
         WHERE u.role = 'murid' AND u.classid = $2 AND u.isactive = true
         ORDER BY u.fullname ASC`,
        [sessionId, session.classid]
      );

      return {
        session,
        activeToken,
        attendees: attendeesRes.rows,
        roster: rosterRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat sesi QR.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(
  req: NextRequest,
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
    const body = await req.json();
    const action = String(body?.action ?? "");

    await withTransaction(async (client) => {
      const sessRes = await client.query<{ id: number; teacherid: number }>(
        `SELECT id, teacherid FROM sessions WHERE id = $1 LIMIT 1`,
        [sessionId]
      );
      const sess = sessRes.rows[0];
      if (!sess) throw new Error("Sesi tidak ditemukan.");
      if (user.role === "guru" && sess.teacherid !== user.id) {
        throw new Error("Anda tidak memiliki akses ke sesi ini.");
      }

      if (action === "close") {
        await client.query(
          `UPDATE sessions SET status = 'closed', closedat = NOW() WHERE id = $1`,
          [sessionId]
        );
        await client.query(
          `UPDATE qrtokens SET isused = true WHERE sessionid = $1 AND isused = false`,
          [sessionId]
        );
      } else if (action === "mark") {
        const studentid = Number(body?.studentid);
        const status = String(body?.status ?? "") as AttendanceStatus;
        const note = String(body?.note ?? "Diubah manual oleh Guru").trim();
        const allowed: AttendanceStatus[] = [
          "hadir",
          "terlambat",
          "izin",
          "sakit",
          "alpha",
        ];
        if (!studentid || !allowed.includes(status)) {
          throw new Error("Data murid atau status kehadiran tidak valid.");
        }

        const existRes = await client.query<{ id: number }>(
          `SELECT id FROM attendances WHERE sessionid = $1 AND studentid = $2`,
          [sessionId, studentid]
        );
        if (existRes.rows[0]) {
          await client.query(
            `UPDATE attendances SET status = $1, note = $2 WHERE id = $3`,
            [status, note, existRes.rows[0].id]
          );
        } else {
          const attendancecode = await generateSequentialCode(client, {
            table: "attendances",
            column: "attendancecode",
            mode: "daily",
            prefix: "HDR",
          });
          await client.query(
            `INSERT INTO attendances (attendancecode, sessionid, studentid, status, scannedat, note)
             VALUES ($1, $2, $3, $4, NOW(), $5)`,
            [attendancecode, sessionId, studentid, status, note]
          );
        }
      } else {
        throw new Error("Aksi sesi tidak dikenal.");
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui sesi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
