"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { lookForPerson, type Person } from "../lib/people";
import {
  CHAT_MESSAGE_MAX,
  normalizeChatBody,
  tokenizeChatBody,
  type ChatListResponse,
  type ChatMessage,
  type ChatPostResponse,
} from "../lib/peopleChat";
import type { OwnChibi } from "../lib/visitor";

const POLL_INTERVAL_MS = 2000;

interface UiChatMessage extends ChatMessage {
  pending?: boolean;
}

interface PeopleChatProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roster: Person[];
  mine: OwnChibi | null;
  canRegister: boolean;
  registerHint: string;
  onCreateChibi: () => void;
}

/** Chunky retro pixel speech bubble, drawn on a 16px grid so it stays crisp
 *  at both the 28px launcher tile and the large placeholder panel. */
function ChatIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className={className}
    >
      <g fill="currentColor">
        {/* Rounded pixel outline */}
        <rect x="2" y="1" width="12" height="1" />
        <rect x="1" y="2" width="14" height="1" />
        <rect x="0" y="3" width="2" height="6" />
        <rect x="14" y="3" width="2" height="6" />
        <rect x="1" y="9" width="14" height="2" />
        {/* Stepped tail */}
        <rect x="1" y="11" width="5" height="1" />
        <rect x="1" y="12" width="4" height="1" />
        <rect x="1" y="13" width="3" height="1" />
        {/* Pixel ellipsis */}
        <rect x="3" y="5" width="2" height="2" />
        <rect x="7" y="5" width="2" height="2" />
        <rect x="11" y="5" width="2" height="2" />
      </g>
    </svg>
  );
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px]">
      <path
        d="M12 19V6m0 0-5.2 5.2M12 6l5.2 5.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CollapseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        d="m6 9.5 6 6 6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function compareIds(a: string, b: string) {
  try {
    const left = BigInt(a);
    const right = BigInt(b);
    return left < right ? -1 : left > right ? 1 : 0;
  } catch {
    return a.localeCompare(b);
  }
}

function sortMessages(messages: UiChatMessage[]): UiChatMessage[] {
  const pending = messages.filter((message) => message.pending);
  const real = messages
    .filter((message) => !message.pending)
    .sort((a, b) => compareIds(a.id, b.id));
  return [...real, ...pending];
}

function isNewerId(id: string, current: string | null) {
  if (!current) return true;
  try {
    return BigInt(id) > BigInt(current);
  } catch {
    return id > current;
  }
}

function formatTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatFullTime(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

/**
 * Modern glass room-chat panel. Anyone can read; registered chibis can post.
 * Polls every 2 seconds while open and pauses when the tab is hidden.
 */
export default function PeopleChat({
  open,
  onOpenChange,
  roster,
  mine,
  canRegister,
  registerHint,
  onCreateChibi,
}: PeopleChatProps) {
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [status, setStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [chatAvailable, setChatAvailable] = useState(true);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const listRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<UiChatMessage[]>([]);
  const stickRef = useRef(true);
  const lastIdRef = useRef<string | null>(null);
  const pendingSeqRef = useRef(0);

  const peopleById = useMemo(
    () => new Map(roster.map((person) => [person.id, person])),
    [roster],
  );

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Refresh the latest messages on open, then poll after the newest id.
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let available = true;
    let initialising = true;
    let polling = false;

    const applyIncoming = (incoming: ChatMessage[], replace: boolean) => {
      for (const message of incoming) {
        if (isNewerId(message.id, lastIdRef.current)) {
          lastIdRef.current = message.id;
        }
      }

      setMessages((previous) => {
        const pending = previous.filter((message) => message.pending);
        const real = replace
          ? new Map<string, UiChatMessage>()
          : new Map(
              previous
                .filter((message) => !message.pending)
                .map((message) => [message.id, message]),
            );
        for (const message of incoming) real.set(message.id, message);
        return sortMessages([...real.values(), ...pending]);
      });
    };

    const fetchLatest = async () => {
      setStatus((previous) =>
        previous === "ready" ? "ready" : "loading",
      );
      try {
        const response = await fetch("/api/chat", { cache: "no-store" });
        const data = (await response.json().catch(() => null)) as
          | (ChatListResponse & { error?: string })
          | null;
        if (cancelled) return;
        if (!response.ok || !data) {
          throw new Error(data?.error || "Chat is unavailable right now.");
        }
        if (!data.serviceAvailable) {
          available = false;
          setChatAvailable(false);
          setStatus("ready");
          return;
        }
        setChatAvailable(true);
        applyIncoming(data.messages, true);
        setStatus("ready");
      } catch {
        if (cancelled) return;
        // Keep showing messages we already have; otherwise show the error.
        setStatus(messagesRef.current.length > 0 ? "ready" : "error");
      } finally {
        initialising = false;
      }
    };

    const poll = async () => {
      if (
        cancelled ||
        polling ||
        initialising ||
        document.hidden ||
        !available
      ) {
        return;
      }
      polling = true;
      try {
        const after = lastIdRef.current;
        const url = after
          ? `/api/chat?after=${encodeURIComponent(after)}`
          : "/api/chat";
        const response = await fetch(url, { cache: "no-store" });
        const data = (await response.json().catch(() => null)) as
          | (ChatListResponse & { error?: string })
          | null;
        if (cancelled) return;
        if (!response.ok || !data) return;
        if (!data.serviceAvailable) {
          available = false;
          setChatAvailable(false);
          return;
        }
        setChatAvailable(true);
        setStatus((previous) =>
          previous === "error" ? "ready" : previous,
        );
        if (data.messages.length > 0) {
          applyIncoming(data.messages, false);
        }
      } catch {
        // Transient poll failure: keep the current messages and retry.
      } finally {
        polling = false;
      }
    };

    void fetchLatest();
    const pollTimer = window.setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [open, retryKey]);

  // Start scrolled to the newest message whenever the panel opens.
  useEffect(() => {
    if (open) stickRef.current = true;
  }, [open]);

  // Follow new messages only when the reader is already near the bottom.
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list && stickRef.current) list.scrollTop = list.scrollHeight;
  }, [messages, open, status]);

  // Grow the textarea with its content, up to a comfortable limit.
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 112)}px`;
  }, [draft, open]);

  const handleScroll = () => {
    const list = listRef.current;
    if (!list) return;
    stickRef.current =
      list.scrollHeight - list.scrollTop - list.clientHeight < 72;
  };

  const sendMessage = async () => {
    if (sending || !mine || !chatAvailable) return;

    const text = normalizeChatBody(draft);
    if (!text) return;
    if (text.length > CHAT_MESSAGE_MAX) {
      setSendError(
        `Messages must be ${CHAT_MESSAGE_MAX} characters or fewer.`,
      );
      return;
    }

    const sentDraft = draft;
    const pendingId = `pending-${Date.now()}-${pendingSeqRef.current++}`;
    const optimistic: UiChatMessage = {
      id: pendingId,
      body: text,
      createdAt: new Date().toISOString(),
      author: { id: mine.id, name: mine.name, former: false },
      pending: true,
    };

    stickRef.current = true;
    setDraft("");
    setSendError(null);
    setSending(true);
    setMessages((previous) => sortMessages([...previous, optimistic]));

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
        cache: "no-store",
      });
      const data = (await response.json().catch(() => null)) as
        | (ChatPostResponse & { error?: string })
        | null;
      if (!response.ok || !data?.message) {
        throw new Error(
          data?.error || "Couldn't send your message. Please try again.",
        );
      }
      const sent = data.message;
      if (isNewerId(sent.id, lastIdRef.current)) {
        lastIdRef.current = sent.id;
      }
      setMessages((previous) =>
        sortMessages([
          ...previous.filter(
            (message) =>
              message.id !== pendingId && message.id !== sent.id,
          ),
          sent,
        ]),
      );
    } catch (error) {
      setMessages((previous) =>
        previous.filter((message) => message.id !== pendingId),
      );
      setSendError(
        error instanceof Error
          ? error.message
          : "Couldn't send your message. Please try again.",
      );
      setDraft((current) => (current.trim().length > 0 ? current : sentDraft));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!sending) void sendMessage();
  };

  const handleCreate = () => {
    if (canRegister) onCreateChibi();
  };

  const loading = status === "idle" || status === "loading";
  const showError = !loading && status === "error" && messages.length === 0;
  const showUnavailable = !loading && !showError && !chatAvailable;
  const showEmpty =
    !loading &&
    !showError &&
    !showUnavailable &&
    messages.length === 0 &&
    chatAvailable;
  const showMessages =
    !loading &&
    !showError &&
    !showUnavailable &&
    messages.length > 0 &&
    chatAvailable;
  const chatReady = status === "ready" && chatAvailable;

  return (
    <>
      {!open && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-30 sm:bottom-5 sm:left-5">
          {/* Twin of the compact music player card: same width, glass shell,
              header, 16:9 media well, footer and OPEN pill. On narrow screens
              it shrinks to a glass app tile so it never meets the player. */}
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            aria-label={`Open room chat, ${roster.length} in the space`}
            title="Open room chat"
            data-testid="people-chat-toggle"
            className="pointer-events-auto relative block h-[min(7.5rem,calc(100vw_-_16rem))] w-[min(7.5rem,calc(100vw_-_16rem))] overflow-hidden rounded-3xl border border-white/15 bg-[#0b0e14]/70 p-0 text-left text-white shadow-[0_22px_60px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl transition hover:border-white/30 hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 sm:h-auto sm:w-[14rem]"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.11] via-transparent to-white/[0.04]"
            />

            {/* Desktop / tablet twin card */}
            <span className="relative hidden sm:block">
              <span className="relative flex items-center gap-2.5 px-3 pt-2.5 pb-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.08] text-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
                  <ChatIcon />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[9px] leading-none font-semibold tracking-[0.22em] text-white/45 uppercase">
                    Room chat
                  </span>
                  <span className="mt-1 block truncate text-[13px] leading-tight font-semibold text-white/95">
                    {roster.length} in the space
                  </span>
                </span>
                <span className="rounded-full border border-white/15 bg-white/[0.07] px-1.5 py-0.5 text-[8px] font-semibold tracking-[0.16em] text-white/50 uppercase">
                  Live
                </span>
              </span>

              {/* Same 16:9 media well as the player, holding the retro icon. */}
              <span className="relative mx-2.5 block overflow-hidden rounded-2xl border border-white/15 bg-black/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),inset_0_0_0_1px_rgba(255,255,255,0.04)]">
                <span className="relative flex aspect-video w-full items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,255,255,0.12),transparent_64%)]"
                  />
                  <ChatIcon className="relative size-16 text-white/95 drop-shadow-[0_2px_0_rgba(0,0,0,0.35)]" />
                </span>
              </span>

              <span className="relative flex items-center gap-2 px-3 pt-2 pb-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] leading-snug font-medium text-white/80">
                    Public room chat
                  </span>
                  <span className="block truncate text-[10px] leading-snug text-white/40">
                    Tap to open the room chat
                  </span>
                </span>
                <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[9px] font-semibold tracking-[0.12em] text-white/65 uppercase">
                  Open
                </span>
              </span>
            </span>

            {/* Small-screen glass app tile */}
            <span className="relative flex h-full w-full flex-col items-center justify-center gap-1.5 sm:hidden">
              <ChatIcon className="size-12 text-white/95 drop-shadow-[0_1px_0_rgba(0,0,0,0.35)] max-[379px]:size-10" />
              <span className="text-[9px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                Chat
              </span>
            </span>
          </button>
        </div>
      )}

      {open && (
        <aside
          id="people-chat-panel"
          aria-label="Room chat"
          data-testid="people-chat-panel"
          className="pointer-events-auto absolute inset-x-2 bottom-2 z-50 flex h-[min(70dvh,34rem)] flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0b0e14]/75 text-white shadow-[0_22px_60px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl sm:inset-x-auto sm:bottom-5 sm:left-5 sm:z-30 sm:h-[min(34rem,calc(100dvh_-_7rem))] sm:w-[21rem] lg:w-[22rem]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.11] via-transparent to-white/[0.04]"
          />

          <div className="relative flex min-h-0 flex-1 flex-col">
            <header className="flex shrink-0 items-center gap-2.5 border-b border-white/10 px-3.5 py-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.08] text-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
                <ChatIcon />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm leading-tight font-semibold text-white/95">
                  Room chat
                </h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-[10px] leading-tight text-white/45">
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-emerald-300/90"
                  />
                  {roster.length} in the space · public
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Collapse chat"
                title="Collapse chat"
                className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.07] text-white/70 transition hover:border-white/35 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
              >
                <CollapseIcon />
              </button>
            </header>

            <div className="relative min-h-0 flex-1">
              {loading && (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-xs text-white/45">
                  <span
                    aria-hidden="true"
                    className="size-5 animate-spin rounded-full border-2 border-white/20 border-t-white/80 motion-reduce:animate-none"
                  />
                  Loading chat…
                </div>
              )}

              {showError && (
                <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                  <p className="text-xs leading-relaxed text-white/55">
                    Chat is unavailable right now.
                  </p>
                  <button
                    type="button"
                    onClick={() => setRetryKey((key) => key + 1)}
                    className="rounded-full border border-white/15 bg-white/[0.07] px-3.5 py-1.5 text-xs font-medium text-white/80 transition hover:border-white/30 hover:bg-white/12 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                  >
                    Try again
                  </button>
                </div>
              )}

              {showUnavailable && (
                <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                  <p className="text-xs leading-relaxed text-white/55">
                    Chat is unavailable right now.
                  </p>
                  <button
                    type="button"
                    onClick={() => setRetryKey((key) => key + 1)}
                    className="rounded-full border border-white/15 bg-white/[0.07] px-3.5 py-1.5 text-xs font-medium text-white/80 transition hover:border-white/30 hover:bg-white/12 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                  >
                    Try again
                  </button>
                </div>
              )}

              {showEmpty && (
                <div className="flex h-full flex-col items-center justify-center gap-2.5 px-8 text-center">
                  <span className="flex size-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/40">
                    <ChatIcon />
                  </span>
                  <p className="text-xs leading-relaxed text-white/50">
                    {mine
                      ? "No messages yet. Say hi to the room."
                      : "No messages yet. Create a chibi and say hi."}
                  </p>
                </div>
              )}

              {showMessages && (
                <div
                  ref={listRef}
                  onScroll={handleScroll}
                  role="log"
                  aria-live="polite"
                  aria-label="Chat messages"
                  data-testid="people-chat-messages"
                  className="h-full space-y-3 overflow-y-auto px-3.5 py-3 [scrollbar-color:rgba(255,255,255,0.2)_transparent] [scrollbar-width:thin]"
                >
                  {messages.map((message) => {
                    const isOwn = Boolean(
                      mine &&
                        !message.author.former &&
                        message.author.id === mine.id,
                    );
                    const person: Person | undefined = message.author.id
                      ? peopleById.get(message.author.id)
                      : undefined;
                    const accent = person
                      ? lookForPerson(person).outfit
                      : null;
                    const authorName = isOwn
                      ? (mine?.name ?? message.author.name)
                      : message.author.name;
                    const initial = (
                      authorName.trim()[0] ?? "?"
                    ).toUpperCase();

                    return (
                      <div
                        key={message.id}
                        className={`flex items-end gap-2 ${
                          isOwn ? "flex-row-reverse" : ""
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] ${
                            accent
                              ? ""
                              : "border-white/15 bg-white/[0.07]"
                          }`}
                          style={
                            accent
                              ? {
                                  borderColor: `${accent}66`,
                                  backgroundColor: `${accent}33`,
                                }
                              : undefined
                          }
                        >
                          {initial}
                        </span>

                        <div
                          className={`flex min-w-0 max-w-[82%] flex-col gap-1 ${
                            isOwn ? "items-end" : "items-start"
                          }`}
                        >
                          <div className="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-none text-white/40">
                            <span className="max-w-full truncate font-medium text-white/65">
                              {isOwn ? "You" : message.author.name}
                            </span>
                            {message.author.former && (
                              <span className="rounded-full border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[8px] font-medium tracking-[0.1em] text-white/40 uppercase">
                                Former visitor
                              </span>
                            )}
                            <time
                              dateTime={message.createdAt}
                              title={formatFullTime(message.createdAt)}
                            >
                              {formatTime(message.createdAt)}
                            </time>
                          </div>

                          <div
                            className={`rounded-2xl px-3 py-2 text-[13px] leading-snug break-words whitespace-pre-wrap ${
                              isOwn
                                ? "rounded-br-sm bg-white text-[#0b0f16] shadow-[0_4px_16px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.8)]"
                                : "rounded-bl-sm border border-white/10 bg-white/[0.07] text-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                            } ${message.pending ? "opacity-70" : ""}`}
                          >
                            {tokenizeChatBody(message.body).map(
                              (segment, index) =>
                                segment.type === "link" ? (
                                  <a
                                    key={index}
                                    href={segment.href}
                                    target="_blank"
                                    rel="noopener noreferrer nofollow"
                                    className="underline decoration-current/40 underline-offset-2 transition hover:decoration-current"
                                  >
                                    {segment.text}
                                  </a>
                                ) : (
                                  <span key={index}>{segment.text}</span>
                                ),
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {chatReady && (
              <div className="shrink-0 border-t border-white/10 px-3.5 py-3">
                {mine ? (
                  <form onSubmit={handleSubmit}>
                    {sendError && (
                      <p
                        role="alert"
                        className="mb-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-1.5 text-[11px] leading-snug text-rose-100/90"
                      >
                        {sendError}
                      </p>
                    )}

                    <div className="flex items-end gap-2 rounded-2xl border border-white/15 bg-white/[0.06] p-1.5 pl-3 transition focus-within:border-white/35 focus-within:bg-white/[0.08]">
                      <textarea
                        ref={textareaRef}
                        value={draft}
                        onChange={(event) => {
                          setDraft(event.target.value);
                          if (sendError) setSendError(null);
                        }}
                        onKeyDown={handleKeyDown}
                        rows={1}
                        maxLength={CHAT_MESSAGE_MAX}
                        placeholder={`Message the room as ${mine.name}…`}
                        aria-label="Chat message"
                        data-testid="people-chat-input"
                        className="max-h-28 min-h-[1.75rem] min-w-0 flex-1 resize-none bg-transparent py-1.5 text-[13px] leading-snug text-white placeholder:text-white/30 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={sending || !draft.trim()}
                        aria-label="Send message"
                        title="Send message"
                        data-testid="people-chat-send"
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-[#0b0e14] shadow-[0_4px_16px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.8)] transition hover:scale-[1.04] hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
                      >
                        {sending ? (
                          <span
                            aria-hidden="true"
                            className="size-4 animate-spin rounded-full border-2 border-[#0b0e14]/25 border-t-[#0b0e14] motion-reduce:animate-none"
                          />
                        ) : (
                          <SendIcon />
                        )}
                      </button>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[10px] leading-none text-white/35">
                      <span className="hidden sm:inline">
                        Enter to send · Shift+Enter for a new line
                      </span>
                      <span className="sm:hidden">Tap send</span>
                      <span
                        className={`tabular-nums ${
                          draft.length >= CHAT_MESSAGE_MAX
                            ? "text-amber-300"
                            : ""
                        }`}
                      >
                        {draft.length}/{CHAT_MESSAGE_MAX}
                      </span>
                    </div>
                  </form>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                    <p className="text-xs leading-snug text-white/65">
                      {registerHint}
                    </p>
                    {canRegister && (
                      <button
                        type="button"
                        onClick={handleCreate}
                        data-testid="people-chat-create"
                        className="mt-2.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0b0f16] shadow-[0_4px_16px_rgba(0,0,0,0.25)] transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                      >
                        Create your chibi
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
