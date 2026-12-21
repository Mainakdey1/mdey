// The People space: one big round floor, no walls, no furniture.

/** Radius of the visible floor. */
export const SPACE_RADIUS = 21;
/** People wander inside this radius. */
export const WALK_RADIUS = 10;

export function isWalkable(x: number, y: number) {
  return x * x + y * y <= WALK_RADIUS * WALK_RADIUS;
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
