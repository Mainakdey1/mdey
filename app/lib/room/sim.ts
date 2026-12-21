// Tiny crowd simulation: people wander a large open floor, drift toward
// each other, stop, and chat with whoever happens to be nearby. They can also
// be grabbed, thrown across the floor, and walk back to where they stood.

import type { Person } from "../people";
import { lookFromSeed, supportPointsForLook } from "./character";
import { pickLine } from "./lines";
import { CHARACTER_PIVOT_Y, type SupportPoint } from "./metrics";
import {
  quatFromYaw,
  quatSlerpToYaw,
  stepBody,
  supportHeight,
  uprightness,
  yawFromQuat,
} from "./physics";
import { WALK_RADIUS, isWalkable, segmentWalkable } from "./scene";

export interface Bubble {
  text: string;
  ttl: number;
  /** Seconds before the bubble appears (so replies land after the question). */
  delay: number;
}

export type AgentState =
  | "idle"
  | "walk"
  | "chat"
  | "held"
  | "thrown"
  | "returning";

/** Ballistics, ragdoll tumble, and walk-home state for a grabbed character. */
export interface Flight {
  /** Linear velocity of the centre of mass in world metres per second. */
  vx: number;
  vy: number;
  vz: number;
  /** Angular velocity in world space, radians / second. */
  wx: number;
  wy: number;
  wz: number;
  /** Orientation of the rig around its centre of mass (unit quaternion). */
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  /** Height of the centre of mass above the floor. */
  pivotY: number;
  /** True once the character has come to rest on the floor. */
  landed: boolean;
  /** Countdown before the walk back to the original spot starts. */
  settle: number;
  /** The spot the character was picked up from. */
  homeX: number;
  homeY: number;
  homeAngle: number;
}

export interface Agent {
  person: Person;
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  state: AgentState;
  timer: number;
  /** Heading in radians: rotation.y for the 3D model (faces +z at 0). */
  angle: number;
  animT: number;
  bubble: Bubble | null;
  bubbleCooldown: number;
  partner: Agent | null;
  /** Someone this agent is walking over to talk to. */
  chase: Agent | null;
  chaseAngle: number;
  /** Set while held, thrown or returning; null during normal wandering. */
  flight: Flight | null;
  /** Convex hull of this character's mesh in every animated pose. */
  support: readonly SupportPoint[];
}

/** How close two people must be before they strike up a conversation. */
const CHAT_RANGE = 1.4;
/** Personal space, in metres. */
const SEPARATION = 0.75;
const BUBBLE_TIME = 2.6;
/** Distance a chaser stops at, measured from the person they want to talk to. */
const APPROACH_DISTANCE = 1.05;

/** Characters can be thrown outside the walking ring, but not off the floor. */
const FLIGHT_LIMIT = 20;
/** How long a dazed chibi lies on the floor before getting up. */
const SETTLE_TIME = 0.45;
/** Characters trot back to their spot a bit faster than they stroll. */
const RETURN_SPEED_MULT = 1.65;
/** How quickly a thrown character rights themselves before walking home. */
const STAND_UP_RATE = 9;

/** True while a character is part of the normal crowd (wandering or chatting). */
function isCrowd(agent: Agent) {
  return agent.state === "idle" || agent.state === "walk" || agent.state === "chat";
}

/** True while a character can be hovered, clicked or grabbed. */
export function canGrab(agent: Agent) {
  return isCrowd(agent) || agent.state === "returning";
}

export function createAgents(
  people: Person[],
  rand: () => number = Math.random,
): Agent[] {
  const agents: Agent[] = [];

  for (const person of people) {
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const radius = Math.sqrt(rand()) * (WALK_RADIUS - 2.2);
      const theta = rand() * Math.PI * 2;
      const cx = Math.cos(theta) * radius;
      const cy = Math.sin(theta) * radius;
      if (agents.some((other) => Math.hypot(other.x - cx, other.y - cy) < 1.3)) {
        continue;
      }
      x = cx;
      y = cy;
      break;
    }

    agents.push({
      person,
      x,
      y,
      tx: x,
      ty: y,
      speed: 1.25 + rand() * 0.55,
      state: "idle",
      timer: 0.3 + rand() * 1.8,
      // Start facing the camera so the first impression is a row of faces.
      angle: 0,
      animT: 0,
      bubble: null,
      bubbleCooldown: rand() * 2.5,
      partner: null,
      chase: null,
      chaseAngle: 0,
      flight: null,
      support: supportPointsForLook(
        lookFromSeed(person.seed, person.rarity),
      ),
    });
  }

  return agents;
}

/**
 * Pick a character up. Any conversation they were in ends immediately. A
 * character still walking back from an earlier throw keeps their original
 * home spot, so they return there afterwards.
 */
