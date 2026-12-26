// Server-side Neon access for admin accounts and sessions. Only import this
// from admin pages, admin API routes and the admin auth helpers.

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

export interface AdminUserRow {
  id: string;
  email: string;
  passwordHash: string;
  failedAttempts: number;
  lockedUntilMs: number | null;
  disabledAtMs: number | null;
}

export interface AdminSessionAdmin {
  id: string;
  email: string;
}

interface AdminUserQueryRow {
  id: string;
  email: string;
  password_hash: string;
  failed_attempts: number;
  locked_until_ms: number | null;
  disabled_at_ms: number | null;
}

interface AdminSessionQueryRow {
  id: string;
  email: string;
}

let cached: { url: string; sql: NeonQueryFunction<false, false> } | null = null;

export function hasAdminDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function getAdminSql(): NeonQueryFunction<false, false> | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!cached || cached.url !== url) {
    cached = { url, sql: neon(url) };
  }
  return cached.sql;
}

/** Find an admin by normalized email, including hash + lockout fields. */
export async function findAdminUserByEmail(
  email: string,
): Promise<AdminUserRow | null> {
  const sql = getAdminSql();
  if (!sql) return null;
  const rows = await sql`
    select id, email, password_hash, failed_attempts,
      (extract(epoch from locked_until) * 1000)::float8 as locked_until_ms,
      (extract(epoch from disabled_at) * 1000)::float8 as disabled_at_ms
    from admin.users
    where email = ${email}
    limit 1
  `;
  const row = rows[0] as unknown as AdminUserQueryRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    failedAttempts: Number(row.failed_attempts) || 0,
    lockedUntilMs:
      row.locked_until_ms === null ? null : Number(row.locked_until_ms),
    disabledAtMs:
      row.disabled_at_ms === null ? null : Number(row.disabled_at_ms),
  };
}

/** Record a failed login and its (optional) lockout deadline. */
export async function markAdminLoginFailure(
  adminId: string,
  failedAttempts: number,
  lockedUntilMs: number | null,
): Promise<void> {
  const sql = getAdminSql();
  if (!sql) throw new Error("Database is not configured.");
  const lockedUntil =
    lockedUntilMs === null ? null : new Date(lockedUntilMs).toISOString();
  await sql`
    update admin.users
    set failed_attempts = ${failedAttempts},
        locked_until = ${lockedUntil}::timestamptz,
        updated_at = now()
    where id = ${adminId}
  `;
}

/**
 * Clear lockout state, stamp the successful login, purge expired sessions and
 * store the freshly minted session in one round trip. Only the token hash
 * reaches the DB.
 */
export async function completeAdminLogin(
  adminId: string,
  tokenHash: string,
  ttlSeconds: number,
): Promise<void> {
  const sql = getAdminSql();
  if (!sql) throw new Error("Database is not configured.");
  await sql`
    with updated as (
      update admin.users
      set failed_attempts = 0,
          locked_until = null,
          last_login_at = now(),
          updated_at = now()
      where id = ${adminId}
      returning id
    ),
    cleaned as (
      delete from admin.sessions where expires_at < now()
    )
    insert into admin.sessions (admin_id, token_hash, expires_at)
    select id, ${tokenHash}, now() + make_interval(secs => ${ttlSeconds})
    from updated
  `;
}

/** Resolve an active, non-expired session belonging to an enabled admin. */
export async function findAdminBySessionHash(
  tokenHash: string,
): Promise<AdminSessionAdmin | null> {
  const sql = getAdminSql();
  if (!sql) return null;
  const rows = await sql`
    select u.id, u.email
    from admin.sessions s
    join admin.users u on u.id = s.admin_id
    where s.token_hash = ${tokenHash}
      and s.expires_at > now()
      and u.disabled_at is null
    limit 1
  `;
  const row = rows[0] as unknown as AdminSessionQueryRow | undefined;
  return row ? { id: row.id, email: row.email } : null;
}

/** Revoke one session by its token hash (logout). */
export async function deleteAdminSessionByHash(
  tokenHash: string,
): Promise<void> {
  const sql = getAdminSql();
  if (!sql) return;
  await sql`delete from admin.sessions where token_hash = ${tokenHash}`;
}
