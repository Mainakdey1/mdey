// Server-only admin authentication: scrypt password verification, opaque
// DB-backed sessions, account lockout and per-IP login throttling.

import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";
import { cookies } from "next/headers";
import {
  completeAdminLogin,
  deleteAdminSessionByHash,
  findAdminBySessionHash,
  findAdminUserByEmail,
  hasAdminDatabase,
  markAdminLoginFailure,
  type AdminSessionAdmin,
} from "./adminDb";

export const ADMIN_SESSION_COOKIE = "mdey_admin_session";
export const ADMIN_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_PASSWORD_MAX_LENGTH = 256;

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;

// Same cost parameters as real hashes, used when no account matches so an
// unknown email takes the same time as a wrong password.
const DUMMY_PASSWORD_HASH =
  "scrypt$32768$8$1$9pY7v6d9402_8awJRYCJrQ$0raYwAVu3iLQVKBgh69nETz4EHEdcD6SOWc-pXp9czQssLxajFhGqPmXKN5XIv9GXZO212Gksi9-j6_3oGXn1Q";

const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_BASE_MS = 15 * 60 * 1000;
const LOCKOUT_MAX_MS = 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ADMIN_LOGIN_IP_LIMIT = 20;
const ADMIN_LOGIN_IP_WINDOW_MS = 10 * 60 * 1000;

interface ParsedPasswordHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  key: Buffer;
}

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

function parsePasswordHash(stored: string): ParsedPasswordHash | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [, nRaw, rRaw, pRaw, saltRaw, keyRaw] = parts;
  const N = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    N > 1 << 20 ||
    (N & (N - 1)) !== 0 ||
    r < 1 ||
    r > 32 ||
    p < 1 ||
    p > 16
  ) {
    return null;
  }
  const salt = Buffer.from(saltRaw, "base64url");
  const key = Buffer.from(keyRaw, "base64url");
  if (salt.length < 8 || key.length < 16 || key.length > 128) return null;
  return { N, r, p, salt, key };
}

