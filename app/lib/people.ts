// The People room roster: the host chibi plus visitor chibis loaded from the
// database at runtime.

import { lookFromSeed, type Look } from "./room/look";

export type Relation =
  | "friend"
  | "family"
  | "colleague"
  | "classmate"
  | "internet"
  | "other";

export const RELATIONS: Relation[] = [
  "friend",
  "family",
  "colleague",
  "classmate",
  "internet",
  "other",
];

export interface Person {
  id: string;
  name: string;
  age: number | null;
  relation: Relation;
  note: string;
  /** Stable seed for the generated look and temperament. */
  seed: number;
  /** Explicit look for the host and visitor chibis. */
  look?: Look;
  /** The site's host: pinned at the centre of the space, not editable. */
  host?: boolean;
}

export const RELATION_LABEL: Record<Relation, string> = {
  friend: "Friend",
  family: "Family",
  colleague: "Colleague",
  classmate: "Classmate",
  internet: "Internet",
  other: "Other",
};

/** The look used to render a person (visitor looks are pre-generated). */
export function lookForPerson(person: Person): Look {
  return person.look ?? lookFromSeed(person.seed);
}

export const HOST_ID = "mainak";
const HOST_SEED = 20495;
const HOST_LOOK: Look = {
  ...lookFromSeed(HOST_SEED, "male"),
  // The host's shirt is always red so he stands out in the centre.
  outfit: "#e63946",
};

/** Mainak's permanent chibi: anchored at the centre and never editable. */
export const HOST: Person = {
  id: HOST_ID,
  name: "Mainak Dey",
  age: null,
  relation: "other",
  note: "The guy whose site this is. Applied AI engineer in Bengaluru, building RAG pipelines and retro desktops.",
  seed: HOST_SEED,
  look: HOST_LOOK,
  host: true,
};

/**
 * Resident cast who always hang out in the space alongside Mainak. They are
 * ordinary chibis (generated looks from stable seeds) with their own names,
 * notes and wandering routines; real visitors come from the database.
 */
