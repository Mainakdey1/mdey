// Where visitors start their run-in. They must never pop into existence on
// screen, so each arrival is placed on the floor just past the camera frame
// and sprints in across the border toward their spot in the crowd.

import * as THREE from "three";
import {
  CHRISTMAS_TREE,
  COFFEE_MACHINE,
  FLOOR_RADIUS,
  JUKEBOX_TABLE,
  PLANT_ROW,
  PLANT_ROW_POTS,
  VENDING_MACHINE,
} from "./scene";

export interface ArrivalView {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  aspect: number;
}

export interface FloorPoint {
  x: number;
  y: number;
}

export interface ArrivalSpawn extends FloorPoint {
  /** Waypoints to steer around the floor props on the way in. */
  via?: FloorPoint[];
}

/** How far past the frame edge (metres) arrivals begin, so the camera's
 *  zoom-out settles just before the first chibi runs into view. */
const OFFSCREEN_LEAD = 15;
/** Angles (degrees off the screen's side axis) the run-in fans across. */
const MIN_DEV = 20;
const MAX_DEV = 46;
/** NDC margin so a point is genuinely past the frame border. */
const EDGE_MARGIN = 0.04;
/** Height of the test point above the floor (roughly chibi torso height). */
const PROBE_HEIGHT = 1;
/** Stay clear of the espresso machine and the pair waiting at it. */
const COFFEE_CLEARANCE = 2.6;
/** Planter pots have a slightly smaller footprint than the machines. */
const PLANT_CLEARANCE = 1.55;
/** Vending machine body plus a little walking clearance. */
const VENDING_CLEARANCE = 2.35;
/** Christmas tree skirt plus clearance. */
const CHRISTMAS_TREE_CLEARANCE = 2.25;
/** Jukebox table plus clearance. */
const JUKEBOX_TABLE_CLEARANCE = 2.2;

interface CircleObstacle extends FloorPoint {
  radius: number;
}

/**
 * Floor props an arrival should route around. The plant row is split into
 * one circle per pot; the machines use one circle each.
 */
const ARRIVAL_OBSTACLES: readonly CircleObstacle[] = [
  { x: COFFEE_MACHINE.x, y: COFFEE_MACHINE.y, radius: COFFEE_CLEARANCE },
  { x: VENDING_MACHINE.x, y: VENDING_MACHINE.y, radius: VENDING_CLEARANCE },
  { x: CHRISTMAS_TREE.x, y: CHRISTMAS_TREE.y, radius: CHRISTMAS_TREE_CLEARANCE },
  { x: JUKEBOX_TABLE.x, y: JUKEBOX_TABLE.y, radius: JUKEBOX_TABLE_CLEARANCE },
  ...PLANT_ROW_POTS.map((offset) => ({
    x: PLANT_ROW.x + offset,
    y: PLANT_ROW.y,
    radius: PLANT_CLEARANCE,
  })),
];

/** Furthest arrivals may start from the centre and still be on the floor. */
const MAX_SPAWN_RADIUS = FLOOR_RADIUS - 4;

const PROBE = new THREE.PerspectiveCamera();
const POINT = new THREE.Vector3();
const VIEW_POINT = new THREE.Vector3();

function segmentDistance(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  px: number,
  py: number,
) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq > 0
      ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq))
      : 0;
  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}

function wrapAngle(angle: number) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Shortest arc-to-arc detour around one circular obstacle when the straight
 * sprint from `from` to `to` would cut through it. Returns the tangent and
 * arc waypoints (excluding `from` and `to`), or an empty list if it's clear.
 */
function circleDetour(
  from: FloorPoint,
  to: FloorPoint,
  obstacle: CircleObstacle,
): FloorPoint[] {
  const cx = obstacle.x;
  const cy = obstacle.y;
  const radius = obstacle.radius;
  if (segmentDistance(from.x, from.y, to.x, to.y, cx, cy) >= radius) return [];

  const ax = from.x - cx;
  const ay = from.y - cy;
  const bx = to.x - cx;
  const by = to.y - cy;
  const da = Math.hypot(ax, ay);
  const db = Math.hypot(bx, by);
  if (da <= radius || db <= radius) return [];

  const phiA = Math.atan2(ay, ax);
  const phiB = Math.atan2(by, bx);
  const alphaA = Math.acos(radius / da);
  const alphaB = Math.acos(radius / db);

  let best: { start: number; delta: number } | null = null;
  for (const sA of [-1, 1]) {
    for (const sB of [-1, 1]) {
      const start = phiA + sA * alphaA;
      const delta = wrapAngle(phiB + sB * alphaB - start);
      if (!best || Math.abs(delta) < Math.abs(best.delta)) {
        best = { start, delta };
      }
    }
  }
  if (!best) return [];

  const steps = Math.max(1, Math.ceil(Math.abs(best.delta) / (Math.PI / 10)));
  const points: FloorPoint[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = best.start + (best.delta * i) / steps;
    points.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    });
  }
  return points;
}

