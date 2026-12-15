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

    const pool = getPool();
    const [classesRes, subjectsRes, teachersRes, csRes] = await Promise.all([
      pool.query(
        `SELECT c.id, c.classcode, c.classname, c.grade,
                (SELECT COUNT(*)::int FROM users u WHERE u.classid = c.id AND u.role = 'murid') AS studentcount
         FROM classes c
         ORDER BY c.classname ASC`
      ),
      pool.query(`SELECT id, subjectcode, subjectname FROM subjects ORDER BY subjectname ASC`),
      pool.query(
        `SELECT id, usercode, fullname, identitynumber FROM users WHERE role = 'guru' AND isactive = true ORDER BY fullname ASC`
      ),
      pool.query(
        `SELECT cs.id, cs.classid, c.classname, cs.subjectid, sub.subjectname,
                cs.teacherid, t.fullname AS teachername, COALESCE(cs.scheduleinfo, '') AS scheduleinfo
         FROM classsubjects cs
         JOIN classes c ON c.id = cs.classid
         JOIN subjects sub ON sub.id = cs.subjectid
         JOIN users t ON t.id = cs.teacherid
         ORDER BY c.classname ASC, sub.subjectname ASC`
      ),
    ]);

    return NextResponse.json({
      classes: classesRes.rows,
      subjects: subjectsRes.rows,
      teachers: teachersRes.rows,
      classSubjects: csRes.rows,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat data akademik.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const admin = await getSessionUser();
    if (!admin) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (admin.role !== "admin") {
      return NextResponse.json({ error: "Hanya Admin yang diizinkan." }, { status: 403 });
    }

    const body = await req.json();
    const type = String(body?.type ?? "");

    const created = await withTransaction(async (client) => {
      if (type === "class") {
        const classname = String(body?.classname ?? "").trim();
        const grade = String(body?.grade ?? "").trim();
        if (!classname) throw new Error("Nama kelas wajib diisi.");
        const classcode = await generateSequentialCode(client, {
          table: "classes",
          column: "classcode",
          mode: "flat",
          prefix: "KLS",
        });
        const res = await client.query(
          `INSERT INTO classes (classcode, classname, grade) VALUES ($1, $2, $3) RETURNING *`,
          [classcode, classname, grade]
        );
        return res.rows[0];
      }

      if (type === "subject") {
        const subjectname = String(body?.subjectname ?? "").trim();
        if (!subjectname) throw new Error("Nama mata pelajaran wajib diisi.");
        const subjectcode = await generateSequentialCode(client, {
          table: "subjects",
          column: "subjectcode",
          mode: "flat",
          prefix: "MPL",
        });
        const res = await client.query(
          `INSERT INTO subjects (subjectcode, subjectname) VALUES ($1, $2) RETURNING *`,
          [subjectcode, subjectname]
        );
        return res.rows[0];
      }

      if (type === "assign") {
        const classid = Number(body?.classid);
        const subjectid = Number(body?.subjectid);
        const teacherid = Number(body?.teacherid);
        const scheduleinfo = String(body?.scheduleinfo ?? "").trim();
        if (!classid || !subjectid || !teacherid) {
          throw new Error("Pilih kelas, mata pelajaran, dan guru pengampu.");
        }
        const res = await client.query(
          `INSERT INTO classsubjects (classid, subjectid, teacherid, scheduleinfo)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (classid, subjectid)
           DO UPDATE SET teacherid = EXCLUDED.teacherid, scheduleinfo = EXCLUDED.scheduleinfo
           RETURNING *`,
          [classid, subjectid, teacherid, scheduleinfo]
        );
        return res.rows[0];
      }

      throw new Error("Tipe aksi akademik tidak dikenal.");
    });

    return NextResponse.json({ ok: true, item: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan data akademik.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const admin = await getSessionUser();
    if (!admin) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (admin.role !== "admin") {
      return NextResponse.json({ error: "Hanya Admin yang diizinkan." }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");
    const id = Number(searchParams.get("id"));
    if (!id || !type) {
      return NextResponse.json({ error: "Parameter tidak lengkap." }, { status: 400 });
    }

    const pool = getPool();
    if (type === "class") {
      await pool.query(`DELETE FROM classes WHERE id = $1`, [id]);
    } else if (type === "subject") {
      await pool.query(`DELETE FROM subjects WHERE id = $1`, [id]);
    } else if (type === "assign") {
      await pool.query(`DELETE FROM classsubjects WHERE id = $1`, [id]);
    } else {
      return NextResponse.json({ error: "Tipe tidak dikenal." }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghapus data akademik.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
