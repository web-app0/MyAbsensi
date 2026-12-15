import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getSessionUser, hashPassword, verifyPassword } from "@/lib/auth";
import { getPool } from "@/lib/db";

export async function GET() {
  try {
    await ensureDatabaseReady();
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    return NextResponse.json({ user });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memeriksa sesi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureDatabaseReady();
    const current = await getSessionUser();
    if (!current) {
      return NextResponse.json({ error: "Belum login." }, { status: 401 });
    }

    const body = await req.json();
    const fullname = String(body?.fullname ?? current.fullname).trim();
    const phone = String(body?.phone ?? current.phone).trim();
    const email = String(body?.email ?? current.email).trim();
    const avatarcolor = String(body?.avatarcolor ?? current.avatarcolor).trim();
    const currentPassword = String(body?.currentPassword ?? "");
    const newPassword = String(body?.newPassword ?? "");

    if (!fullname) {
      return NextResponse.json(
        { error: "Nama lengkap tidak boleh kosong." },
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
      if (!currentPassword) {
        return NextResponse.json(
          { error: "Masukkan password lama untuk mengganti password." },
          { status: 400 }
        );
      }
      const pwRes = await pool.query<{ passwordhash: string }>(
        `SELECT passwordhash FROM users WHERE id = $1`,
        [current.id]
      );
      const storedHash = pwRes.rows[0]?.passwordhash || "";
      if (!verifyPassword(currentPassword, storedHash)) {
        return NextResponse.json(
          { error: "Password lama tidak sesuai." },
          { status: 400 }
        );
      }
      await pool.query(
        `UPDATE users
         SET fullname = $1, phone = $2, email = $3, avatarcolor = $4, passwordhash = $5
         WHERE id = $6`,
        [fullname, phone, email, avatarcolor, hashPassword(newPassword), current.id]
      );
    } else {
      await pool.query(
        `UPDATE users
         SET fullname = $1, phone = $2, email = $3, avatarcolor = $4
         WHERE id = $5`,
        [fullname, phone, email, avatarcolor, current.id]
      );
    }

    const updated = await getSessionUser();
    return NextResponse.json({ user: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui profil.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