export function grabAgent(agent: Agent) {
  if (agent.state === "held" || agent.state === "thrown") return;

  const previous = agent.flight;
  const homeX = previous ? previous.homeX : agent.x;
  const homeY = previous ? previous.homeY : agent.y;
  const homeAngle = previous ? previous.homeAngle : agent.angle;

  if (agent.partner) {
    const partner = agent.partner;
    partner.partner = null;
    partner.state = "idle";
    partner.timer = 0.5 + Math.random() * 0.7;
    partner.bubble = null;
    partner.bubbleCooldown = Math.max(partner.bubbleCooldown, 1.5);
  }

  agent.partner = null;
  agent.chase = null;
  agent.bubble = null;
  agent.state = "held";
  agent.timer = 0;
  const upright = quatFromYaw(agent.angle);
  agent.flight = {
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    qx: upright.x,
    qy: upright.y,
    qz: upright.z,
    qw: upright.w,
    pivotY: CHARACTER_PIVOT_Y,
    landed: false,
    settle: 0,
    homeX,
    homeY,
    homeAngle,
  };
}

/**
 * Let go of a held character with a horizontal velocity (metres / second).
 * Slow drops just plop down; fast flicks arc across the floor, tumbling and
 * bouncing before coming to rest.
 */
export function throwAgent(agent: Agent, vx: number, vz: number) {
  const flight = agent.flight;
  if (agent.state !== "held" || !flight) return;

  const speed = Math.hypot(vx, vz);
  // Keep the orientation the character was rendered with while held.
  const facing = agent.angle;

  flight.vx = vx;
  flight.vz = vz;
  flight.vy = Math.min(11, 2.2 + speed * 0.38);
  flight.landed = false;
  flight.settle = 0;

  // Tumble forward around the axis perpendicular to the throw, with a little
  // random wobble so no two throws look the same.
  let spin = Math.min(9.5, 1.1 + speed * 0.44);
  let axisX: number;
  let axisZ: number;
  if (speed > 0.25) {
    axisX = vz / speed;
    axisZ = -vx / speed;
  } else {
    const angle = Math.random() * Math.PI * 2;
    axisX = Math.cos(angle);
    axisZ = Math.sin(angle);
    spin *= 0.3;
  }
  flight.wx = axisX * spin + (Math.random() - 0.5) * 1.6;
  flight.wy = (Math.random() - 0.5) * Math.min(3.5, 0.5 + speed * 0.18);
  flight.wz = axisZ * spin + (Math.random() - 0.5) * 1.6;

  const upright = quatFromYaw(facing);
  flight.qx = upright.x;
  flight.qy = upright.y;
  flight.qz = upright.z;
  flight.qw = upright.w;

  agent.state = "thrown";
  agent.angle = speed > 0.6 ? Math.atan2(vx, vz) : facing;
}

interface WalkTarget {
  x: number;
  y: number;
  chase: Agent | null;
  chaseAngle: number;
}

function pickTarget(
  agent: Agent,
  agents: Agent[],
  rand: () => number,
): WalkTarget | null {
  // Half the time, drift toward someone else in the space so that
  // conversations happen without any pre-arranged pairing.
  if (rand() < 0.5) {
    const others = agents.filter(
      (other) =>
        other !== agent &&
        (other.state === "idle" || other.state === "walk") &&
        other.partner === null,
    );
    if (others.length > 0) {
      const other = others[Math.floor(rand() * others.length)];
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const angle = rand() * Math.PI * 2;
        const x = other.x + Math.cos(angle) * APPROACH_DISTANCE;
        const y = other.y + Math.sin(angle) * APPROACH_DISTANCE;
        if (!isWalkable(x, y)) continue;
        if (!segmentWalkable(agent.x, agent.y, x, y)) continue;
        if (Math.hypot(x - agent.x, y - agent.y) < 0.9) continue;
        return { x, y, chase: other, chaseAngle: angle };
      }
    }
  }

  for (let attempt = 0; attempt < 28; attempt += 1) {
    const radius = Math.sqrt(rand()) * (WALK_RADIUS - 0.6);
    const theta = rand() * Math.PI * 2;
    const x = Math.cos(theta) * radius;
    const y = Math.sin(theta) * radius;
    if (!isWalkable(x, y)) continue;
    if (!segmentWalkable(agent.x, agent.y, x, y)) continue;
    if (Math.hypot(x - agent.x, y - agent.y) < 1.4) continue;
    if (
      agents.some(
        (other) =>
          other !== agent && Math.hypot(other.x - x, other.y - y) < 0.8,
      )
    ) {
      continue;
    }
    return { x, y, chase: null, chaseAngle: 0 };
  }
  return null;
}