/**
 * Chain single-obstacle detours until the path from `from` to `to` is clear.
 * Each detour ends on the near side of another obstacle with a tangent run to
 * the goal, so a handful of hops covers the espresso machine, the vending
 * machine and the plant row.
 */
function routeDetour(from: FloorPoint, to: FloorPoint): FloorPoint[] {
  const via: FloorPoint[] = [];
  let cursor = from;
  const passed = new Set<number>();
  for (let hop = 0; hop < 6; hop += 1) {
    let choice: { index: number; points: FloorPoint[]; distance: number } | null =
      null;
    for (let index = 0; index < ARRIVAL_OBSTACLES.length; index += 1) {
      if (passed.has(index)) continue;
      const obstacle = ARRIVAL_OBSTACLES[index];
      const points = circleDetour(cursor, to, obstacle);
      if (points.length === 0) continue;
      const distance = Math.hypot(cursor.x - obstacle.x, cursor.y - obstacle.y);
      if (!choice || distance < choice.distance) {
        choice = { index, points, distance };
      }
    }
    if (!choice) break;
    passed.add(choice.index);
    via.push(...choice.points);
    cursor = choice.points[choice.points.length - 1] ?? cursor;
  }
  return via;
}

/**
 * Pick a floor spot for visitor `index` of `total` that sits beyond the screen
 * border in `view`, so their sprint toward `target` enters the frame naturally.
 */
export function offscreenArrivalPoint(
  view: ArrivalView,
  index: number,
  total: number,
  rand: () => number,
  target: FloorPoint,
): ArrivalSpawn {
  PROBE.fov = view.fov;
  PROBE.aspect = view.aspect;
  PROBE.near = 0.1;
  PROBE.far = 400;
  PROBE.position.copy(view.position);
  PROBE.lookAt(view.target);
  PROBE.updateProjectionMatrix();
  PROBE.updateMatrixWorld(true);

  // Ground-plane basis of the view, in simulation coords (x, y = world z).
  const fx = view.target.x - view.position.x;
  const fz = view.target.z - view.position.z;
  const flen = Math.hypot(fx, fz) || 1;
  const forward = { x: fx / flen, y: fz / flen };
  const right = { x: -forward.y, y: forward.x };

  const slots = Math.max(1, total);
  const left = index % 2 === 0;
  const rank = Math.floor(index / 2);
  const perSide = Math.max(1, Math.ceil(slots / 2));
  const step = perSide > 1 ? (MAX_DEV - MIN_DEV) / (perSide - 1) : 0;
  const frac = perSide > 1 ? rank / (perSide - 1) : 0.5;
  const baseDev = MIN_DEV + frac * (MAX_DEV - MIN_DEV);
  const jitter = (rand() - 0.5) * Math.min(2.4, step || 2.4);
  const dev = baseDev + jitter;

  const isOffscreen = (dirX: number, dirY: number, r: number) => {
    POINT.set(dirX * r, PROBE_HEIGHT, dirY * r);
    VIEW_POINT.copy(POINT).applyMatrix4(PROBE.matrixWorldInverse);
    if (VIEW_POINT.z >= -PROBE.near) return true;
    POINT.project(PROBE);
    return (
      Math.abs(POINT.x) > 1 + EDGE_MARGIN ||
      Math.abs(POINT.y) > 1 + EDGE_MARGIN ||
      POINT.z > 1
    );
  };

  const spawnOnSide = (sideLeft: boolean, degrees: number): FloorPoint | null => {
    const sign = sideLeft ? -1 : 1;
    let d = Math.max(0, Math.min(80, degrees));
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const rad = (d * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      const dirX = sign * right.x * c + forward.x * s;
      const dirY = sign * right.y * c + forward.y * s;

      let border: number | null = null;
      for (let r = 2; r <= MAX_SPAWN_RADIUS - OFFSCREEN_LEAD; r += 0.25) {
        if (isOffscreen(dirX, dirY, r)) {
          border = r;
          break;
        }
      }
      if (border !== null) {
        const r = Math.min(
          MAX_SPAWN_RADIUS,
          border + OFFSCREEN_LEAD + rand() * 2,
        );
        return { x: dirX * r, y: dirY * r };
      }
      // This angle's border lies past the floor edge; slide toward the side.
      if (d <= 0) break;
      d = Math.max(0, d - 2);
    }
    return null;
  };

  let spawn = spawnOnSide(left, dev);
  if (!spawn) spawn = spawnOnSide(!left, dev + (step || 8) * 0.5);
  // Extreme viewports: any off-screen point on the chosen side will do.
  if (!spawn) spawn = spawnOnSide(left, 0);
  if (!spawn) {
    // Last resort: come in from behind the camera.
    spawn = { x: -forward.x * 50, y: -forward.y * 50 };
  }

  const via = routeDetour(spawn, target);
  return via.length > 0 ? { ...spawn, via } : spawn;
}
