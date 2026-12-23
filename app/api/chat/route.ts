import { NextResponse, type NextRequest } from "next/server";
import {
  clientIpFromHeaders,
  findVisitorByHash,
  hasDatabase,
  hashBrowserToken,
  hashIp,
  insertChatMessage,
  listChatMessages,
  VISITOR_COOKIE,
  type ChatMessageRow,
} from "../../lib/db";
import {
  validateChatBody,
  type ChatListResponse,
  type ChatMessage,
  type ChatPostResponse,
} from "../../lib/peopleChat";

const NO_STORE = { "Cache-Control": "no-store" };

function toChatMessage(row: ChatMessageRow): ChatMessage {
  return {
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    author: {
      id: row.visitor_id,
      name: row.author_name,
      former: !row.author_exists,
    },
  };
}

/** Public room chat: latest messages, or messages after an id cursor. */
export async function GET(request: NextRequest) {
  if (!hasDatabase()) {
    const body: ChatListResponse = {
      messages: [],
      serviceAvailable: false,
    };
    return NextResponse.json(body, { headers: NO_STORE });
  }

  const afterRaw = request.nextUrl.searchParams.get("after");
  let after: string | null = null;
  if (afterRaw !== null) {
    if (!/^\d{1,18}$/.test(afterRaw)) {
      return NextResponse.json(
        { error: "Invalid chat cursor." },
        { status: 400, headers: NO_STORE },
      );
    }
    after = afterRaw;
  }

  try {
    const rows = await listChatMessages(after);
    const body: ChatListResponse = {
      messages: rows.map(toChatMessage),
      serviceAvailable: true,
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    console.error("GET /api/chat database error:", error);
    return NextResponse.json(
      { error: "Chat is unavailable right now." },
      { status: 500, headers: NO_STORE },
    );
  }
}

/** Post a message as the registered chibi in this browser. */
export async function POST(request: NextRequest) {
  if (!hasDatabase()) {
    return NextResponse.json(
      { error: "Chat is unavailable right now." },
      { status: 503, headers: NO_STORE },
    );
  }

  const token = request.cookies.get(VISITOR_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { error: "Create your chibi to join the chat." },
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

  const parsed = validateChatBody(raw);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const visitor = await findVisitorByHash(hashBrowserToken(token));
    if (!visitor) {
      return NextResponse.json(
        { error: "Create your chibi to join the chat." },
        { status: 401, headers: NO_STORE },
      );
    }

    const row = await insertChatMessage({
      visitorId: visitor.id,
      body: parsed.value,
      ipHash: hashIp(clientIpFromHeaders(request.headers)),
    });

    if (!row) {
      return NextResponse.json(
        { error: "You're sending messages too quickly. Give it a couple of seconds." },
        {
          status: 429,
          headers: { ...NO_STORE, "Retry-After": "2" },
        },
      );
    }

    const body: ChatPostResponse = { message: toChatMessage(row) };
    return NextResponse.json(body, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error("POST /api/chat database error:", error);
    return NextResponse.json(
      { error: "Couldn't send your message right now. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
