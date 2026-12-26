import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  adminSessionCookieOptions,
  revokeAdminSessionToken,
} from "../../../../lib/adminAuth";

const NO_STORE = { "Cache-Control": "no-store" };

/** Revoke the current admin session row and clear the cookie. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers: NO_STORE },
    );
  }

  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  try {
    await revokeAdminSessionToken(token);
  } catch (error) {
    console.error("POST /api/admin/auth/logout database error:", error);
  }

  const response = NextResponse.json({ ok: true }, { headers: NO_STORE });
  response.cookies.set(ADMIN_SESSION_COOKIE, "", adminSessionCookieOptions(0));
  return response;
}
