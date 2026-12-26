// Content for the Thoughts page. One placeholder note for now; structured
// blocks keep rendering dependency-free and make it easy to replace with a
// real content source later (MDX, a database, or the admin panel).

export type ThoughtBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "quote"; text: string; cite?: string }
  | { type: "list"; items: string[] };

export interface Thought {
  slug: string;
  title: string;
  excerpt: string;
  /** Calendar date in YYYY-MM-DD form. */
  date: string;
  readMinutes: number;
  tags: string[];
  body: ThoughtBlock[];
}

const THOUGHTS: Thought[] = [
  {
    slug: "a-room-a-desktop-and-a-small-sunrise",
    title: "A room, a desktop, and a small sunrise",
    excerpt:
      "On building tiny places on the internet, learning out loud, and why this corner of the site begins with a quiet morning in the mountains.",
    date: "2026-12-26",
    readMinutes: 3,
    tags: ["Notes", "Making"],
    body: [
      {
        type: "paragraph",
        text: "I have been spending my evenings building small places on the internet. A desktop that boots like it is 1995. A room where friends — real and pixel-made — wander around and occasionally throw each other. A quiet calendar that remembers whether I showed up for RAG architectures and system design. None of it is strictly necessary, which is probably why I like it.",
      },
      {
        type: "paragraph",
        text: "Most of my working hours go into making systems behave: retrieval pipelines, hybrid search, reranking, evaluation loops. You measure things, tighten them, and learn that the interesting failures live in the seams. This site scratches the same itch from the other side — it is all seams. A button that is slightly too small. A camera that settles a second too late. A streak counter that refuses to be impressed by good intentions.",
      },
      { type: "heading", text: "Why a sunrise?" },
      {
        type: "paragraph",
        text: "Because most personal sites feel like a lobby. You step in, a résumé blinks at you, and you are back out on the street before the door has finished closing. I wanted this page to feel like stepping outside before the day starts. A low sun, a few layers of mist, not much asking for your attention. A place to put half-formed thoughts without dressing them up as advice.",
      },
      {
        type: "quote",
        text: "A good corner of the internet does not ask you to do anything. It just makes you want to stay a little longer.",
      },
      { type: "heading", text: "What will end up here" },
      {
        type: "paragraph",
        text: "Short notes, mostly. Things I am learning while building retrieval systems, small observations about interfaces, the occasional longer piece when an idea refuses to stay in a notebook. I am not aiming for a publishing schedule. I am aiming for a place that grows slowly and is worth coming back to.",
      },
      {
        type: "list",
        items: [
          "Field notes from whatever I am building or breaking that week.",
          "Plain-language explanations of retrieval and system design ideas.",
          "Half-formed thoughts about the small, strange web.",
        ],
      },
      {
        type: "paragraph",
        text: "For now it is one note and a sunrise. If you have read this far, thank you for sitting here for a minute. There will be more, and they will arrive at their own pace.",
      },
    ],
  },
];

export function getAllThoughts(): Thought[] {
  return THOUGHTS;
}

export function getThought(slug: string): Thought | null {
  return THOUGHTS.find((thought) => thought.slug === slug) ?? null;
}

/** Format a YYYY-MM-DD date as e.g. "December 26, 2026" without timezone drift. */
export function formatThoughtDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}
