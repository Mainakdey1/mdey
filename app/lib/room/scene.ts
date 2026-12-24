// The People space: one big round floor, no walls. A few set-dressing props
// sit just outside the walking ring: an espresso machine and vending machine
// on either side, plus a row of potted plants along the back edge.

/** Radius of the large reflective floor disc in the 3D scene. */
export const FLOOR_RADIUS = 120;
/** Radius of the inner space. */
export const SPACE_RADIUS = 21;
/** People wander and spawn inside this radius (large room so the crowd can
 *  spread out and roam under the icon orbit). */
export const WALK_RADIUS = 18;
/** Absolute walkable edge, a little beyond the wander ring. */
const WALK_LIMIT = 19.4;

/** Shared position/rotation of the coffee machine prop in the 3D scene. */
export const COFFEE_MACHINE = { x: -11.2, y: -5.2, rotation: 0.42 } as const;

/** Vending machine on the right, angled toward the centre of the space. */
export const VENDING_MACHINE = { x: 11.5, y: -4.8, rotation: -0.5 } as const;

/** Row of potted plants along the far edge, behind the crowd. */
export const PLANT_ROW = { x: 0, y: -13.1, rotation: 0 } as const;
/** Local x offsets of each pot in the row. */
export const PLANT_ROW_POTS = [-3.9, -1.95, 0, 1.95, 3.9] as const;

/** Christmas tree tucked behind the crowd on the left side of the floor. */
export const CHRISTMAS_TREE = { x: -7.4, y: -11.2, rotation: 0.35 } as const;

/** Diner table holding the retro boombox, mirroring the tree on the right. */
export const JUKEBOX_TABLE = { x: 7.4, y: -11.2, rotation: -0.35 } as const;

/** Fixed 4 x 4m RGB disco floor in the foreground, with its mirror ball. */
export const DISCO_FLOOR = { x: 0, y: 4 } as const;

/**
 * World-space anchors of the oval People icon orbit. Each sits just outside
 * the chibi walking radius (10m) around the room, with its own glowing pad on
 * the floor. The HTML icons are projected from these positions every frame so
 * they move with the camera and feel part of the 3D space.
 */
export const ICON_ANCHORS = {
  home: { x: -19.5, y: 5.75, z: -7.5 },
  thoughts: { x: 0, y: 9.75, z: -10.5 },
  working: { x: 19.5, y: 5.75, z: -7.5 },
  chat: { x: -11.25, y: 4.5, z: 18 },
  music: { x: 11.25, y: 4.5, z: 18 },
  chibi: { x: 0, y: 4.5, z: 22 },
} as const;

export type IconAnchorKey = keyof typeof ICON_ANCHORS;

// The machine's front faces (+sin, +cos) after its rotation; two chibis can
// stand side-by-side a little in front of the drip tray.
const COFFEE_FRONT = {
  x: Math.sin(COFFEE_MACHINE.rotation),
  y: Math.cos(COFFEE_MACHINE.rotation),
};
const COFFEE_RIGHT = {
  x: Math.cos(COFFEE_MACHINE.rotation),
  y: -Math.sin(COFFEE_MACHINE.rotation),
};
const COFFEE_STAND_CENTER = {
  x: COFFEE_MACHINE.x + COFFEE_FRONT.x * 1.6,
  y: COFFEE_MACHINE.y + COFFEE_FRONT.y * 1.6,
};

/** The two side-by-side spots where a pair waits for their coffees. */
export const COFFEE_SPOTS = [
  {
    x: COFFEE_STAND_CENTER.x - COFFEE_RIGHT.x * 0.68,
    y: COFFEE_STAND_CENTER.y - COFFEE_RIGHT.y * 0.68,
  },
  {
    x: COFFEE_STAND_CENTER.x + COFFEE_RIGHT.x * 0.68,
    y: COFFEE_STAND_CENTER.y + COFFEE_RIGHT.y * 0.68,
  },
] as const;

export interface PlantSpot {
  index: number;
  /** World position of the plant's pot along the back row. */
  x: number;
  y: number;
  /** Walkable spot in front of the plant where a chibi stands to water it. */
  standX: number;
  standY: number;
}

/** How far from the pot toward the centre the watering spot sits. */
const PLANT_STAND_DISTANCE = 1.6;

/**
 * World positions of the five potted plants and their watering spots,
 * converted from the plant row's local offsets and rotation.
 */
export const PLANTS: readonly PlantSpot[] = PLANT_ROW_POTS.map(
  (offset, index) => {
    const x = PLANT_ROW.x + Math.cos(PLANT_ROW.rotation) * offset;
    const y = PLANT_ROW.y - Math.sin(PLANT_ROW.rotation) * offset;
    const distance = Math.hypot(x, y) || 1;
    return {
      index,
      x,
      y,
      standX: x - (x / distance) * PLANT_STAND_DISTANCE,
      standY: y - (y / distance) * PLANT_STAND_DISTANCE,
    };
  },
);

/** Solid floor props that chibis must walk around. */
const WALK_OBSTACLES: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: COFFEE_MACHINE.x, y: COFFEE_MACHINE.y, r: 1.25 },
  { x: VENDING_MACHINE.x, y: VENDING_MACHINE.y, r: 1.15 },
  { x: CHRISTMAS_TREE.x, y: CHRISTMAS_TREE.y, r: 0.95 },
  { x: JUKEBOX_TABLE.x, y: JUKEBOX_TABLE.y, r: 1.15 },
  ...PLANTS.map((plant) => ({ x: plant.x, y: plant.y, r: 0.62 })),
];

export function isWalkable(x: number, y: number) {
  if (x * x + y * y > WALK_LIMIT * WALK_LIMIT) return false;
  for (const obstacle of WALK_OBSTACLES) {
    const dx = x - obstacle.x;
    const dy = y - obstacle.y;
    if (dx * dx + dy * dy < obstacle.r * obstacle.r) return false;
  }
  return true;
}

/** True when a straight walk from A to B stays inside the walkable disc. */
export function segmentWalkable(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.4));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    if (!isWalkable(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
  }
  return true;
}
