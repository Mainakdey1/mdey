// Shared room-chat types, validation and safe link tokenizing. Used by the
// chat API route and the People chat panel.

import { hasBlockedWord, type ValidationResult } from "./visitor";

/** Maximum length of a single chat message. */
export const CHAT_MESSAGE_MAX = 280;
/** Number of recent messages returned on a full refresh. */
export const CHAT_PAGE_SIZE = 100;
/** Minimum seconds between two messages from the same chibi. */
export const CHAT_COOLDOWN_SECONDS = 2;
/** Maximum messages from one chibi in a rolling minute. */
export const CHAT_VISITOR_PER_MINUTE = 20;
/** Maximum messages from one network in a rolling ten minutes. */
export const CHAT_IP_PER_TEN_MINUTES = 60;

export interface ChatAuthor {
  /** Visitor id while the chibi exists; null once it has been removed. */
  id: string | null;
  name: string;
  former: boolean;
}

export interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  author: ChatAuthor;
}

export interface ChatListResponse {
  messages: ChatMessage[];
  serviceAvailable: boolean;
}

export interface ChatPostResponse {
  message: ChatMessage;
}

/**
 * Trim and tidy a chat message while preserving single line breaks.
 * Control characters (except newline) are removed.
 */
export function normalizeChatBody(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateChatBody(raw: unknown): ValidationResult<string> {
  if (!isRecord(raw) || typeof raw.body !== "string") {
    return { ok: false, error: "Message must be text." };
  }
  const body = normalizeChatBody(raw.body);
  if (body.length === 0) {
    return { ok: false, error: "Write a message first." };
  }
  if (body.length > CHAT_MESSAGE_MAX) {
    return {
      ok: false,
      error: `Messages must be ${CHAT_MESSAGE_MAX} characters or fewer.`,
    };
  }
  if (hasBlockedWord(body)) {
    return { ok: false, error: "Please keep the chat friendly." };
  }
  return { ok: true, value: body };
}

export type ChatSegment =
  | { type: "text"; text: string }
  | { type: "link"; text: string; href: string };

function trimTrailingUrlPunctuation(match: string): {
  url: string;
  trailing: string;
} {
  let url = match;
  let trailing = "";

  while (/[.,!?;:]$/.test(url)) {
    trailing = url.slice(-1) + trailing;
    url = url.slice(0, -1);
  }

  // Keep balanced parentheses inside the URL but leave unmatched trailing
  // ones as normal text.
  while (
    url.endsWith(")") &&
    (url.match(/\)/g)?.length ?? 0) > (url.match(/\(/g)?.length ?? 0)
  ) {
    trailing = ")" + trailing;
    url = url.slice(0, -1);
  }

  return { url, trailing };
}

/** Split a message into plain text and safe http(s) links for rendering. */
export function tokenizeChatBody(body: string): ChatSegment[] {
  const pattern = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;
  const segments: ChatSegment[] = [];
  let last = 0;

  for (const match of body.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) {
      segments.push({ type: "text", text: body.slice(last, index) });
    }

    const { url, trailing } = trimTrailingUrlPunctuation(match[0]);
    if (url.length > 0) {
      const href = url.toLowerCase().startsWith("www.")
        ? `https://${url}`
        : url;
      try {
        const parsed = new URL(href);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          segments.push({ type: "link", text: url, href });
        } else {
          segments.push({ type: "text", text: url });
        }
      } catch {
        segments.push({ type: "text", text: url });
      }
    }

    if (trailing) segments.push({ type: "text", text: trailing });
    last = index + match[0].length;
  }

  if (last < body.length) {
    segments.push({ type: "text", text: body.slice(last) });
  }
  return segments;
}