function findPartner(agent: Agent, agents: Agent[], rand: () => number) {
  const candidates: Agent[] = [];
  for (const other of agents) {
    if (other === agent) continue;
    if (other.state !== "idle" || other.partner) continue;
    if (other.bubbleCooldown > 0) continue;
    if (Math.hypot(other.x - agent.x, other.y - agent.y) > CHAT_RANGE) continue;
    candidates.push(other);
  }
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rand() * candidates.length)];
}

function startChat(a: Agent, b: Agent, rand: () => number) {
  const duration = 3 + rand() * 2.4;
  a.state = "chat";
  a.partner = b;
  a.timer = duration;
  a.chase = null;
  b.state = "chat";
  b.partner = a;
  b.timer = duration;
  b.chase = null;

  a.bubble = {
    text: pickLine(a.person.relation, rand),
    ttl: BUBBLE_TIME,
    delay: 0,
  };
  b.bubble = {
    text: pickLine(b.person.relation, rand),
    ttl: BUBBLE_TIME,
    delay: 1.15 + rand() * 0.5,
  };
}

function separate(agents: Agent[], pinned: Set<Agent> | null) {
  for (let i = 0; i < agents.length; i += 1) {
    for (let j = i + 1; j < agents.length; j += 1) {
      const a = agents[i];
      const b = agents[j];
      if (a.partner === b) continue;
      if (!isCrowd(a) || !isCrowd(b)) continue;

      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      if (dist >= SEPARATION) continue;
      if (dist < 0.0001) {
        dx = 1;
        dy = 0;
        dist = 1;
      }

      const ux = dx / dist;
      const uy = dy / dist;
      const gap = SEPARATION - dist;
      // Someone who has just walked back to their spot holds their ground for
      // this frame; the neighbour yields the whole gap instead of both moving.
      const pinA = pinned?.has(a) ?? false;
      const pinB = pinned?.has(b) ?? false;
      if (pinA && pinB) continue;

      const pushA = pinA ? 0 : pinB ? gap : gap / 2;
      const pushB = pinB ? 0 : pinA ? gap : gap / 2;
      const ax = a.x - ux * pushA;
      const ay = a.y - uy * pushA;
      const bx = b.x + ux * pushB;
      const by = b.y + uy * pushB;

      if (isWalkable(ax, ay)) {
        a.x = ax;
        a.y = ay;
      }
      if (isWalkable(bx, by)) {
        b.x = bx;
        b.y = by;
      }
    }
  }
}

export interface UpdateOptions {
  /** When false, people stop wandering / chatting (reduced motion). */
  wander?: boolean;
}

