import { NextResponse, type NextRequest } from "next/server";
import {
  deleteVisitor,
  hasDatabase,
  hashBrowserToken,
  updateVisitor,
  VISITOR_COOKIE,
  visitorCookieOptions,
} from "../../../lib/db";
import {
  ownChibiFromRow,
  validateUpdateInput,
} from "../../../lib/visitor";

const NO_STORE = { "Cache-Control": "no-store" };

/** Edit the chibi owned by this browser. The seed (and thus the look) stays
 *  the same unless the gender toggle changes. */
export async function PATCH(request: NextRequest) {
  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Registration is unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  const token = request.cookies.get(VISITOR_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { error: "You don't have a chibi in this browser yet." },
      { status: 401, headers: NO_STORE },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = validateUpdateInput(raw);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const row = await updateVisitor(hashBrowserToken(token), parsed.value);
    if (!row) {
      return NextResponse.json(
        { error: "You don't have a chibi in this browser yet." },
        { status: 404, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { chibi: ownChibiFromRow(row) },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error("PATCH /api/people/me database error:", error);
    return NextResponse.json(
      { error: "Couldn't update your chibi right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}

/** Remove the chibi owned by this browser and clear the browser cookie. */
export async function DELETE(request: NextRequest) {
  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Registration is unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  const token = request.cookies.get(VISITOR_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { error: "You don't have a chibi in this browser yet." },
      { status: 401, headers: NO_STORE },
    );
  }

  try {
    const deleted = await deleteVisitor(hashBrowserToken(token));
    if (!deleted) {
      return NextResponse.json(
        { error: "You don't have a chibi in this browser yet." },
        { status: 404, headers: NO_STORE },
      );
    }
    const response = NextResponse.json({ ok: true }, { headers: NO_STORE });
    response.cookies.set(VISITOR_COOKIE, "", {
      ...visitorCookieOptions(),
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error("DELETE /api/people/me database error:", error);
    return NextResponse.json(
      { error: "Couldn't remove your chibi right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
