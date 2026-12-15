import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser, hashPassword } from "@/lib/auth";
import { getPool, withTransaction } from "@/lib/db";
import { generateSequentialCode } from "@/lib/codegen";
import type { UserRole } from "@/types";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Hanya Admin yang diizinkan." }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const role = (searchParams.get("role") || "").trim();
    const classid = Number(searchParams.get("classid") || 0);
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const limit = Math.min(50, Math.max(5, Number(searchParams.get("limit") || 12)));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];
    const pushParam = (val: unknown) => {
      params.push(val);
      return `$${params.length}`;
    };

    if (role && ["admin", "guru", "murid"].includes(role)) {
      conditions.push(`u.role = ${pushParam(role)}`);
    }
    if (classid > 0) {
      conditions.push(`u.classid = ${pushParam(classid)}`);
    }
    if (q) {
      const p = pushParam(`%${q}%`);
      conditions.push(
        `(LOWER(u.fullname) LIKE ${p} OR LOWER(u.username) LIKE ${p} OR LOWER(u.identitynumber) LIKE ${p} OR LOWER(u.usercode) LIKE ${p})`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const pool = getPool();

    const countRes = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM users u ${where}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const limitParam = pushParam(limit);
    const offsetParam = pushParam(offset);
    const listRes = await pool.query(
      `SELECT u.id, u.usercode, u.username, u.fullname, u.role,
              COALESCE(u.identitynumber, '') AS identitynumber,
              u.classid, c.classname,
              COALESCE(u.phone, '') AS phone,
              COALESCE(u.email, '') AS email,
              COALESCE(u.avatarcolor, '#2D7BE5') AS avatarcolor,
              u.isactive, u.createdat
       FROM users u
       LEFT JOIN classes c ON c.id = u.classid
       ${where}
       ORDER BY u.createdat DESC, u.id DESC
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      params
    );

    return NextResponse.json({
      items: listRes.rows,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat data pengguna.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

interface ImportRow {
  username: string;
  password: string;
  fullname: string;
  role: UserRole;
  identitynumber?: string;
  classname?: string;
  classid?: number | null;
  phone?: string;
  email?: string;
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Hanya Admin yang diizinkan." }, { status: 403 });
    }

    const body = await req.json();

    // Bulk CSV import mode
    if (Array.isArray(body?.importRows)) {
      const rows = body.importRows as ImportRow[];
      if (rows.length === 0) {
        return NextResponse.json({ error: "Data CSV kosong." }, { status: 400 });
      }
      if (rows.length > 500) {
        return NextResponse.json({ error: "Maksimal 500 baris per import." }, { status: 400 });
      }

      const summary = await withTransaction(async (client) => {
        let inserted = 0;
        const errors: string[] = [];

        const clsRes = await client.query<{ id: number; classname: string }>(
          `SELECT id, classname FROM classes`
        );
        const classMap = new Map<string, number>();
        for (const c of clsRes.rows) {
          classMap.set(c.classname.trim().toLowerCase(), c.id);
        }

        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const rowNum = i + 1;
          const uname = String(r.username ?? "").trim().toLowerCase();
          const fname = String(r.fullname ?? "").trim();
          const pwd = String(r.password ?? "").trim() || "123456";
          const roleVal = String(r.role ?? "murid").trim().toLowerCase() as UserRole;

          if (!uname || !fname) {
            errors.push(`Baris ${rowNum}: username dan nama wajib diisi.`);
            continue;
          }
          if (!["admin", "guru", "murid"].includes(roleVal)) {
            errors.push(`Baris ${rowNum} (${uname}): role harus admin, guru, atau murid.`);
            continue;
          }

          const dupRes = await client.query<{ id: number }>(
            `SELECT id FROM users WHERE LOWER(username) = $1 LIMIT 1`,
            [uname]
          );
          if (dupRes.rows[0]) {
            errors.push(`Baris ${rowNum}: username "${uname}" sudah terdaftar.`);
            continue;
          }

          let resolvedClassId: number | null = r.classid ? Number(r.classid) : null;
          if (!resolvedClassId && r.classname && roleVal === "murid") {
            const cname = String(r.classname).trim();
            const found = classMap.get(cname.toLowerCase());
            if (found) {
              resolvedClassId = found;
            } else if (cname) {
              const newClassCode = await generateSequentialCode(client, {
                table: "classes",
                column: "classcode",
                mode: "flat",
                prefix: "KLS",
              });
              const createdCls = await client.query<{ id: number }>(
                `INSERT INTO classes (classcode, classname, grade) VALUES ($1, $2, '') RETURNING id`,
                [newClassCode, cname]
              );
              resolvedClassId = createdCls.rows[0].id;
              classMap.set(cname.toLowerCase(), resolvedClassId);
            }
          }

          const prefix =
            roleVal === "admin" ? "ADM" : roleVal === "guru" ? "GRU" : "MRD";
          const usercode = await generateSequentialCode(client, {
            table: "users",
            column: "usercode",
            mode: "monthly",
            prefix,
          });
          const avatarcolor =
            roleVal === "admin"
              ? "#132644"
              : roleVal === "guru"
              ? "#1D4E9E"
              : "#2D7BE5";

          await client.query(
            `INSERT INTO users (usercode, username, passwordhash, fullname, role, identitynumber, classid, phone, email, avatarcolor)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              usercode,
              uname,
              hashPassword(pwd),
              fname,
              roleVal,
              String(r.identitynumber ?? "").trim(),
              roleVal === "murid" ? resolvedClassId : null,
              String(r.phone ?? "").trim(),
              String(r.email ?? "").trim(),
              avatarcolor,
            ]
          );
          inserted++;
        }

        return { inserted, skipped: errors.length, errors: errors.slice(0, 15) };
      });

      return NextResponse.json({ ok: true, summary }, { status: 201 });
    }

    // Single user creation
    const username = String(body?.username ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    const fullname = String(body?.fullname ?? "").trim();
    const role = String(body?.role ?? "murid").trim().toLowerCase() as UserRole;
    const identitynumber = String(body?.identitynumber ?? "").trim();
    const classid = body?.classid ? Number(body.classid) : null;
    const phone = String(body?.phone ?? "").trim();
    const email = String(body?.email ?? "").trim();

    if (!username || !password || !fullname) {
      return NextResponse.json(
        { error: "Username, password, dan nama lengkap wajib diisi." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password minimal 6 karakter." },
        { status: 400 }
      );
    }
    if (!["admin", "guru", "murid"].includes(role)) {
      return NextResponse.json({ error: "Role tidak valid." }, { status: 400 });
    }

    const created = await withTransaction(async (client) => {
      const dupRes = await client.query<{ id: number }>(
        `SELECT id FROM users WHERE LOWER(username) = $1 LIMIT 1`,
        [username]
      );
      if (dupRes.rows[0]) {
        throw new Error(`Username "${username}" sudah digunakan.`);
      }

      const prefix = role === "admin" ? "ADM" : role === "guru" ? "GRU" : "MRD";
      const usercode = await generateSequentialCode(client, {
        table: "users",
        column: "usercode",
        mode: "monthly",
        prefix,
      });

      const avatarcolor =
        role === "admin" ? "#132644" : role === "guru" ? "#1D4E9E" : "#2D7BE5";

      const insRes = await client.query(
        `INSERT INTO users (usercode, username, passwordhash, fullname, role, identitynumber, classid, phone, email, avatarcolor)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, usercode, username, fullname, role`,
        [
          usercode,
          username,
          hashPassword(password),
          fullname,
          role,
          identitynumber,
          role === "murid" ? classid : null,
          phone,
          email,
          avatarcolor,
        ]
      );
      return insRes.rows[0];
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan pengguna.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