export function updateAgents(
  agents: Agent[],
  dt: number,
  rand: () => number = Math.random,
  options: UpdateOptions = {},
) {
  const { wander = true } = options;
  const arrivals = wander ? new Set<Agent>() : null;

  for (const agent of agents) {
    // --- Grabbed / thrown / returning: handled by physics, not the crowd AI.
    if (agent.state === "held") continue;

    if (agent.state === "thrown" && agent.flight) {
      const f = agent.flight;

      if (!f.landed) {
        const contact = stepBody(agent, f, dt, agent.support);

        // Invisible wall at the edge of the floor: bounce back inwards.
        const radius = Math.hypot(agent.x, agent.y);
        if (radius > FLIGHT_LIMIT) {
          const nx = agent.x / radius;
          const ny = agent.y / radius;
          agent.x = nx * FLIGHT_LIMIT;
          agent.y = ny * FLIGHT_LIMIT;
          const outward = f.vx * nx + f.vz * ny;
          if (outward > 0) {
            f.vx -= 1.35 * outward * nx;
            f.vz -= 1.35 * outward * ny;
          }
        }

        if (contact.resting) {
          f.landed = true;
          f.settle = SETTLE_TIME;
        }
      }

      if (f.landed) {
        f.settle -= dt;
        if (f.settle <= 0) {
          agent.state = "returning";
        }
      }
      continue;
    }

    if (agent.state === "returning" && agent.flight) {
      // Stand up and walk back to the spot they were picked up from.
      const f = agent.flight;
      const dx = f.homeX - agent.x;
      const dy = f.homeY - agent.y;
      const dist = Math.hypot(dx, dy);
      const atHome = dist < 0.06;
      const heading = atHome ? f.homeAngle : Math.atan2(dx, dy);

      // Ease from the landed pose to upright, facing the way home.
      quatSlerpToYaw(f, heading, 1 - Math.exp(-STAND_UP_RATE * dt));
      f.pivotY = supportHeight(f.qx, f.qy, f.qz, f.qw, agent.support);

      if (atHome) {
        if (uprightness(f, heading) > 0.9995) {
          agent.x = f.homeX;
          agent.y = f.homeY;
          // Stay facing the way they walked in; the crowd code turns them
          // smoothly toward their original heading.
          const yaw = yawFromQuat(f.qx, f.qy, f.qz, f.qw);
          const upright = quatFromYaw(yaw);
          f.qx = upright.x;
          f.qy = upright.y;
          f.qz = upright.z;
          f.qw = upright.w;
          agent.flight = null;
          agent.state = "idle";
          agent.angle = f.homeAngle;
          agent.timer = 0.4 + rand() * 0.9;
          agent.bubbleCooldown = 1 + rand() * 2;
          arrivals?.add(agent);
        }
      } else {
        // Scramble up first, then break into a brisk walk home.
        const pace = 0.3 + 0.7 * uprightness(f, heading);
        const step = Math.min(
          dist,
          agent.speed * RETURN_SPEED_MULT * pace * dt,
        );
        agent.x += (dx / dist) * step;
        agent.y += (dy / dist) * step;
        agent.animT += step * 3.2;
        agent.angle = heading;
      }
      continue;
    }

    if (!wander) continue;

    if (agent.bubble) {
      if (agent.bubble.delay > 0) {
        agent.bubble.delay -= dt;
      } else {
        agent.bubble.ttl -= dt;
        if (agent.bubble.ttl <= 0) agent.bubble = null;
      }
    }
    agent.bubbleCooldown = Math.max(0, agent.bubbleCooldown - dt);

    if (agent.state === "walk") {
      const chase = agent.chase;
      if (chase) {
        if (chase.state === "chat" || chase.partner || !isCrowd(chase)) {
          // They found someone else or got picked up; keep walking to the old
          // spot, then re-plan.
          agent.chase = null;
        } else {
          const gap = Math.hypot(chase.x - agent.x, chase.y - agent.y);

          // Two people walking toward each other: stop and talk.
          if (chase.chase === agent && gap <= CHAT_RANGE) {
            agent.state = "idle";
            agent.timer = 0;
            agent.chase = null;
            chase.state = "idle";
            chase.timer = 0;
            chase.chase = null;
            continue;
          }

          // Reached an idle friend: stop and strike up a conversation.
          if (chase.state === "idle" && gap <= CHAT_RANGE * 0.85) {
            agent.state = "idle";
            agent.timer = 0;
            agent.chase = null;
            continue;
          }

          // Keep following if the friend wanders off.
          const desiredX = chase.x + Math.cos(agent.chaseAngle) * APPROACH_DISTANCE;
          const desiredY = chase.y + Math.sin(agent.chaseAngle) * APPROACH_DISTANCE;
          if (
            isWalkable(desiredX, desiredY) &&
            segmentWalkable(agent.x, agent.y, desiredX, desiredY)
          ) {
            agent.tx = desiredX;
            agent.ty = desiredY;
          } else {
            agent.chaseAngle += Math.PI / 2;
          }
        }
      }

      const dx = agent.tx - agent.x;
      const dy = agent.ty - agent.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 0.06) {
        agent.x = agent.tx;
        agent.y = agent.ty;
        agent.state = "idle";
        agent.timer = 0.5 + rand() * 1.2;
        agent.chase = null;
      } else {
        const step = Math.min(dist, agent.speed * dt);
        agent.x += (dx / dist) * step;
        agent.y += (dy / dist) * step;
        agent.animT += step * 3.2;
        agent.angle = Math.atan2(dx, dy);
      }
      continue;
    }

    agent.timer -= dt;

    if (agent.state === "chat") {
      const partner = agent.partner;
      if (!partner || partner.partner !== agent) {
        agent.state = "idle";
        agent.partner = null;
        agent.timer = 0.4;
        continue;
      }

      agent.angle = Math.atan2(partner.x - agent.x, partner.y - agent.y);

      if (agent.timer <= 0) {
        agent.state = "idle";
        agent.partner = null;
        agent.timer = 0.5 + rand() * 2;
        agent.bubbleCooldown = 3 + rand() * 5;
      }
      continue;
    }

    if (agent.timer > 0) continue;

    const partner =
      agent.bubbleCooldown <= 0 ? findPartner(agent, agents, rand) : null;
    if (partner) {
      startChat(agent, partner, rand);
      continue;
    }

    const target = pickTarget(agent, agents, rand);
    if (target) {
      agent.tx = target.x;
      agent.ty = target.y;
      agent.chase = target.chase;
      agent.chaseAngle = target.chaseAngle;
      agent.state = "walk";
    } else {
      agent.timer = 1;
    }
  }

  if (wander) separate(agents, arrivals);
}
