// The single place the terminal UI talks to a "brain".
//
// Right now this is a local, scripted mock, so the UI works with zero backend
// and zero cost. Later, replace the body of `askBot` with a call to a server
// route (e.g. `fetch("/api/chat", ...)`) that resolves to the same `BotReply`
// shape — the terminal component will not need to change.

import { profile } from "./content";

export interface BotReply {
  /** Lines of bot output; rendered as one terminal block. */
  lines: string[];
  /** Commands offered as clickable chips after the reply. */
  suggestions?: string[];
  /** When true, the terminal wipes the screen instead of printing lines. */
  clear?: boolean;
}

/** "https://www.github.com/x/" -> "github.com/x" */
function prettyUrl(url: string) {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

export const GREETING =
  "Hi, I'm the terminal version of Mainak. Type a command, or pick one below — 'help' lists everything I know.";

export const INITIAL_SUGGESTIONS = [
  "whoami",
  "experience",
  "projects",
  "skills",
  "contact",
  "tron",
  "help",
];

const ANSWERS: Record<string, BotReply> = {
  whoami: {
    lines: [
      "Mainak Dey — applied AI engineer, Bengaluru.",
      "I build RAG ingestion pipelines, hybrid vector search",
      "systems and the backend services around them.",
      "Python · TypeScript · Node.js · Redis.",
    ],
    suggestions: ["experience", "projects", "contact"],
  },
  experience: {
    lines: [
      "Experience:",
      "  Truedax Studio — Python Intern",
      "    Bengaluru · Nov 2026 – now",
      "    RAG ingestion; custom sparse + dense search.",
      "  BetaTest Solutions — SWE Intern",
      "    Remote · Jan – Oct 2026",
      "    YouTuneIn backend; Redis caching cut latency 90%.",
      "  DevFusion — SWE Intern",
      "    Remote · Jan – Mar 2025",
      "    Python Telegram bot built on Perplexity AI.",
    ],
    suggestions: ["projects", "skills", "contact"],
  },
  projects: {
    lines: [
      "Selected projects:",
      "  HashEnv — automatic .env injection for every app.",
      "    FastAPI + Typer CLI share a Redis-backed cache",
      "    in front of Neon Postgres; Firebase auth, Render",
      "    hosting and Better Stack uptime checks.",
    ],
    suggestions: ["experience", "skills", "contact"],
  },
  skills: {
    lines: [
      "Languages  Python · Go · TypeScript · Dart",
      "Backend    FastAPI · Node.js · Django · Redis",
      "Retrieval  RAG ingestion · hybrid search · Qdrant",
      "Cloud      AWS · ElastiCache · Docker · Cloudflare",
      "Data       PostgreSQL · SQL",
      "Workflows  Temporal",
    ],
    suggestions: ["experience", "projects", "contact"],
  },
  contact: {
    lines: [
      `Email    ${profile.links.email}`,
      `GitHub   ${prettyUrl(profile.links.github)}`,
      `LinkedIn ${prettyUrl(profile.links.linkedin)}`,
      profile.location,
      "Open to backend, AI and platform roles.",
    ],
    suggestions: ["whoami", "projects"],
  },
  help: {
    lines: [
      "Available commands:",
      "  whoami      who is Mainak?",
      "  experience  where has he worked?",
      "  projects    what has he built?",
      "  skills      what does he work with?",
      "  contact     how to reach him",
      "  tron        enter the Grid — Tron theme + music",
      "  tron off    leave the Grid and restore your look",
      "  clear       wipe the screen",
      "Anything else? This bot is scripted — email me for",
      "the real conversation.",
    ],
    suggestions: INITIAL_SUGGESTIONS,
  },
  clear: {
    lines: [],
    clear: true,
    suggestions: INITIAL_SUGGESTIONS,
  },
};

const FALLBACK_SUGGESTIONS = [
  "whoami",
  "experience",
  "projects",
  "contact",
  "help",
];

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function askBot(rawMessage: string): Promise<BotReply> {
  const command = rawMessage
    .trim()
    .toLowerCase()
    .replace(/^\$\s*/, "");

  // Fake a little thinking time so replies feel alive.
  await sleep(450 + Math.min(command.length * 15, 500));

  const reply = ANSWERS[command];
  if (reply) return reply;

  return {
    lines: [
      `I don't have a scripted answer for "${command}" yet.`,
      "Try 'help' to see what I can do.",
    ],
    suggestions: FALLBACK_SUGGESTIONS,
  };
}
