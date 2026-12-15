import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import {
  createSessionToken,
  REMEMBER_TTL_SECONDS,
  SESSION_COOKIE_NAME,
  SHORT_TTL_SECONDS,
  verifyPassword,
} from "@/lib/auth";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import type { UserRole } from "@/types";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseReady();

    const body = await req.json();
    const username = String(body?.username ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    const rememberMe = body?.rememberMe !== false;

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username dan password wajib diisi." },
        { status: 400 }
      );
    }

    const pool = getPool();
    const res = await pool.query<{
      id: number;
      usercode: string;
      username: string;
      passwordhash: string;
      fullname: string;
      role: UserRole;
      identitynumber: string;
      classid: number | null;
      classname: string | null;
      phone: string;
      email: string;
      avatarcolor: string;
      isactive: boolean;
    }>(
      `SELECT u.id, u.usercode, u.username, u.passwordhash, u.fullname, u.role,
              COALESCE(u.identitynumber, '') AS identitynumber,
              u.classid, c.classname,
              COALESCE(u.phone, '') AS phone,
              COALESCE(u.email, '') AS email,
              COALESCE(u.avatarcolor, '#2D7BE5') AS avatarcolor,
              u.isactive
       FROM users u
       LEFT JOIN classes c ON c.id = u.classid
       WHERE LOWER(u.username) = $1
       LIMIT 1`,
      [username]
    );

    const user = res.rows[0];
    if (!user || !verifyPassword(password, user.passwordhash)) {
      return NextResponse.json(
        { error: "Username atau password salah." },
        { status: 401 }
      );
    }

    if (!user.isactive) {
      return NextResponse.json(
        { error: "Akun Anda sedang dinonaktifkan oleh Admin." },
        { status: 403 }
      );
    }

    const ttl = rememberMe ? REMEMBER_TTL_SECONDS : SHORT_TTL_SECONDS;
    const token = await createSessionToken(user.id, user.role, ttl);
    const response = NextResponse.json({
      user: {
        id: user.id,
        usercode: user.usercode,
        username: user.username,
        fullname: user.fullname,
        role: user.role,
        identitynumber: user.identitynumber,
        classid: user.classid,
        classname: user.classname,
        phone: user.phone,
        email: user.email,
        avatarcolor: user.avatarcolor,
        isactive: user.isactive,
      },
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: ttl,
    });

    return response;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan saat login.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
