import { NextResponse, type NextRequest } from "next/server";
import { clientIpFromHeaders, hashIp } from "../../../../lib/db";
import { hasAdminDatabase } from "../../../../lib/adminDb";
import {
  ADMIN_SESSION_COOKIE,
  adminLoginIpRetryAfter,
  adminSessionCookieOptions,
  attemptAdminLogin,
  clearAdminLoginAttempts,
  isValidAdminPassword,
  normalizeAdminEmail,
  recordAdminLoginAttempt,
} from "../../../../lib/adminAuth";

const NO_STORE = { "Cache-Control": "no-store" };

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

/** Admin email + password login. Sets an opaque HttpOnly session cookie. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers: NO_STORE },
    );
  }
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 415, headers: NO_STORE },
    );
  }
  if (!hasAdminDatabase()) {
    return NextResponse.json(
      { error: "Admin sign-in is unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  const ipHash = hashIp(clientIpFromHeaders(request.headers));
  const ipRetryAfter = adminLoginIpRetryAfter(ipHash);
  if (ipRetryAfter > 0) {
    return NextResponse.json(
      { error: "Too many attempts. Try again in a few minutes." },
      {
        status: 429,
        headers: { ...NO_STORE, "Retry-After": String(ipRetryAfter) },
      },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    recordAdminLoginAttempt(ipHash);
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }
  const record =
    typeof raw === "object" && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  const email = normalizeAdminEmail(record?.email);
  const password = record?.password;
  if (!email || !isValidAdminPassword(password)) {
    recordAdminLoginAttempt(ipHash);
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401, headers: NO_STORE },
    );
  }

  recordAdminLoginAttempt(ipHash);
  try {
    const result = await attemptAdminLogin(email, password);
    if (!result.ok) {
      if (result.reason === "locked") {
        return NextResponse.json(
          { error: "Too many attempts. Try again in a few minutes." },
          {
            status: 429,
            headers: {
              ...NO_STORE,
              "Retry-After": String(result.retryAfterSeconds),
            },
          },
        );
      }
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401, headers: NO_STORE },
      );
    }

    clearAdminLoginAttempts(ipHash);
    const response = NextResponse.json(
      { ok: true, expiresAt: result.expiresAt },
      { headers: NO_STORE },
    );
    response.cookies.set(
      ADMIN_SESSION_COOKIE,
      result.token,
      adminSessionCookieOptions(),
    );
    return response;
  } catch (error) {
    console.error("POST /api/admin/auth/login database error:", error);
    return NextResponse.json(
      { error: "Admin sign-in is unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }
}
