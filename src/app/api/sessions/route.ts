import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser } from "@/lib/auth";
import { getPool, withTransaction } from "@/lib/db";
import { generateSequentialCode } from "@/lib/codegen";

export async function GET() {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (user.role === "murid") {
      return NextResponse.json(
        { error: "Halaman sesi QR khusus untuk Guru dan Admin." },
        { status: 403 }
      );
    }

    const pool = getPool();

    const csSql =
      user.role === "admin"
        ? `SELECT cs.id, c.classname, sub.subjectname, t.fullname AS teachername, cs.scheduleinfo
           FROM classsubjects cs
           JOIN classes c ON c.id = cs.classid
           JOIN subjects sub ON sub.id = cs.subjectid
           JOIN users t ON t.id = cs.teacherid
           ORDER BY c.classname ASC, sub.subjectname ASC`
        : `SELECT cs.id, c.classname, sub.subjectname, t.fullname AS teachername, cs.scheduleinfo
           FROM classsubjects cs
           JOIN classes c ON c.id = cs.classid
           JOIN subjects sub ON sub.id = cs.subjectid
           JOIN users t ON t.id = cs.teacherid
           WHERE cs.teacherid = $1
           ORDER BY c.classname ASC, sub.subjectname ASC`;

    const csRes = await pool.query(
      csSql,
      user.role === "admin" ? [] : [user.id]
    );

    const sessSql =
      user.role === "admin"
        ? `SELECT s.id, s.sessioncode, s.topic, s.status, s.lateminutes, s.startedat, s.latethreshold, s.closedat,
                  c.classname, sub.subjectname, t.fullname AS teachername,
                  (SELECT COUNT(*)::int FROM attendances a WHERE a.sessionid = s.id) AS attendee_count
           FROM sessions s
           JOIN classsubjects cs ON cs.id = s.classsubjectid
           JOIN classes c ON c.id = cs.classid
           JOIN subjects sub ON sub.id = cs.subjectid
           JOIN users t ON t.id = s.teacherid
           ORDER BY s.startedat DESC
           LIMIT 25`
        : `SELECT s.id, s.sessioncode, s.topic, s.status, s.lateminutes, s.startedat, s.latethreshold, s.closedat,
                  c.classname, sub.subjectname, t.fullname AS teachername,
                  (SELECT COUNT(*)::int FROM attendances a WHERE a.sessionid = s.id) AS attendee_count
           FROM sessions s
           JOIN classsubjects cs ON cs.id = s.classsubjectid
           JOIN classes c ON c.id = cs.classid
           JOIN subjects sub ON sub.id = cs.subjectid
           JOIN users t ON t.id = s.teacherid
           WHERE s.teacherid = $1
           ORDER BY s.startedat DESC
           LIMIT 25`;

    const sessRes = await pool.query(
      sessSql,
      user.role === "admin" ? [] : [user.id]
    );

    return NextResponse.json({
      classSubjects: csRes.rows,
      sessions: sessRes.rows,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat daftar sesi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (user.role === "murid") {
      return NextResponse.json(
        { error: "Hanya Guru atau Admin yang dapat membuka sesi QR." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const classsubjectid = Number(body?.classsubjectid);
    const topic = String(body?.topic ?? "").trim() || "Pertemuan Kelas";
    const lateminutes = Math.max(1, Math.min(180, Number(body?.lateminutes ?? 15)));

    if (!classsubjectid || Number.isNaN(classsubjectid)) {
      return NextResponse.json(
        { error: "Silakan pilih Kelas dan Mata Pelajaran terlebih dahulu." },
        { status: 400 }
      );
    }

    const created = await withTransaction(async (client) => {
      const csRes = await client.query<{ id: number; teacherid: number }>(
        `SELECT id, teacherid FROM classsubjects WHERE id = $1 LIMIT 1`,
        [classsubjectid]
      );
      const cs = csRes.rows[0];
      if (!cs) {
        throw new Error("Kelas & Mata Pelajaran tidak ditemukan.");
      }
      if (user.role === "guru" && cs.teacherid !== user.id) {
        throw new Error("Anda tidak terdaftar sebagai pengampu pada kelas/mapel ini.");
      }

      // Close previous active session for this classsubject so there is only 1 live QR stream per class-subject
      await client.query(
        `UPDATE sessions
         SET status = 'closed', closedat = NOW()
         WHERE classsubjectid = $1 AND status = 'active'`,
        [classsubjectid]
      );

      const sessioncode = await generateSequentialCode(client, {
        table: "sessions",
        column: "sessioncode",
        mode: "daily",
        prefix: "ABS",
      });

      const sessRes = await client.query<{
        id: number;
        sessioncode: string;
        startedat: string;
        latethreshold: string;
      }>(
        `INSERT INTO sessions (sessioncode, classsubjectid, teacherid, topic, status, lateminutes, startedat, latethreshold)
         VALUES ($1, $2, $3, $4, 'active', $5::integer, NOW(), NOW() + make_interval(mins => $5::integer))
         RETURNING id, sessioncode, startedat, latethreshold`,
        [sessioncode, classsubjectid, cs.teacherid, topic, lateminutes]
      );
      const sess = sessRes.rows[0];

      const rawToken = `MYABS-${sess.id}-${crypto.randomBytes(12).toString("hex")}`;
      await client.query(
        `INSERT INTO qrtokens (sessionid, token, seqno, isused, expiresat)
         VALUES ($1, $2, 1, false, NOW() + INTERVAL '60 seconds')`,
        [sess.id, rawToken]
      );

      return {
        id: sess.id,
        sessioncode: sess.sessioncode,
        token: rawToken,
      };
    });

    return NextResponse.json({ session: created }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat sesi absensi.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
