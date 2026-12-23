import type { Relation } from "../people";

/** Short lines that fit inside a speech bubble. */
export const GENERIC_LINES: string[] = [
  "hey, you made it",
  "this place is nice",
  "how did you find this site?",
  "love the wallpaper",
  "is the jukebox working?",
  "someone should water that plant",
  "what year is it again?",
  "nice desk setup",
  "i've been here before",
  "the grid is leaking",
  "coffee's cold again",
  "who's the guy at the desk?",
  "no way, you too?",
  "brb getting a drink",
];

export const HOST_LINES: string[] = [
  "welcome to my corner of the web",
  "thanks for stopping by",
  "grab a chibi and stay a while",
  "built this with three.js and coffee",
  "glad you found the place",
];

export const RELATION_LINES: Record<Relation, string[]> = {
  friend: [
    "still owe you a coffee",
    "we should do this more",
    "you never text back",
    "remember that trip?",
    "Come online",
    
  ],
  family: [
    "did you eat?",
    "call your mother",
    "you look tired",
    "come home soon",
  ],
  colleague: [
    "did you see standup notes?",
    "deploy is green",
    "who broke staging?",
    "review my PR?",
    "work from home tomorrow lessgo", 
    "Coffee break needed"
  ],
  classmate: [
    "did you finish the assignment?",
    "that lab was brutal",
    "3am deadline again",
    "professor still emails you?",
  ],
  internet: [
    "found you on HN",
    "your site loads fast",
    "nice terminal",
    "what stack is this?",
  ],
  other: ["hey stranger", "small internet, huh"],
};

export const COFFEE_LINES = {
  invite: [
    "coffee break?",
    "want to grab a coffee?",
    "espresso run?",
    "coffee? my treat",
  ],
  accept: ["i'm in", "yes please", "needed this", "let's go"],
  order: [
    "two coffees, please",
    "one sugar, right?",
    "make it a double",
    "extra hot, please",
  ],
  pickUp: ["got mine", "that smells great", "finally, coffee", "back in a sec"],
  cheer: ["cheers", "worth the walk", "much better", "caffeine acquired"],
} as const;

export function pickCoffeeLine(
  kind: keyof typeof COFFEE_LINES,
  rand: () => number = Math.random,
) {
  const lines = COFFEE_LINES[kind];
  return lines[Math.floor(rand() * lines.length)];
}

/** Lines a chibi says while heading over to grab a vended can. */
export const CAN_LINES = [
  "ooh a cold one",
  "ah needed a cold one today",
  "don't mind if I do",
  "free soda !!",
] as const;

export const CAN_PICKUP_LINE = "refreshing";

export function pickCanLine(rand: () => number = Math.random) {
  return CAN_LINES[Math.floor(rand() * CAN_LINES.length)];
}

export function pickLine(
  relation: Relation,
  rand: () => number = Math.random,
  host = false,
) {
  if (host) {
    return HOST_LINES[Math.floor(rand() * HOST_LINES.length)];
  }
  // Mostly generic chatter, occasionally something relation-specific.
  const source =
    rand() < 0.45 ? RELATION_LINES[relation] : GENERIC_LINES;
  return source[Math.floor(rand() * source.length)];
}