/** Hash a password as `scrypt$N$r$p$salt$key` (base64url parts). */
export async function hashAdminPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${Buffer.from(derived).toString("base64url")}`;
}

/**
 * Verify a password against a stored hash. With no stored hash (unknown
 * account) a dummy hash is still computed so timing doesn't reveal accounts.
 */
export async function verifyAdminPassword(
  password: string,
  storedHash: string | null,
): Promise<boolean> {
  const parsed = parsePasswordHash(storedHash ?? DUMMY_PASSWORD_HASH);
  if (!parsed) return false;
  const derived = await scryptAsync(password, parsed.salt, parsed.key.length, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
    maxmem: SCRYPT_MAXMEM,
  });
  const matches =
    derived.length === parsed.key.length &&
    timingSafeEqual(derived, parsed.key);
  return storedHash !== null && matches;
}

/** Normalize + validate an admin email; null when malformed. */
export function normalizeAdminEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (
    email.length < 3 ||
    email.length > 254 ||
    !EMAIL_PATTERN.test(email)
  ) {
    return null;
  }
  return email;
}

export function isValidAdminPassword(raw: unknown): raw is string {
  return (
    typeof raw === "string" &&
    raw.length >= 1 &&
    raw.length <= ADMIN_PASSWORD_MAX_LENGTH
  );
}

export function adminSessionCookieOptions(
  maxAge = ADMIN_SESSION_TTL_SECONDS,
) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export function hashAdminSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type AdminLoginResult =
  | { ok: true; token: string; expiresAt: string }
  | { ok: false; reason: "invalid" }
  | { ok: false; reason: "locked"; retryAfterSeconds: number };

/**
 * Verify email + password and, on success, mint a new DB-backed session.
 * Throws on database errors (callers turn that into a 503).
 */
export async function attemptAdminLogin(
  email: string,
  password: string,
): Promise<AdminLoginResult> {
  const user = await findAdminUserByEmail(email);
  const now = Date.now();

  if (user && user.lockedUntilMs !== null && user.lockedUntilMs > now) {
    return {
      ok: false,
      reason: "locked",
      retryAfterSeconds: Math.max(1, Math.ceil((user.lockedUntilMs - now) / 1000)),
    };
  }

  const passwordOk = await verifyAdminPassword(password, user?.passwordHash ?? null);
  const canSignIn = passwordOk && user !== null && user.disabledAtMs === null;

  if (canSignIn && user) {
    const token = randomBytes(32).toString("base64url");
    await completeAdminLogin(
      user.id,
      hashAdminSessionToken(token),
      ADMIN_SESSION_TTL_SECONDS,
    );
    return {
      ok: true,
      token,
      expiresAt: new Date(now + ADMIN_SESSION_TTL_SECONDS * 1000).toISOString(),
    };
  }

  if (user && user.disabledAtMs === null) {
    const failedAttempts = user.failedAttempts + 1;
    let lockedUntilMs: number | null = null;
    if (failedAttempts >= LOCKOUT_THRESHOLD) {
      const delay = Math.min(
        LOCKOUT_MAX_MS,
        LOCKOUT_BASE_MS * 2 ** (failedAttempts - LOCKOUT_THRESHOLD),
      );
      lockedUntilMs = now + delay;
    }
    await markAdminLoginFailure(user.id, failedAttempts, lockedUntilMs);
  }

  return { ok: false, reason: "invalid" };
}

/**
 * Resolve the current admin from the session cookie, or null when signed out,
 * expired, revoked or disabled.
 */
export async function getAdminSession(): Promise<AdminSessionAdmin | null> {
  if (!hasAdminDatabase()) return null;
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token || token.length < 20 || token.length > 200) return null;
  try {
    return await findAdminBySessionHash(hashAdminSessionToken(token));
  } catch (error) {
    console.error("Admin session lookup failed:", error);
    return null;
  }
}

/** Delete the session matching a cookie token, if any. */
export async function revokeAdminSessionToken(
  token: string | undefined,
): Promise<void> {
  if (!token || token.length < 20 || token.length > 200) return;
  if (!hasAdminDatabase()) return;
  await deleteAdminSessionByHash(hashAdminSessionToken(token));
}

// Best-effort per-process throttle on login attempts from one IP. Account
// lockout in admin.users is the shared limit; this only slows bursts (e.g.
// random-email scrypt calls) on one instance.
const loginAttemptsByIp = new Map<string, number[]>();

function recentLoginAttempts(ipHash: string, now: number): number[] {
  const cutoff = now - ADMIN_LOGIN_IP_WINDOW_MS;
  const list = (loginAttemptsByIp.get(ipHash) ?? []).filter((at) => at > cutoff);
  if (list.length > 0) loginAttemptsByIp.set(ipHash, list);
  else loginAttemptsByIp.delete(ipHash);
  return list;
}

/** Seconds until this IP may try again (0 when allowed). */
export function adminLoginIpRetryAfter(
  ipHash: string,
  now = Date.now(),
): number {
  const list = recentLoginAttempts(ipHash, now);
  if (list.length < ADMIN_LOGIN_IP_LIMIT) return 0;
  const oldest = list[0] ?? now;
  return Math.max(
    1,
    Math.ceil((oldest + ADMIN_LOGIN_IP_WINDOW_MS - now) / 1000),
  );
}

export function recordAdminLoginAttempt(ipHash: string, now = Date.now()): void {
  if (loginAttemptsByIp.size > 1000) {
    for (const key of [...loginAttemptsByIp.keys()]) {
      recentLoginAttempts(key, now);
    }
    if (loginAttemptsByIp.size > 1000) loginAttemptsByIp.clear();
  }
  const list = recentLoginAttempts(ipHash, now);
  list.push(now);
  loginAttemptsByIp.set(ipHash, list);
}

export function clearAdminLoginAttempts(ipHash: string): void {
  loginAttemptsByIp.delete(ipHash);
}
