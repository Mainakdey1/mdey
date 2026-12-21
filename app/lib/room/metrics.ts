// Shared character measurements. Kept free of Three.js so the simulation,
// physics, and renderer all agree on where a chibi's centre of mass sits.

/** Height of a character's centre of mass (pivot) above their feet. */
export const CHARACTER_PIVOT_Y = 1.05;

/** How high a grabbed character floats above the floor. */
export const CHARACTER_HOLD_HEIGHT = 1;

/**
 * A support point of a character's convex hull, in character-local space with
 * the origin at the feet. The floor contact solver uses these instead of
 * oversized spheres so the visible mesh can rest exactly on the ground.
 */
export interface SupportPoint {
  x: number;
  y: number;
  z: number;
}
