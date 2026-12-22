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

/** Permanent cast baked into the space. Visitors come from the database. */
export const PEOPLE: Person[] = [HOST];
