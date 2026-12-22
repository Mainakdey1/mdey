import { NextResponse, type NextRequest } from "next/server";
import {
  clientIpFromHeaders,
  countRecentByIp,
  countVisitors,
  findVisitorByHash,
  hasDatabase,
  hashBrowserToken,
  hashIp,
  insertVisitor,
  listVisitorRows,
  newBrowserToken,
  rateLimitMax,
  VISITOR_COOKIE,
  visitorCookieOptions,
  type VisitorRow,
} from "../../lib/db";
import { PEOPLE, type Person } from "../../lib/people";
import {
  ownChibiFromRow,
  personFromOwn,
  validateCreateInput,
  VISITOR_LIMIT,
  type OwnChibi,
  type PeopleResponse,
} from "../../lib/visitor";

const NO_STORE = { "Cache-Control": "no-store" };

function visitorPerson(row: VisitorRow): Person {
  return personFromOwn(ownChibiFromRow(row));
}

/** Public roster (host + visitor chibis) and the caller's own chibi. */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(VISITOR_COOKIE)?.value;
  const browserHash = token ? hashBrowserToken(token) : null;

  let visitors: VisitorRow[] = [];
  let mine: OwnChibi | null = null;
  let visitorCount = 0;
  let serviceAvailable = false;

  if (hasDatabase()) {
    try {
      visitors = await listVisitorRows();
      visitorCount = await countVisitors();
      if (browserHash) {
        const ownRow = await findVisitorByHash(browserHash);
        if (ownRow) mine = ownChibiFromRow(ownRow);
      }
      serviceAvailable = true;
    } catch (error) {
      console.error("GET /api/people database error:", error);
      visitors = [];
      mine = null;
      visitorCount = 0;
      serviceAvailable = false;
    }
  }

  const body: PeopleResponse = {
    people: [...PEOPLE, ...visitors.map(visitorPerson)],
    mine,
    registrationOpen: serviceAvailable && visitorCount < VISITOR_LIMIT,
    serviceAvailable,
    visitorCount,
    visitorLimit: VISITOR_LIMIT,
  };

  return NextResponse.json(body, { headers: NO_STORE });
}

/** Register this browser's one visitor chibi. */
export async function POST(request: NextRequest) {
  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Registration is unavailable right now." },
      { status: 503, headers: NO_STORE },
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

  const parsed = validateCreateInput(raw);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: 400, headers: NO_STORE },
    );
  }
  const input = parsed.value;

  const existingToken = request.cookies.get(VISITOR_COOKIE)?.value;
  const token =
    existingToken && existingToken.length >= 20
      ? existingToken
      : newBrowserToken();
  const browserHash = hashBrowserToken(token);
  const ipHash = hashIp(clientIpFromHeaders(request.headers));

  try {
    const existing = await findVisitorByHash(browserHash);
    if (existing) {
      return NextResponse.json(
        {
          error: "This browser already has a chibi. Reload to see it.",
          code: "exists",
        },
        { status: 409, headers: NO_STORE },
      );
    }

    const recent = await countRecentByIp(ipHash);
    if (recent >= rateLimitMax()) {
      return NextResponse.json(
        { error: "Too many new chibis from this network. Try again tomorrow." },
        { status: 429, headers: NO_STORE },
      );
    }

    const count = await countVisitors();
    if (count >= VISITOR_LIMIT) {
      return NextResponse.json(
        {
          error: "The space is full right now. Try again later.",
          code: "full",
        },
        { status: 403, headers: NO_STORE },
      );
    }

    const row = await insertVisitor({ browserHash, ipHash, input });
    if (!row) {
      return NextResponse.json(
        {
          error: "This browser already has a chibi. Reload to see it.",
          code: "exists",
        },
        { status: 409, headers: NO_STORE },
      );
    }

    const response = NextResponse.json(
      {
        chibi: ownChibiFromRow(row),
        registrationOpen: count + 1 < VISITOR_LIMIT,
      },
      { status: 201, headers: NO_STORE },
    );
    response.cookies.set(VISITOR_COOKIE, token, visitorCookieOptions());
    return response;
  } catch (error) {
    console.error("POST /api/people database error:", error);
    return NextResponse.json(
      { error: "Couldn't save your chibi right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
