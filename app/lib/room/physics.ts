// Lightweight rigid-body flight for thrown characters: a quaternion tumble
// around the chibi's centre of mass, with impulse-based floor contacts so the
// body bounces, skids, and rolls to rest without ever sinking through the floor.

import { CHARACTER_PIVOT_Y, type SupportPoint } from "./metrics";

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** Mutable state needed to integrate a tumbling character. */
export interface FlightBody {
  vx: number;
  vy: number;
  vz: number;
  /** Angular velocity in world space, radians / second. */
  wx: number;
  wy: number;
  wz: number;
  /** Orientation of the character rig (unit quaternion, upright = identity). */
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  /** Height of the centre of mass above the floor. */
  pivotY: number;
}

export interface GroundContact {
  touching: boolean;
  /** True once the body has lost enough energy to be considered at rest. */
  resting: boolean;
}

/** Gravity is a little lighter than earth so long throws have a readable arc. */
const GRAVITY = 24;
const AIR_DRAG = 0.08;
const ANGULAR_DRAG = 0.25;
const RESTITUTION = 0.42;
const FRICTION = 0.55;
/** Impacts slower than this stick instead of bouncing. */
const BOUNCE_MIN_SPEED = 2;
const REST_SPEED = 0.32;
const REST_SPIN = 0.9;
/** Scalar moment of inertia for a unit-mass chibi (roughly a 2 m rod). */
const INERTIA = 0.34;
const GROUND_SPIN_DRAG = 7;
const GROUND_SLIDE_DRAG = 2.5;
/**
 * Hair-thin safety margin on the support hull. The hull is sampled across the
 * limb animation range, so an in-between arm/leg pose can bulge a couple of
 * millimetres past a hull chord; this keeps every visible vertex above zero.
 */
const SUPPORT_MARGIN = 0.006;

export function quatFromYaw(yaw: number): Quat {
  const half = yaw / 2;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

/** Yaw of an upright (pure-Y) quaternion. */
export function yawFromQuat(qx: number, qy: number, qz: number, qw: number) {
  if (Math.abs(qx) + Math.abs(qz) < 1e-6) {
    return 2 * Math.atan2(qy, qw);
  }
  // General case: rotate the local +Z facing vector and read its heading.
  const x = 2 * (qx * qz + qw * qy);
  const z = 1 - 2 * (qx * qx + qy * qy);
  return Math.atan2(x, z);
}

/** Rotate a vector by a unit quaternion. */
function rotate(
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + (qy * tz - qz * ty),
    y + qw * ty + (qz * tx - qx * tz),
    z + qw * tz + (qx * ty - qy * tx),
  ];
}

/** Advance the orientation by the world-space angular velocity. */
function integrateOrientation(body: FlightBody, dt: number) {
  const h = 0.5 * dt;
  const { wx, wy, wz, qx, qy, qz, qw } = body;
  let nx = qx + h * (qw * wx + wy * qz - wz * qy);
  let ny = qy + h * (qw * wy + wz * qx - wx * qz);
  let nz = qz + h * (qw * wz + wx * qy - wy * qx);
  let nw = qw + h * (-wx * qx - wy * qy - wz * qz);
  const len = Math.hypot(nx, ny, nz, nw) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  nw /= len;
  body.qx = nx;
  body.qy = ny;
  body.qz = nz;
  body.qw = nw;
}

export interface Support {
  /** Minimum pivot height that keeps the whole body on or above the floor. */
  height: number;
  /** Index of the hull point touching the floor. */
  index: number;
  /** Contact point relative to the pivot, with y at or below the floor. */
  cx: number;
  cy: number;
  cz: number;
}

/**
 * Find the lowest point of the character's convex hull for an orientation.
 * The hull is in feet-origin space, so each point is shifted to pivot-origin
 * space before rotating.
 */
export function supportAt(
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  points: readonly SupportPoint[],
): Support {
  let height = -Infinity;
  let index = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    const [rx, ry, rz] = rotate(
      qx,
      qy,
      qz,
      qw,
      point.x,
      point.y - CHARACTER_PIVOT_Y,
      point.z,
    );
    const candidate = -ry;
    if (candidate > height) {
      height = candidate;
      index = i;
      cx = rx;
      cy = ry;
      cz = rz;
    }
  }
  return { height: height + SUPPORT_MARGIN, index, cx, cy, cz };
}

export function supportHeight(
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  points: readonly SupportPoint[],
) {
  return supportAt(qx, qy, qz, qw, points).height;
}

