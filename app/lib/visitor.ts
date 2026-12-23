// Shared visitor-chibi types and validation. Used by the API routes on the
// server and by the creator/profile UI in the browser.

import { RELATIONS, type Person, type Relation } from "./people";
import {
  lookFromSeed,
  parseLook,
  type Gender,
  type Look,
} from "./room/look";

export const NAME_MAX = 24;
export const FUN_FACT_MAX = 140;
/** Maximum number of visitor chibis allowed in the space at once. */
export const VISITOR_LIMIT = 24;
/** New chibis allowed per browser IP within the rate-limit window. */
export const RATE_LIMIT_MAX = 5;
export const RATE_LIMIT_WINDOW_HOURS = 24;

/** The signed-in-by-cookie visitor's own record (includes the private gender). */
export interface OwnChibi {
  id: string;
  name: string;
  relation: Relation;
  funFact: string;
  gender: Gender;
  seed: number;
  look: Look;
}

export interface PeopleResponse {
  people: Person[];
  mine: OwnChibi | null;
  registrationOpen: boolean;
  serviceAvailable: boolean;
  visitorCount: number;
  visitorLimit: number;
}

export interface CreateChibiInput {
  name: string;
  relation: Relation;
  funFact: string;
  gender: Gender;
  seed: number;
  /** Optional explicitly customised look; generated from the seed if omitted. */
  look?: Look;
}

export interface UpdateChibiInput {
  name: string;
  relation: Relation;
  funFact: string;
  gender: Gender;
  /** Optional replacement look; the stored look is kept if omitted. */
  look?: Look;
}

/** Turn a visitor's own record into the public Person shown in the space. */
export function personFromOwn(chibi: OwnChibi): Person {
  return {
    id: chibi.id,
    name: chibi.name,
    age: null,
    relation: chibi.relation,
    note: chibi.funFact,
    seed: chibi.seed,
    look: chibi.look,
  };
}

/** Build the owner's record from the stored fields and saved/custom look. */
export function ownChibiFromRow(row: {
  id: string;
  name: string;
  relation: Relation;
  fun_fact: string;
  gender: Gender;
  seed: number;
  look?: unknown;
}): OwnChibi {
  return {
    id: row.id,
    name: row.name,
    relation: row.relation,
    funFact: row.fun_fact,
    gender: row.gender,
    seed: row.seed,
    look: parseLook(row.look) ?? lookFromSeed(row.seed, row.gender),
  };
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const BLOCKED_WORDS = [
  "asshole",
  "bastard",
  "bitch",
  "boob",
  "boobs",
  "chink",
  "cunt",
  "dick",
  "dildo",
  "faggot",
  "fuck",
  "fucking",
  "kike",
  "nazi",
  "nigga",
  "nigger",
  "penis",
  "porn",
  "pussy",
  "rape",
  "retard",
  "slut",
  "spic",
  "tranny",
  "vagina",
  "whore",
];

const BLOCKED_PATTERNS = BLOCKED_WORDS.map(
  (word) => new RegExp(`\\b${word}\\b`, "i"),
);

function normalizeText(value: string) {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function hasBlockedWord(value: string) {
  return BLOCKED_PATTERNS.some((pattern) => pattern.test(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isRelation(value: unknown): value is Relation {
  return typeof value === "string" && RELATIONS.includes(value as Relation);
}

export function isGender(value: unknown): value is Gender {
  return value === "male" || value === "female";
}

interface CommonFields {
  name: string;
  relation: Relation;
  funFact: string;
  gender: Gender;
}

function validateCommon(raw: Record<string, unknown>): ValidationResult<CommonFields> {
  if (typeof raw.name !== "string") {
    return { ok: false, error: "Please enter your name." };
  }
  const name = normalizeText(raw.name);
  if (name.length === 0) {
    return { ok: false, error: "Please enter your name." };
  }
  if (name.length > NAME_MAX) {
    return { ok: false, error: `Name must be ${NAME_MAX} characters or fewer.` };
  }
  if (hasBlockedWord(name)) {
    return { ok: false, error: "Please keep your name friendly." };
  }

  if (!isRelation(raw.relation)) {
    return { ok: false, error: "Pick how you're connected to Mainak." };
  }

  if (raw.funFact !== undefined && raw.funFact !== null && typeof raw.funFact !== "string") {
    return { ok: false, error: "Fun fact must be text." };
  }
  const funFact = normalizeText(
    typeof raw.funFact === "string" ? raw.funFact : "",
  );
  if (funFact.length > FUN_FACT_MAX) {
    return {
      ok: false,
      error: `Fun fact must be ${FUN_FACT_MAX} characters or fewer.`,
    };
  }
  if (hasBlockedWord(funFact)) {
    return { ok: false, error: "Please keep your fun fact friendly." };
  }

  if (!isGender(raw.gender)) {
    return { ok: false, error: "Pick a gender for your chibi." };
  }

  return {
    ok: true,
    value: { name, relation: raw.relation, funFact, gender: raw.gender },
  };
}

function validateLookField(
  raw: Record<string, unknown>,
): ValidationResult<Look | undefined> {
  if (raw.look === undefined || raw.look === null) {
    return { ok: true, value: undefined };
  }
  const look = parseLook(raw.look);
  if (!look) {
    return {
      ok: false,
      error: "Pick a valid chibi look from the available options.",
    };
  }
  return { ok: true, value: look };
}

export function validateCreateInput(raw: unknown): ValidationResult<CreateChibiInput> {
  if (!isRecord(raw)) {
    return { ok: false, error: "Invalid request." };
  }
  const common = validateCommon(raw);
  if (!common.ok) return common;

  const seed = raw.seed;
  if (
    typeof seed !== "number" ||
    !Number.isInteger(seed) ||
    seed < 1 ||
    seed > 2147483647
  ) {
    return { ok: false, error: "Invalid character seed." };
  }

  const look = validateLookField(raw);
  if (!look.ok) return look;

  return {
    ok: true,
    value: {
      ...common.value,
      seed,
      ...(look.value ? { look: look.value } : {}),
    },
  };
}

export function validateUpdateInput(raw: unknown): ValidationResult<UpdateChibiInput> {
  if (!isRecord(raw)) {
    return { ok: false, error: "Invalid request." };
  }
  const common = validateCommon(raw);
  if (!common.ok) return common;

  const look = validateLookField(raw);
  if (!look.ok) return look;

  return {
    ok: true,
    value: {
      ...common.value,
      ...(look.value ? { look: look.value } : {}),
    },
  };
}

/** Fresh seed for a new random chibi look. */
export function randomSeed(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return 1 + (buffer[0] % 2147483646);
}
