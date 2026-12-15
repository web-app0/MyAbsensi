import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser, hashPassword } from "@/lib/auth";
import { getPool } from "@/lib/db";
import type { UserRole } from "@/types";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseReady();
    const admin = await getSessionUser();
    if (!admin) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (admin.role !== "admin") {
      return NextResponse.json({ error: "Hanya Admin yang diizinkan." }, { status: 403 });
    }

    const { id } = await context.params;
    const targetId = Number(id);
    if (!targetId || Number.isNaN(targetId)) {
      return NextResponse.json({ error: "ID pengguna tidak valid." }, { status: 400 });
    }

    const body = await req.json();
    const fullname = String(body?.fullname ?? "").trim();
    const role = String(body?.role ?? "").trim().toLowerCase() as UserRole;
    const identitynumber = String(body?.identitynumber ?? "").trim();
    const classid = body?.classid ? Number(body.classid) : null;
    const phone = String(body?.phone ?? "").trim();
    const email = String(body?.email ?? "").trim();
    const isactive = body?.isactive !== undefined ? Boolean(body.isactive) : true;
    const newPassword = String(body?.newPassword ?? "");

    if (!fullname || !["admin", "guru", "murid"].includes(role)) {
      return NextResponse.json(
        { error: "Nama lengkap dan role wajib diisi dengan benar." },
        { status: 400 }
      );
    }

    const pool = getPool();
    if (newPassword) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: "Password baru minimal 6 karakter." },
          { status: 400 }
        );
      }
      await pool.query(
        `UPDATE users
         SET fullname = $1, role = $2, identitynumber = $3, classid = $4,
             phone = $5, email = $6, isactive = $7, passwordhash = $8
         WHERE id = $9`,
        [
          fullname,
          role,
          identitynumber,
          role === "murid" ? classid : null,
          phone,
          email,
          isactive,
          hashPassword(newPassword),
          targetId,
        ]
      );
    } else {
      await pool.query(
        `UPDATE users
         SET fullname = $1, role = $2, identitynumber = $3, classid = $4,
             phone = $5, email = $6, isactive = $7
         WHERE id = $8`,
        [
          fullname,
          role,
          identitynumber,
          role === "murid" ? classid : null,
          phone,
          email,
          isactive,
          targetId,
        ]
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memperbarui pengguna.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseReady();
    const admin = await getSessionUser();
    if (!admin) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }
    if (admin.role !== "admin") {
      return NextResponse.json({ error: "Hanya Admin yang diizinkan." }, { status: 403 });
    }

    const { id } = await context.params;
    const targetId = Number(id);
    if (targetId === admin.id) {
      return NextResponse.json(
        { error: "Tidak dapat menghapus akun yang sedang login." },
        { status: 400 }
      );
    }

    const pool = getPool();
    await pool.query(`DELETE FROM users WHERE id = $1`, [targetId]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghapus pengguna.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
