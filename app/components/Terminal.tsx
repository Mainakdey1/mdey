"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  askBot,
  GREETING,
  INITIAL_SUGGESTIONS,
  type BotReply,
} from "../lib/chat";

interface Line {
  id: number;
  role: "user" | "bot";
  text: string;
}

const USER_PROMPT = "visitor@mdey:~$";
const BOT_PROMPT = "bot@mdey:~$";

interface TerminalProps {
  /**
   * Lets desktop commands (like `tron`) run side effects such as switching the
   * theme or starting music. Return a reply to skip `askBot`, or null to let
   * the bot answer normally.
   */
  onCommand?: (raw: string) => Promise<BotReply | null> | BotReply | null;
}

/**
 * Frameless chat body. The desktop's Window component supplies the chrome
 * (title bar, minimize/close buttons, dragging).
 */
export default function Terminal({ onCommand }: TerminalProps) {
  const [lines, setLines] = useState<Line[]>([
    { id: 0, role: "bot", text: GREETING },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>(INITIAL_SUGGESTIONS);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const nextId = useRef(1);
  const alive = useRef(true);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const historyRef = useRef<string[]>([]);
  const historyPos = useRef(-1);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Keep the newest line in view.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [lines, busy]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || busy) return;

      historyRef.current = [...historyRef.current, text];
      historyPos.current = -1;
      setInput("");
      setSuggestions([]);
      setBusy(true);
      setLines((prev) => [
        ...prev,
        { id: nextId.current++, role: "user", text },
      ]);

      try {
        // Run desktop commands first (and synchronously inside the gesture,
        // so audio is allowed to start), then fall back to the bot.
        const commandReply = onCommand ? await onCommand(text) : null;
        const reply = commandReply ?? (await askBot(text));
        if (!alive.current) return;

        if (reply.clear) {
          setLines([
            {
              id: nextId.current++,
              role: "bot",
              text: 'Screen cleared. Type "help" if you need me.',
            },
          ]);
        } else {
          setLines((prev) => [
            ...prev,
            {
              id: nextId.current++,
              role: "bot",
              text: reply.lines.join("\n"),
            },
          ]);
        }
        setSuggestions(reply.suggestions ?? []);
      } catch {
        if (!alive.current) return;
        setLines((prev) => [
          ...prev,
          {
            id: nextId.current++,
            role: "bot",
            text: "Something went wrong on my end. Try again in a moment.",
          },
        ]);
        setSuggestions(INITIAL_SUGGESTIONS);
      } finally {
        if (alive.current) {
          setBusy(false);
          inputRef.current?.focus();
        }
      }
    },
    [busy, onCommand],
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send(input);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const history = historyRef.current;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!history.length) return;
      historyPos.current =
        historyPos.current === -1
          ? history.length - 1
          : Math.max(0, historyPos.current - 1);
      setInput(history[historyPos.current]);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (historyPos.current === -1) return;
      historyPos.current += 1;
      if (historyPos.current >= history.length) {
        historyPos.current = -1;
        setInput("");
      } else {
        setInput(history[historyPos.current]);
      }
    }
  };

  const focusInput = () => {
    if (window.getSelection()?.toString()) return;
    inputRef.current?.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0c0f0e] font-mono text-[#c9d1d9]">
      {/* Conversation log */}
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        onClick={focusInput}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4 text-xs leading-6 [scrollbar-color:#2a312e_transparent] [scrollbar-width:thin] sm:text-[13px]"
      >
        {lines.map((line) => (
          <div key={line.id} className="flex gap-2">
            <span
              aria-hidden="true"
              className={`shrink-0 select-none ${
                line.role === "user" ? "text-[#7ee787]" : "text-[#f2cc60]"
              }`}
            >
              {line.role === "user" ? USER_PROMPT : BOT_PROMPT}
            </span>
            <span
              className={`min-w-0 whitespace-pre-wrap break-words ${
                line.role === "user" ? "text-[#e6edf3]" : "text-[#b6c2bc]"
              }`}
            >
              {line.text}
            </span>
          </div>
        ))}

        {busy && (
          <div className="flex gap-2" aria-label="Bot is typing">
            <span
              aria-hidden="true"
              className="shrink-0 select-none text-[#f2cc60]"
            >
              {BOT_PROMPT}
            </span>
            <span aria-hidden="true" className="flex items-center gap-1 pt-2">
              <span
                className="size-1.5 animate-bounce rounded-full bg-[#8b949e]"
                style={{ animationDelay: "0ms" }}
              />
              <span
                className="size-1.5 animate-bounce rounded-full bg-[#8b949e]"
                style={{ animationDelay: "150ms" }}
              />
              <span
                className="size-1.5 animate-bounce rounded-full bg-[#8b949e]"
                style={{ animationDelay: "300ms" }}
              />
            </span>
          </div>
        )}
      </div>

      {/* Quick commands */}
      {!busy && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void send(suggestion)}
              disabled={busy}
              className="rounded-md border border-[#2a312e] bg-[#141917] px-2.5 py-1 font-mono text-xs text-[#7ee787] transition-colors hover:border-[#7ee787]/50 hover:bg-[#1a211e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7ee787]"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {/* Input line */}
      <form
        onSubmit={handleSubmit}
        className="flex shrink-0 items-center gap-2 border-t border-[#1f2523] bg-[#0a0d0c] px-4 py-3"
      >
        <span
          aria-hidden="true"
          className="shrink-0 select-none text-xs text-[#7ee787] sm:text-[13px]"
        >
          {USER_PROMPT}
        </span>
        <input
          ref={inputRef}
          id="terminal-input"
          name="message"
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={busy}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Terminal command input"
          placeholder="type a command…"
          className="min-w-0 flex-1 bg-transparent font-mono text-base text-[#e6edf3] caret-[#7ee787] outline-none placeholder:text-[#4d5853] disabled:opacity-60 sm:text-[13px]"
        />
      </form>
    </div>
  );
}
