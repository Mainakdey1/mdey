// Pure look generation shared by the browser (preview + rendering) and the
// server (visitor chibis). Deliberately free of Three.js imports so route
// handlers can use it cheaply.

export type Gender = "male" | "female";

export const GENDER_LABEL: Record<Gender, string> = {
  male: "Male",
  female: "Female",
};

export interface Look {
  skin: string;
  hair: string;
  outfit: string;
  accent: string;
  pants: string;
  shoe: string;
  eye: string;
  hairStyle: number;
  accessory: number;
  cape: boolean;
}

export const SKIN_COLORS = [
  "#ffdcc0",
  "#f2c39b",
  "#dda275",
  "#c28455",
  "#9c6339",
  "#74452a",
] as const;

export const HAIR_COLORS = [
  "#ff8fb1",
  "#c79bff",
  "#8fe3d0",
  "#7cc7ff",
  "#ffd166",
  "#ff9f68",
  "#f4f1ea",
  "#b06a4a",
  "#5a4a7a",
  "#2b2b3a",
] as const;

export const OUTFIT_COLORS = [
  "#7b6cff",
  "#ff6f91",
  "#2ec4b6",
  "#ffb703",
  "#b388ff",
  "#4cc9f0",
  "#f72585",
  "#5f7161",
] as const;

export const ACCENT_COLORS = [
  "#ffe08a",
  "#ffffff",
  "#ffd6e8",
  "#c8fff0",
  "#ffc6a8",
  "#d8ccff",
] as const;

export const PANTS_COLORS = [
  "#2b3550",
  "#3d2f4f",
  "#26343a",
  "#4a3a2f",
  "#2f2f45",
] as const;

export const SHOE_COLORS = ["#241f2e", "#3b2b1e", "#2a3340", "#4a3a4a"] as const;

export const EYE_COLORS = [
  "#7a4dff",
  "#2ec4b6",
  "#ff5d8f",
  "#4cc9f0",
  "#ffb703",
  "#9b5de5",
] as const;

export const HAIR_STYLE_COUNT = 7;
export const ACCESSORY_COUNT = 7;

/** Human-readable names for the hair-style picker (indexed by hairStyle). */
export const HAIR_STYLE_OPTIONS = [
  { id: 0, label: "Twin tails" },
  { id: 1, label: "Ponytail" },
  { id: 2, label: "Bob" },
  { id: 3, label: "Spiky" },
  { id: 4, label: "Long" },
  { id: 5, label: "Space buns" },
  { id: 6, label: "Braid" },
] as const;

/** Human-readable names for the accessory picker (indexed by accessory). */
export const ACCESSORY_OPTIONS = [
  { id: 0, label: "None" },
  { id: 1, label: "Halo" },
  { id: 2, label: "Cat ears" },
  { id: 3, label: "Headphones" },
  { id: 4, label: "Ribbon" },
  { id: 5, label: "Crown" },
  { id: 6, label: "Star pin" },
] as const;

const SKIN_SET = new Set<string>(SKIN_COLORS);
const HAIR_SET = new Set<string>(HAIR_COLORS);
const OUTFIT_SET = new Set<string>(OUTFIT_COLORS);
const ACCENT_SET = new Set<string>(ACCENT_COLORS);
const PANTS_SET = new Set<string>(PANTS_COLORS);
const SHOE_SET = new Set<string>(SHOE_COLORS);
const EYE_SET = new Set<string>(EYE_COLORS);

function isStyleIndex(value: unknown, count: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < count
  );
}

/**
 * Validate an untrusted look against the shared palettes. Returns a clean
 * Look copy (or null) so both API writes and old database rows can use it.
 */
export function parseLook(value: unknown): Look | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.skin !== "string" ||
    !SKIN_SET.has(raw.skin) ||
    typeof raw.hair !== "string" ||
    !HAIR_SET.has(raw.hair) ||
    typeof raw.outfit !== "string" ||
    !OUTFIT_SET.has(raw.outfit) ||
    typeof raw.accent !== "string" ||
    !ACCENT_SET.has(raw.accent) ||
    typeof raw.pants !== "string" ||
    !PANTS_SET.has(raw.pants) ||
    typeof raw.shoe !== "string" ||
    !SHOE_SET.has(raw.shoe) ||
    typeof raw.eye !== "string" ||
    !EYE_SET.has(raw.eye) ||
    !isStyleIndex(raw.hairStyle, HAIR_STYLE_COUNT) ||
    !isStyleIndex(raw.accessory, ACCESSORY_COUNT) ||
    typeof raw.cape !== "boolean"
  ) {
    return null;
  }
  return {
    skin: raw.skin,
    hair: raw.hair,
    outfit: raw.outfit,
    accent: raw.accent,
    pants: raw.pants,
    shoe: raw.shoe,
    eye: raw.eye,
    hairStyle: raw.hairStyle,
    accessory: raw.accessory,
    cape: raw.cape,
  };
}

const ALL_HAIR_STYLES = [0, 1, 2, 3, 4, 5, 6];
const ALL_ACCESSORIES = [0, 1, 2, 3, 4, 5, 6];

// The chibi's gender only selects which hair/accessory pool the random look
// draws from; colours, outfits and capes stay shared.
const FEMALE_HAIR_STYLES = [0, 1, 2, 4, 5, 6];
const MALE_HAIR_STYLES = [1, 2, 3];
const FEMALE_ACCESSORIES = [0, 1, 2, 3, 4, 5, 6];
const MALE_ACCESSORIES = [0, 1, 2, 3, 5, 6];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * Deterministic random look for a seed. Pass a gender to draw from that
 * gender's style pool; omit it for the shared pool used by the host.
 */
export function lookFromSeed(seed: number, gender?: Gender): Look {
  const rand = rng(seed);
  const pick = <T,>(items: readonly T[]) =>
    items[Math.floor(rand() * items.length)];

  const hairStyles =
    gender === "female"
      ? FEMALE_HAIR_STYLES
      : gender === "male"
        ? MALE_HAIR_STYLES
        : ALL_HAIR_STYLES;
  const accessories =
    gender === "female"
      ? FEMALE_ACCESSORIES
      : gender === "male"
        ? MALE_ACCESSORIES
        : ALL_ACCESSORIES;

  return {
    skin: pick(SKIN_COLORS),
    hair: pick(HAIR_COLORS),
    outfit: pick(OUTFIT_COLORS),
    accent: pick(ACCENT_COLORS),
    pants: pick(PANTS_COLORS),
    shoe: pick(SHOE_COLORS),
    eye: pick(EYE_COLORS),
    hairStyle: pick(hairStyles),
    accessory: pick(accessories),
    cape: rand() < 0.45,
  };
}
