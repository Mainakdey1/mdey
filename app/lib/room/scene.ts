// The People space: one big round floor, no walls. A few set-dressing props
// sit just outside the walking ring: an espresso machine and vending machine
// on either side, plus a row of potted plants along the back edge.

/** Radius of the large reflective floor disc in the 3D scene. */
export const FLOOR_RADIUS = 120;
/** Radius of the inner space. */
export const SPACE_RADIUS = 21;
/** People wander and spawn inside this radius. */
export const WALK_RADIUS = 10;
/** A little extra walkable room so pairs can reach the coffee machine. */
const COFFEE_WALK_RADIUS = 12.2;

/** Shared position/rotation of the coffee machine prop in the 3D scene. */
export const COFFEE_MACHINE = { x: -11.2, y: -5.2, rotation: 0.42 } as const;

/** Vending machine on the right, angled toward the centre of the space. */
export const VENDING_MACHINE = { x: 11.5, y: -4.8, rotation: -0.5 } as const;

/** Row of potted plants along the far edge, behind the crowd. */
export const PLANT_ROW = { x: 0, y: -13.1, rotation: 0 } as const;
/** Local x offsets of each pot in the row. */
export const PLANT_ROW_POTS = [-3.9, -1.95, 0, 1.95, 3.9] as const;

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

export function isWalkable(x: number, y: number) {
  return x * x + y * y <= COFFEE_WALK_RADIUS * COFFEE_WALK_RADIUS;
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