const RESIDENT_CAST: Array<{
  id: string;
  name: string;
  relation: Relation;
  note: string;
  seed: number;
}> = [
  {
    id: "dwight-schrute",
    name: "Dwight Schrute",
    relation: "other",
    note: "Assistant to the Regional Manager. Beet farmer, paper salesman, volunteer sheriff's deputy.",
    seed: 31001,
  },
  {
    id: "steve-carell",
    name: "Steve Carell",
    relation: "other",
    note: "Branch manager energy. Makes every meeting — and every chibi — a little funnier.",
    seed: 31002,
  },
  {
    id: "pam",
    name: "Pam",
    relation: "internet",
    note: "Receptionist with a sketchbook. Probably drawing the other chibis right now.",
    seed: 31003,
  },
  {
    id: "jim",
    name: "Jim",
    relation: "internet",
    note: "Professional prankster. Check behind your stapler — it's probably in jelly.",
    seed: 31004,
  },
  {
    id: "oscar",
    name: "Oscar",
    relation: "other",
    note: "The voice of reason in the room, and the best-dressed chibi here.",
    seed: 31005,
  },
  {
    id: "ruskin-bond",
    name: "Ruskin Bond",
    relation: "other",
    note: "Landour's favourite storyteller, here for the mountain air and a cup of chai.",
    seed: 31006,
  },
  {
    id: "tate-mcrae",
    name: "Tate McRae",
    relation: "internet",
    note: "Dance floor regular. Never misses a beat when the disco ball drops.",
    seed: 31007,
  },
  {
    id: "bmtc-conductor",
    name: "BMTC Bus conductor uncle",
    relation: "other",
    note: "Ticket please! he says and asks which bus stop, while I stammer pronouncing the bus stop names. Kuve.. kuvem...kuvempunagar",
    seed: 31008,
  },
  {
    id: "sharbat-aunty",
    name: "Sharbat Aunty",
    relation: "other",
    note: "Summer's and my personal hero — serving cold ganna juice and a bright smile guaranteed to make your day.",
    seed: 31009,
  },
  {
    id: "hulk",
    name: "Hulk",
    relation: "other",
    note: "Big, green, and surprisingly gentle. Just don't make him angry.",
    seed: 31010,
  },
  {
    id: "tony-stark",
    name: "Tony Stark",
    relation: "internet",
    note: "Genius, billionaire, playboy, philanthropist — and occasional hologram.",
    seed: 31011,
  },
  {
    id: "steve-rogers",
    name: "Steve Rogers",
    relation: "friend",
    note: "Super-soldier with an old-school moral compass and a shield he never drops.",
    seed: 31012,
  },
  {
    id: "thor",
    name: "Thor",
    relation: "friend",
    note: "God of Thunder, part-time gamer, full-time loud.",
    seed: 31013,
  },
  {
    id: "natasha-romanoff",
    name: "Natasha Romanoff",
    relation: "colleague",
    note: "Red Room graduate; always three steps ahead of everyone in the room.",
    seed: 31014,
  },
  {
    id: "peter-parker",
    name: "Peter Parker",
    relation: "internet",
    note: "Friendly neighbourhood chibi. Probably taking photos of the disco ball.",
    seed: 31015,
  },
  {
    id: "loki",
    name: "Loki",
    relation: "other",
    note: "God of Mischief; definitely not plotting anything behind that smile.",
    seed: 31016,
  },
  {
    id: "wanda-maximoff",
    name: "Wanda Maximoff",
    relation: "other",
    note: "Wields chaos magic and the best red glow in the room.",
    seed: 31017,
  },
  {
    id: "stephen-strange",
    name: "Stephen Strange",
    relation: "colleague",
    note: "Former surgeon, current Sorcerer Supreme; keeps an eye on every timeline.",
    seed: 31018,
  },
  {
    id: "ross-geller",
    name: "Ross Geller",
    relation: "friend",
    note: "Paleontologist. We were on a break!",
    seed: 31019,
  },
  {
    id: "rachel-green",
    name: "Rachel Green",
    relation: "friend",
    note: "Fashion buyer with great hair and even better coffee orders.",
    seed: 31020,
  },
  {
    id: "monica-geller",
    name: "Monica Geller",
    relation: "friend",
    note: "Cleanest group formation in the room. Could probably organise the disco floor.",
    seed: 31021,
  },
  {
    id: "chandler-bing",
    name: "Chandler Bing",
    relation: "friend",
    note: "Could sarcasm BE any more his thing?",
    seed: 31022,
  },
  {
    id: "joey-tribbiani",
    name: "Joey Tribbiani",
    relation: "friend",
    note: "How you doin'? Currently auditioning for a sandwich commercial.",
    seed: 31023,
  },
  {
    id: "phoebe-buffay",
    name: "Phoebe Buffay",
    relation: "friend",
    note: "Smelly Cat enthusiast and the room's resident folk singer.",
    seed: 31024,
  },
  {
    id: "michael-scott",
    name: "Michael Scott",
    relation: "colleague",
    note: "World's best boss. (His mug says so.)",
    seed: 31025,
  },
  {
    id: "angela-martin",
    name: "Angela Martin",
    relation: "colleague",
    note: "Head of the Party Planning Committee. Cat lover. Strict about desk tidiness.",
    seed: 31026,
  },
  {
    id: "kevin-malone",
    name: "Kevin Malone",
    relation: "colleague",
    note: "Accountant. Keeps the room's chili supplies secure.",
    seed: 31027,
  },
  {
    id: "stanley-hudson",
    name: "Stanley Hudson",
    relation: "colleague",
    note: "Countdown to the group's next break. Crossword puzzle in hand.",
    seed: 31028,
  },
  {
    id: "kelly-kapoor",
    name: "Kelly Kapoor",
    relation: "internet",
    note: "Pop culture correspondent and the latest gossip source.",
    seed: 31029,
  },
  {
    id: "toby-flenderson",
    name: "Toby Flenderson",
    relation: "colleague",
    note: "HR. Everyone's favourite person to ignore — except Dwight.",
    seed: 31030,
  },
];

const RESIDENT_LOOKS = new Map<string, Look>();
for (const resident of RESIDENT_CAST) {
  RESIDENT_LOOKS.set(resident.id, lookFromSeed(resident.seed));
}

/** Resident chibis who arrive through the entrance like visitors but live
 *  only in client code (never written to the database). */
export const RESIDENT_PEOPLE: Person[] = RESIDENT_CAST.map((resident) => ({
  ...resident,
  age: null,
  look: RESIDENT_LOOKS.get(resident.id),
}));

/** Permanent cast baked into the space. Visitors come from the database. */
export const PEOPLE: Person[] = [HOST, ...RESIDENT_PEOPLE];