function resolveGround(
  body: FlightBody,
  sup: Support,
  dt: number,
): GroundContact {
  // Contact point (on the floor) relative to the pivot.
  const rx = sup.cx;
  const ry = sup.cy;
  const rz = sup.cz;

  // Velocity of the material point at the contact.
  let ux = body.vx + body.wy * rz - body.wz * ry;
  const uy = body.vy + body.wz * rx - body.wx * rz;
  let uz = body.vz + body.wx * ry - body.wy * rx;

  let bounced = false;

  if (uy < 0) {
    const impact = -uy;
    bounced = impact > BOUNCE_MIN_SPEED;
    const restitution = bounced ? RESTITUTION : 0;

    // Normal impulse: r x n with n = (0, 1, 0).
    const rnx = -rz;
    const rnz = rx;
    const denom = 1 + (rnx * rnx + rnz * rnz) / INERTIA;
    const jn = (-(1 + restitution) * uy) / denom;
    body.vy += jn;
    body.wx += (jn * rnx) / INERTIA;
    body.wz += (jn * rnz) / INERTIA;

    // Coulomb friction against the tangential contact velocity.
    ux = body.vx + body.wy * rz - body.wz * ry;
    uz = body.vz + body.wx * ry - body.wy * rx;
    const ut = Math.hypot(ux, uz);
    if (ut > 1e-4) {
      const tx = -ux / ut;
      const tz = -uz / ut;
      // r x t with t = (tx, 0, tz).
      const rtx = ry * tz;
      const rty = rz * tx - rx * tz;
      const rtz = -ry * tx;
      const denomT =
        1 + (rtx * rtx + rty * rty + rtz * rtz) / INERTIA;
      const jt = Math.min(ut / denomT, FRICTION * jn);
      body.vx += jt * tx;
      body.vz += jt * tz;
      body.wx += (jt * rtx) / INERTIA;
      body.wy += (jt * rty) / INERTIA;
      body.wz += (jt * rtz) / INERTIA;
    }
  }

  if (!bounced) {
    // Resting or skidding: bleed off residual spin and slide.
    const spinDamp = Math.exp(-GROUND_SPIN_DRAG * dt);
    body.wx *= spinDamp;
    body.wy *= spinDamp;
    body.wz *= spinDamp;
    const slideDamp = Math.exp(-GROUND_SLIDE_DRAG * dt);
    body.vx *= slideDamp;
    body.vz *= slideDamp;
    if (body.vy < 0) body.vy = 0;
  }

  const speed = Math.hypot(body.vx, body.vy, body.vz);
  const spin = Math.hypot(body.wx, body.wy, body.wz);
  if (!bounced && speed < REST_SPEED && spin < REST_SPIN) {
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.wx = 0;
    body.wy = 0;
    body.wz = 0;
    return { touching: true, resting: true };
  }
  return { touching: true, resting: false };
}

/**
 * Integrate one step of flight. `pos` is the ground-plane position of the
 * centre of mass (x / y map to world X / Z). The pivot is never allowed below
 * the floor support height for its orientation.
 */
export function stepBody(
  pos: { x: number; y: number },
  body: FlightBody,
  dt: number,
  points: readonly SupportPoint[],
): GroundContact {
  body.vy -= GRAVITY * dt;
  const airDamp = Math.exp(-AIR_DRAG * dt);
  body.vx *= airDamp;
  body.vz *= airDamp;
  const angularDamp = Math.exp(-ANGULAR_DRAG * dt);
  body.wx *= angularDamp;
  body.wy *= angularDamp;
  body.wz *= angularDamp;

  integrateOrientation(body, dt);

  pos.x += body.vx * dt;
  pos.y += body.vz * dt;
  body.pivotY += body.vy * dt;

  const sup = supportAt(body.qx, body.qy, body.qz, body.qw, points);
  if (body.pivotY > sup.height) {
    return { touching: false, resting: false };
  }

  body.pivotY = sup.height;
  return resolveGround(body, sup, dt);
}

/** How closely the orientation matches an upright pose facing `yaw` (0..1). */
export function uprightness(q: FlightBody, yaw: number) {
  const dot = Math.abs(
    q.qy * Math.sin(yaw / 2) + q.qw * Math.cos(yaw / 2),
  );
  return Math.max(0, Math.min(1, dot));
}

/** Ease an orientation toward an upright pose facing `yaw`. */
export function quatSlerpToYaw(q: FlightBody, yaw: number, t: number) {
  const tx = 0;
  const ty = Math.sin(yaw / 2);
  const tz = 0;
  const tw = Math.cos(yaw / 2);

  let dot = q.qx * tx + q.qy * ty + q.qz * tz + q.qw * tw;
  let sign = 1;
  if (dot < 0) {
    dot = -dot;
    sign = -1;
  }

  if (dot > 0.9995) {
    q.qx += (sign * tx - q.qx) * t;
    q.qy += (sign * ty - q.qy) * t;
    q.qz += (sign * tz - q.qz) * t;
    q.qw += (sign * tw - q.qw) * t;
    const len = Math.hypot(q.qx, q.qy, q.qz, q.qw) || 1;
    q.qx /= len;
    q.qy /= len;
    q.qz /= len;
    q.qw /= len;
    return;
  }

  const theta = Math.acos(Math.max(-1, Math.min(1, dot)));
  const sinTheta = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / sinTheta;
  const wb = (Math.sin(t * theta) / sinTheta) * sign;
  q.qx = q.qx * wa + tx * wb;
  q.qy = q.qy * wa + ty * wb;
  q.qz = q.qz * wa + tz * wb;
  q.qw = q.qw * wa + tw * wb;
}
