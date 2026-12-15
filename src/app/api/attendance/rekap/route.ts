import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser } from "@/lib/auth";
import { getPool } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    const status = (searchParams.get("status") || "").trim();
    const classid = Number(searchParams.get("classid") || 0);
    const dateFrom = (searchParams.get("dateFrom") || "").trim();
    const dateTo = (searchParams.get("dateTo") || "").trim();
    const format = (searchParams.get("format") || "json").trim();
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const limit = Math.min(50, Math.max(5, Number(searchParams.get("limit") || 12)));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];
    const pushParam = (val: unknown) => {
      params.push(val);
      return `$${params.length}`;
    };

    if (user.role === "murid") {
      conditions.push(`a.studentid = ${pushParam(user.id)}`);
    } else if (user.role === "guru") {
      conditions.push(`s.teacherid = ${pushParam(user.id)}`);
    }

    if (status && status !== "all") {
      conditions.push(`a.status = ${pushParam(status)}`);
    }

    if (classid > 0) {
      conditions.push(`cs.classid = ${pushParam(classid)}`);
    }

    if (dateFrom) {
      conditions.push(
        `(a.scannedat AT TIME ZONE 'Asia/Jakarta')::date >= ${pushParam(dateFrom)}::date`
      );
    }

    if (dateTo) {
      conditions.push(
        `(a.scannedat AT TIME ZONE 'Asia/Jakarta')::date <= ${pushParam(dateTo)}::date`
      );
    }

    if (q) {
      const p = pushParam(`%${q.toLowerCase()}%`);
      conditions.push(
        `(LOWER(st.fullname) LIKE ${p} OR LOWER(st.identitynumber) LIKE ${p} OR LOWER(sub.subjectname) LIKE ${p} OR LOWER(a.attendancecode) LIKE ${p})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const baseJoin = `
      FROM attendances a
      JOIN sessions s ON s.id = a.sessionid
      JOIN classsubjects cs ON cs.id = s.classsubjectid
      JOIN classes c ON c.id = cs.classid
      JOIN subjects sub ON sub.id = cs.subjectid
      JOIN users t ON t.id = s.teacherid
      JOIN users st ON st.id = a.studentid
    `;

    const pool = getPool();

    if (format === "csv") {
      const csvRes = await pool.query<{
        attendancecode: string;
        scannedat: string;
        studentname: string;
        identitynumber: string;
        classname: string;
        subjectname: string;
        teachername: string;
        status: string;
        note: string;
      }>(
        `SELECT a.attendancecode,
                TO_CHAR(a.scannedat AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI:SS') AS scannedat,
                st.fullname AS studentname,
                COALESCE(st.identitynumber, '') AS identitynumber,
                c.classname, sub.subjectname, t.fullname AS teachername,
                a.status, COALESCE(a.note, '') AS note
         ${baseJoin}
         ${whereClause}
         ORDER BY a.scannedat DESC
         LIMIT 1000`,
        params
      );

      const header = "Kode Absen,Waktu (WIB),Nama Murid,NIS,Kelas,Mata Pelajaran,Guru,Status,Catatan";
      const rows = csvRes.rows.map((r) =>
        [
          r.attendancecode,
          r.scannedat,
          r.studentname,
          r.identitynumber,
          r.classname,
          r.subjectname,
          r.teachername,
          r.status.toUpperCase(),
          r.note,
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(",")
      );
      const csvContent = "\uFEFF" + [header, ...rows].join("\n");
      return new NextResponse(csvContent, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="rekap-my-absensi.csv"',
        },
      });
    }

    const countRes = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total ${baseJoin} ${whereClause}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const limitParam = pushParam(limit);
    const offsetParam = pushParam(offset);
    const dataRes = await pool.query(
      `SELECT a.id, a.attendancecode, a.status, a.scannedat, COALESCE(a.note, '') AS note,
              s.id AS sessionid, s.sessioncode, COALESCE(s.topic, '') AS topic,
              c.id AS classid, c.classname, sub.subjectname,
              t.fullname AS teachername,
              st.id AS studentid, st.fullname AS studentname, COALESCE(st.identitynumber, '') AS identitynumber
       ${baseJoin}
       ${whereClause}
       ORDER BY a.scannedat DESC
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      params
    );

    const classesRes = await pool.query(`SELECT id, classname FROM classes ORDER BY classname ASC`);

    return NextResponse.json({
      items: dataRes.rows,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      classes: classesRes.rows,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat rekap absensi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
