// Dummy roster for the People room. Swap for the Neon-backed list later.

export type Relation =
  | "friend"
  | "family"
  | "colleague"
  | "classmate"
  | "internet"
  | "other";

export type Rarity = 3 | 4 | 5;

export interface Person {
  id: string;
  name: string;
  age: number | null;
  relation: Relation;
  note: string;
  /** Gacha-style rarity, shown as stars in the character profile. */
  rarity: Rarity;
  /** Stable seed for the generated look and temperament. */
  seed: number;
}

export const RELATION_LABEL: Record<Relation, string> = {
  friend: "Friend",
  family: "Family",
  colleague: "Colleague",
  classmate: "Classmate",
  internet: "Internet",
  other: "Other",
};

export const RARITY_LABEL: Record<Rarity, string> = {
  3: "R",
  4: "SR",
  5: "SSR",
};

export const PEOPLE: Person[] = [
  {
    id: "ananya",
    name: "Ananya Rao",
    age: 24,
    relation: "classmate",
    note: "Met in the CS lab. We shipped our first hackathon project at 3am and it never worked again.",
    rarity: 4,
    seed: 918273,
  },
  {
    id: "rohan",
    name: "Rohan Mehta",
    age: 27,
    relation: "colleague",
    note: "Backend engineer on the retrieval team. Reviews my pull requests and my life choices.",
    rarity: 3,
    seed: 4712,
  },
  {
    id: "ishita",
    name: "Ishita Sen",
    age: 23,
    relation: "friend",
    note: "College roommate turned weekend baker. Knows every cafe in Kolkata.",
    rarity: 5,
    seed: 62045,
  },
  {
    id: "arjun",
    name: "Arjun Nair",
    age: 29,
    relation: "colleague",
    note: "Infra lead. Communicates almost entirely in Terraform diffs.",
    rarity: 3,
    seed: 88123,
  },
  {
    id: "meera",
    name: "Meera Iyer",
    age: 26,
    relation: "family",
    note: "Cousin. Sends memes at 2am and expects a full review by morning.",
    rarity: 4,
    seed: 303377,
  },
  {
    id: "dev",
    name: "Dev Patel",
    age: 25,
    relation: "internet",
    note: "Found the blog through a Hacker News thread three years ago and never left.",
    rarity: 3,
    seed: 15402,
  },
  {
    id: "tara",
    name: "Tara Bose",
    age: 22,
    relation: "classmate",
    note: "Design partner on every side project I have ever abandoned halfway through.",
    rarity: 5,
    seed: 559001,
  },
  {
    id: "kabir",
    name: "Kabir Sharma",
    age: 31,
    relation: "friend",
    note: "Met at a Bengaluru meetup. Argues about databases for sport.",
    rarity: 4,
    seed: 77721,
  },
];
