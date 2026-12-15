import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { generateSequentialCode } from "@/lib/codegen";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
    }
    if (user.role !== "murid") {
      return NextResponse.json(
        { error: "Halaman Scan QR khusus digunakan oleh akun Murid." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const rawToken = String(body?.token ?? "").trim();
    if (!rawToken) {
      return NextResponse.json(
        { error: "Kode QR kosong atau tidak terbaca." },
        { status: 400 }
      );
    }

    const result = await withTransaction(async (client) => {
      // 1. Atomic single-use claim: only 1 student can claim an unused, non-expired token!
      const claimRes = await client.query<{
        id: number;
        sessionid: number;
        seqno: number;
      }>(
        `UPDATE qrtokens
         SET isused = true, usedby = $1, usedat = NOW()
         WHERE token = $2 AND isused = false AND expiresat > NOW()
         RETURNING id, sessionid, seqno`,
        [user.id, rawToken]
      );

      const claimed = claimRes.rows[0];
      if (!claimed) {
        // Provide clear diagnosis why QR failed
        const checkRes = await client.query<{
          isused: boolean;
          expired: boolean;
        }>(
          `SELECT isused, (expiresat <= NOW()) AS expired
           FROM qrtokens WHERE token = $1 LIMIT 1`,
          [rawToken]
        );
        const existing = checkRes.rows[0];
        if (!existing) {
          throw new Error("Kode QR tidak dikenali oleh sistem My Absensi.");
        }
        if (existing.isused) {
          throw new Error(
            "QR ini sudah dipakai murid lain! Silakan arahkan kamera ke QR baru yang tampil di layar guru."
          );
        }
        throw new Error(
          "Kode QR sudah kedaluwarsa (lewat 60 detik). Silakan scan QR terbaru di layar guru."
        );
      }

      // 2. Validate active session & student's class membership
      const sessRes = await client.query<{
        id: number;
        sessioncode: string;
        status: string;
        latethreshold: string;
        islate: boolean;
        classid: number;
        classname: string;
        subjectname: string;
        teachername: string;
      }>(
        `SELECT s.id, s.sessioncode, s.status, s.latethreshold,
                (NOW() > s.latethreshold) AS islate,
                cs.classid, c.classname, sub.subjectname, t.fullname AS teachername
         FROM sessions s
         JOIN classsubjects cs ON cs.id = s.classsubjectid
         JOIN classes c ON c.id = cs.classid
         JOIN subjects sub ON sub.id = cs.subjectid
         JOIN users t ON t.id = s.teacherid
         WHERE s.id = $1
         LIMIT 1`,
        [claimed.sessionid]
      );
      const sess = sessRes.rows[0];
      if (!sess || sess.status !== "active") {
        throw new Error("Sesi absensi sudah ditutup oleh guru.");
      }

      if (user.classid && user.classid !== sess.classid) {
        throw new Error(
          `Sesi ini khusus kelas ${sess.classname}. Kelas Anda tercatat sebagai ${user.classname || "kelas lain"}.`
        );
      }

      // 3. Prevent duplicate attendance for same student in same session
      const dupRes = await client.query<{ id: number }>(
        `SELECT id FROM attendances WHERE sessionid = $1 AND studentid = $2 LIMIT 1`,
        [sess.id, user.id]
      );
      if (dupRes.rows[0]) {
        throw new Error("Anda sudah tercatat absen pada sesi pertemuan ini.");
      }

      // 4. Record attendance
      const status = sess.islate ? "terlambat" : "hadir";
      const attendancecode = await generateSequentialCode(client, {
        table: "attendances",
        column: "attendancecode",
        mode: "daily",
        prefix: "HDR",
      });

      const attRes = await client.query<{
        id: number;
        attendancecode: string;
        status: string;
        scannedat: string;
      }>(
        `INSERT INTO attendances (attendancecode, sessionid, studentid, status, scannedat, qrtokenid, note)
         VALUES ($1, $2, $3, $4, NOW(), $5, $6)
         RETURNING id, attendancecode, status, scannedat`,
        [
          attendancecode,
          sess.id,
          user.id,
          status,
          claimed.id,
          `Scan QR #${claimed.seqno}`,
        ]
      );

      // 5. Immediately burn any lingering unused token & issue the NEXT single-use QR token for the next student!
      await client.query(
        `UPDATE qrtokens SET isused = true WHERE sessionid = $1 AND isused = false`,
        [sess.id]
      );
      const nextSeq = claimed.seqno + 1;
      const nextToken = `MYABS-${sess.id}-${crypto.randomBytes(12).toString("hex")}`;
      await client.query(
        `INSERT INTO qrtokens (sessionid, token, seqno, isused, expiresat)
         VALUES ($1, $2, $3, false, NOW() + INTERVAL '60 seconds')`,
        [sess.id, nextToken, nextSeq]
      );

      return {
        attendancecode: attRes.rows[0].attendancecode,
        status: attRes.rows[0].status,
        scannedat: attRes.rows[0].scannedat,
        classname: sess.classname,
        subjectname: sess.subjectname,
        teachername: sess.teachername,
        sessioncode: sess.sessioncode,
        qrseq: claimed.seqno,
      };
    });

    return NextResponse.json({ ok: true, record: result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses scan QR.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
