import crypto from "crypto";
import { cookies } from "next/headers";
import { getPool } from "./db";
import type { SessionUser, UserRole } from "@/types";

export const SESSION_COOKIE_NAME = "myabsensi_session";
export const REMEMBER_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 hari tersimpan di perangkat
export const SHORT_TTL_SECONDS = 60 * 60 * 24 * 1; // 1 hari jika tidak dicentang

let cachedDbSecret: string | null = null;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

async function getAuthSecret(): Promise<string> {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return process.env.AUTH_SECRET;
  }
  if (cachedDbSecret) {
    return cachedDbSecret;
  }
  const pool = getPool();
  const generated = crypto.randomBytes(32).toString("hex");
  await pool.query(
    `INSERT INTO appsettings (settingkey, settingvalue)
     VALUES ('authsecret', $1)
     ON CONFLICT (settingkey) DO NOTHING`,
    [generated]
  );
  const res = await pool.query<{ settingvalue: string }>(
    `SELECT settingvalue FROM appsettings WHERE settingkey = 'authsecret'`
  );
  cachedDbSecret = res.rows[0]?.settingvalue || generated;
  return cachedDbSecret;
}

interface TokenPayload {
  uid: number;
  role: UserRole;
  exp: number;
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export async function createSessionToken(
  userId: number,
  role: UserRole,
  ttlSeconds: number = REMEMBER_TTL_SECONDS
): Promise<string> {
  const secret = await getAuthSecret();
  const payload: TokenPayload = {
    uid: userId,
    role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export async function verifySessionToken(token: string): Promise<TokenPayload | null> {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const encodedPayload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encodedPayload || !sig) return null;

  const secret = await getAuthSecret();
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as TokenPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const payload = await verifySessionToken(token);
    if (!payload) return null;

    const pool = getPool();
    const res = await pool.query<{
      id: number;
      usercode: string;
      username: string;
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
      `SELECT u.id, u.usercode, u.username, u.fullname, u.role,
              COALESCE(u.identitynumber, '') AS identitynumber,
              u.classid, c.classname,
              COALESCE(u.phone, '') AS phone,
              COALESCE(u.email, '') AS email,
              COALESCE(u.avatarcolor, '#2D7BE5') AS avatarcolor,
              u.isactive
       FROM users u
       LEFT JOIN classes c ON c.id = u.classid
       WHERE u.id = $1 AND u.isactive = true
       LIMIT 1`,
      [payload.uid]
    );

    return res.rows[0] ?? null;
  } catch {
    return null;
  }
}
