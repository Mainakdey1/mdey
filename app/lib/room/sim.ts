// Tiny crowd simulation: people wander a large open floor, drift toward
// each other, stop, and chat with whoever happens to be nearby. They can also
// be grabbed, thrown across the floor, and walk back to where they stood.

import { lookForPerson, type Person } from "../people";
import { supportPointsForLook } from "./character";
import {
  CAN_PICKUP_LINE,
  pickCanLine,
  pickCoffeeLine,
  pickLine,
} from "./lines";
import { CHARACTER_PIVOT_Y, type SupportPoint } from "./metrics";
import {
  quatFromYaw,
  quatSlerpToYaw,
  stepBody,
  supportHeight,
  uprightness,
  yawFromQuat,
} from "./physics";
import {
  COFFEE_MACHINE,
  COFFEE_SPOTS,
  PLANTS,
  WALK_RADIUS,
  isWalkable,
  segmentWalkable,
} from "./scene";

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
  | "coffee"
  | "watering"
  | "collecting"
  | "held"
  | "thrown"
  | "returning"
  | "arriving";

export type CoffeePhase = "to" | "waiting" | "back";

/** Shared details of a two-chibi coffee run to the espresso machine. */
export interface CoffeeTrip {
  mate: Agent;
  /** Which of the two side-by-side spots at the machine this chibi takes. */
  slot: 0 | 1;
  phase: CoffeePhase;
  /** Shared walking pace for the pair on both legs of the trip. */
  pace: number;
  /** Where this chibi was before the trip and heads back to afterwards. */
  returnX: number;
  returnY: number;
}

export type WateringPhase = "to" | "watering" | "back";

/** A chibi's trip to water one of the potted plants along the back row. */
export interface WateringTrip {
  plantIndex: number;
  plantX: number;
  plantY: number;
  standX: number;
  standY: number;
  phase: WateringPhase;
  /** Walking pace on both legs of the trip. */
  pace: number;
  /** Seconds spent pouring once they reach the plant. */
  pourTime: number;
  /** Countdown while pouring. */
  timer: number;
  /** Where they were before being sent to water and head back to. */
  returnX: number;
  returnY: number;
}

export type CanTripPhase = "to" | "drinking" | "back";

/** A chibi's trip to pick up a can dropped by the vending machine. */
export interface CanTrip {
  canId: number;
  canX: number;
  canY: number;
  phase: CanTripPhase;
  pace: number;
  /** Countdown while sipping the collected can. */
  timer: number;
  returnX: number;
  returnY: number;
}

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
  /** Active coffee-run pairing; null outside a trip. */
  coffee: CoffeeTrip | null;
  /** Seconds before this visitor will head out for coffee again. */
  coffeeCooldown: number;
  /** True while carrying the takeaway cup. */
  hasCoffee: boolean;
  /** Seconds left before the cup disappears once they're back. */
  cupTimer: number;
  /** Active plant-watering trip; also indicates the watering can is carried. */
  watering: WateringTrip | null;
  /** Active trip to collect a vending-machine can from the floor. */
  canTrip: CanTrip | null;
  /** Set while held, thrown or returning; null during normal wandering. */
  flight: Flight | null;
  /** Remaining waypoints while sprinting in (e.g. around the coffee machine). */
  via: { x: number; y: number }[];
  /** True on frames where a walker actually advanced (drives the walk cycle). */
  moving: boolean;
  /** Seconds this walker has been unable to make progress. */
  blocked: number;
  /** True while dropping into the space; can't be grabbed or chatted with. */
  entering: boolean;
  /** Convex hull of this character's mesh in every animated pose. */
  support: readonly SupportPoint[];
}

/** How close two people must be before they strike up a conversation. */
const CHAT_RANGE = 1.75;
/** Personal space, in metres. */
const SEPARATION = 1.15;
const BUBBLE_TIME = 2.6;
/** Distance a chaser stops at, measured from the person they want to talk to. */
const APPROACH_DISTANCE = 1.3;
/** Minimum gap between characters when they first spawn. */
const SPAWN_SPACING = 2;
const NEAR_SPAWN_SPACING = 1.5;
/** Normal wandering speed range (m/s); only the initial horizon run-in sprints. */
const WALK_SPEED_MIN = 1.25;
const WALK_SPEED_SPAN = 0.55;

function pickWalkSpeed(rand: () => number) {
  return WALK_SPEED_MIN + rand() * WALK_SPEED_SPAN;
}
/** A walker blocked by someone else for this long gives up and re-plans. */
const BLOCKED_GIVE_UP = 0.35;
/** Steering angles (radians) tried when a walker's straight step is blocked. */
const STEER_OFFSETS = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35];
/** Chance a wandering chibi heads over to chat with the host when free. */
const HOST_PULL = 0.34;

/** Chance a pair of visitors turns a finished chat into a coffee run. */
const COFFEE_CHANCE = 0.42;
/** Seconds a pair waits at the machine for their order. */
const COFFEE_WAIT_MIN = 2.8;
const COFFEE_WAIT_SPAN = 1.4;
/** Shared walking pace for the trip to the machine and back. */
const COFFEE_PACE_MIN = 1.45;
const COFFEE_PACE_SPAN = 0.3;
/** If either half of the pair is blocked this long, they give up/settle. */
const COFFEE_STUCK_TIME = 1.4;
/** Cooldowns so the same pair doesn't live at the coffee machine. */
const COFFEE_INITIAL_COOLDOWN_MIN = 8;
const COFFEE_INITIAL_COOLDOWN_SPAN = 10;
const COFFEE_COOLDOWN_MIN = 26;
const COFFEE_COOLDOWN_SPAN = 24;
/** How long the takeaway cup stays in hand once they're back in the area. */
const CUP_LINGER_MIN = 6;
const CUP_LINGER_SPAN = 5;

/** Pace and pour timing for a trip to water one of the potted plants. */
const WATERING_PACE_MIN = 1.55;
const WATERING_PACE_SPAN = 0.28;
const WATERING_POUR_MIN = 2.1;
const WATERING_POUR_SPAN = 0.7;
/** If a watering chibi is blocked this long, they give up and head back. */
const WATERING_STUCK_TIME = 1.6;

/** Walking pace for the chibi who goes to pick up a vended can. */
const CAN_COLLECT_PACE_MIN = 1.75;
const CAN_COLLECT_PACE_SPAN = 0.3;
const CAN_COLLECT_STUCK_TIME = 1.8;
/** Seconds spent sipping the collected can before heading back. */
const CAN_DRINK_MIN = 1.9;
const CAN_DRINK_SPAN = 0.7;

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
  return (
    !agent.entering &&
    (isCrowd(agent) || agent.state === "returning" || agent.state === "coffee")
  );
}

/** Fallback run-in distance when no camera-aware spawn point is supplied. */
const HORIZON_NEAR = 34;
const HORIZON_FAR = 38;

/** Where to measure an agent from when reserving spawn spots. Visitors still
 * running in from the horizon already "own" their destination, not their
 * current far-away position, so later arrivals don't stack onto the same spot. */
function occupiedSpot(agent: Agent) {
  return agent.state === "arriving"
    ? { x: agent.tx, y: agent.ty }
    : { x: agent.x, y: agent.y };
}

function nearestAgentDistance(agents: Agent[], x: number, y: number) {
  let nearest = Infinity;
  for (const other of agents) {
    const spot = occupiedSpot(other);
    const distance = Math.hypot(spot.x - x, spot.y - y);
    if (distance < nearest) nearest = distance;
  }
  return nearest;
}

function pickSpawnPoint(
  agents: Agent[],
  rand: () => number,
  near?: { x: number; y: number },
) {
  // Newcomers try to appear close to a preferred spot (e.g. the front of the
  // crowd) without landing on top of someone else.
  if (near) {
    let best: { x: number; y: number } | null = null;
    let bestScore = -1;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const radius = attempt < 24 ? 1.1 : 3;
      const theta = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      const x = near.x + Math.cos(theta) * r;
      const y = near.y + Math.sin(theta) * r;
      if (!isWalkable(x, y)) continue;
      const score = nearestAgentDistance(agents, x, y);
      if (score > bestScore) {
        best = { x, y };
        bestScore = score;
      }
      if (score >= NEAR_SPAWN_SPACING) return { x, y };
    }
    if (best && bestScore >= 1) return best;
  }

  // Spread the cast across the whole floor, keeping a clear gap between
  // everyone. If the space is nearly full, fall back to the roomiest spot.
  let best: { x: number; y: number } | null = null;
  let bestScore = -1;
  for (let attempt = 0; attempt < 140; attempt += 1) {
    const radius = Math.sqrt(rand()) * (WALK_RADIUS - 1.2);
    const theta = rand() * Math.PI * 2;
    const x = Math.cos(theta) * radius;
    const y = Math.sin(theta) * radius;
    if (!isWalkable(x, y)) continue;
    const score = nearestAgentDistance(agents, x, y);
    if (score > bestScore) {
      best = { x, y };
      bestScore = score;
    }
    if (score >= SPAWN_SPACING) return { x, y };
  }
  return best ?? { x: 0, y: 0 };
}

function makeAgent(
  person: Person,
  agents: Agent[],
  rand: () => number,
  near?: { x: number; y: number },
): Agent {
  const { x, y } = person.host
    ? { x: 0, y: 0 }
    : pickSpawnPoint(agents, rand, near);
  return {
    person,
    x,
    y,
    tx: x,
    ty: y,
    speed: pickWalkSpeed(rand),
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
    coffee: null,
    coffeeCooldown:
      COFFEE_INITIAL_COOLDOWN_MIN + rand() * COFFEE_INITIAL_COOLDOWN_SPAN,
    hasCoffee: false,
    cupTimer: 0,
    watering: null,
    canTrip: null,
    flight: null,
    via: [],
    moving: false,
    blocked: 0,
    entering: false,
    support: supportPointsForLook(lookForPerson(person)),
  };
}

export function createAgents(
  people: Person[],
  rand: () => number = Math.random,
): Agent[] {
  const agents: Agent[] = [];
  for (const person of people) {
    agents.push(makeAgent(person, agents, rand));
  }
  return agents;
}

/** Add a single character to the live crowd (e.g. a freshly registered chibi). */
export function spawnAgent(
  agents: Agent[],
  person: Person,
  rand: () => number = Math.random,
  near?: { x: number; y: number },
): Agent {
  const agent = makeAgent(person, agents, rand, near);
  agents.push(agent);
  return agent;
}

/**
 * Add a visitor beyond the edge of the screen and sprint them toward a free
 * spot in the main area. `offscreenSpawn` receives the chosen spot and returns
 * a point past the visible frame; without it a far arc is used as a fallback.
 */
export function spawnArrivingAgent(
  agents: Agent[],
  person: Person,
  index: number,
  total: number,
  rand: () => number = Math.random,
  offscreenSpawn?: (target: { x: number; y: number }) => {
    x: number;
    y: number;
    via?: { x: number; y: number }[];
  },
): Agent {
  const target = pickSpawnPoint(agents, rand);
  const agent = makeAgent(person, agents, rand, target);
  const spawn: {
    x: number;
    y: number;
    via?: { x: number; y: number }[];
  } =
    offscreenSpawn?.(target) ??
    (() => {
    const slots = Math.max(1, total);
    const t = (Math.min(Math.max(index, 0), slots - 1) + 0.5) / slots;
    const sweep = 0.56 * Math.PI;
    const angle = Math.PI * 1.5 + (t - 0.5) * sweep + (rand() - 0.5) * 0.14;
    const radius = HORIZON_NEAR + rand() * (HORIZON_FAR - HORIZON_NEAR);
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  })();

  agent.x = spawn.x;
  agent.y = spawn.y;
  agent.tx = target.x;
  agent.ty = target.y;
  agent.via = spawn.via?.map((point) => ({ ...point })) ?? [];
  agent.state = "arriving";
  // Scale the sprint slightly with distance so far-side arrivals still reach
  // the group at a similar beat, then drop to a stroll on arrival.
  const runDistance = Math.hypot(target.x - spawn.x, target.y - spawn.y);
  agent.speed = Math.max(
    7.2,
    Math.min(11.5, runDistance / (4.8 + rand() * 1.2)),
  );
  agent.angle = Math.atan2(
    (agent.via[0]?.x ?? agent.tx) - agent.x,
    (agent.via[0]?.y ?? agent.ty) - agent.y,
  );
  agent.timer = 0;
  agent.chase = null;
  agent.bubble = null;
  agent.moving = true;
  agents.push(agent);
  return agent;
}

/** Drop a chibi out of a coffee run and back into the normal crowd. */
function stopCoffee(agent: Agent, rand: () => number, cooldown = 10) {
  agent.coffee = null;
  agent.state = "idle";
  agent.partner = null;
  agent.chase = null;
  agent.bubble = null;
  agent.blocked = 0;
  agent.moving = false;
  agent.hasCoffee = false;
  agent.cupTimer = 0;
  agent.timer = 0.4 + rand() * 0.8;
  agent.bubbleCooldown = Math.max(agent.bubbleCooldown, 1.5);
  agent.coffeeCooldown = Math.max(agent.coffeeCooldown, cooldown);
}

/** If `agent` is on a coffee run, send their companion back to the crowd. */
function releaseCoffeeMate(agent: Agent, rand: () => number) {
  const mate = agent.coffee?.mate;
  if (mate && mate.coffee?.mate === agent) stopCoffee(mate, rand, 10);
}

/**
 * Remove a character from the crowd, ending any conversation they were in and
 * stopping anyone who was following them. Returns the removed person, if any.
 */
export function removeAgent(agents: Agent[], id: string): Person | null {
  const index = agents.findIndex((agent) => agent.person.id === id);
  if (index === -1) return null;
  const [removed] = agents.splice(index, 1);

  releaseCoffeeMate(removed, Math.random);
  removed.coffee = null;

  const partner = removed.partner;
  if (partner) {
    partner.partner = null;
    partner.state = "idle";
    partner.chase = null;
    partner.bubble = null;
    partner.timer = 0.5 + Math.random() * 0.9;
    partner.bubbleCooldown = Math.max(partner.bubbleCooldown, 1.5);
  }
  for (const other of agents) {
    if (other.chase === removed) other.chase = null;
  }

  return removed.person;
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

  // Grabbing someone mid coffee run breaks off the trip for both.
  releaseCoffeeMate(agent, Math.random);
  agent.coffee = null;
  agent.coffeeCooldown = Math.max(agent.coffeeCooldown, 10);
  agent.hasCoffee = false;
  agent.cupTimer = 0;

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

/** Detach a chibi from any conversation or pending walk so they can run an errand. */
function releaseForErrand(agent: Agent, agents: Agent[], rand: () => number) {
  if (agent.partner) {
    const partner = agent.partner;
    if (partner.partner === agent) {
      partner.partner = null;
      partner.chase = null;
      partner.bubble = null;
      partner.bubbleCooldown = Math.max(partner.bubbleCooldown, 1.5);
      if (partner.state === "chat") {
        partner.state = "idle";
        partner.timer = 0.5 + rand() * 0.9;
      }
    }
  }
  for (const other of agents) {
    if (other !== agent && other.chase === agent) other.chase = null;
  }
  agent.partner = null;
  agent.chase = null;
  agent.bubble = null;
  agent.blocked = 0;
  agent.moving = false;
  agent.bubbleCooldown = Math.max(agent.bubbleCooldown, 1.2);
}

/**
 * Send a random wandering visitor chibi to water one of the potted plants.
 * They pick up a watering can, walk to a spot in front of the pot, pour for
 * a moment, then carry the can back to where they stood. Returns the chosen
 * chibi, or null if nobody in the crowd is free to go.
 */
export function startWatering(
  agents: Agent[],
  plantIndex: number,
  rand: () => number = Math.random,
): Agent | null {
  const plant = PLANTS[plantIndex];
  if (!plant) return null;

  const candidates = agents.filter(
    (agent) =>
      !agent.person.host &&
      !agent.entering &&
      (agent.state === "idle" ||
        agent.state === "walk" ||
        agent.state === "chat"),
  );
  if (candidates.length === 0) return null;
  const agent = candidates[Math.floor(rand() * candidates.length)];

  releaseForErrand(agent, agents, rand);
  agent.state = "watering";
  agent.timer = 0;
  agent.watering = {
    plantIndex: plant.index,
    plantX: plant.x,
    plantY: plant.y,
    standX: plant.standX,
    standY: plant.standY,
    phase: "to",
    pace: WATERING_PACE_MIN + rand() * WATERING_PACE_SPAN,
    pourTime: WATERING_POUR_MIN + rand() * WATERING_POUR_SPAN,
    timer: 0,
    returnX: agent.x,
    returnY: agent.y,
  };
  return agent;
}

/**
 * Send the nearest free wandering chibi to collect a can that was dispensed
 * onto the floor. They walk over, pick it up (via `onCanCollected`), then
 * head back to where they were before. Returns null if nobody is free.
 */
export function startCanCollection(
  agents: Agent[],
  canId: number,
  canX: number,
  canY: number,
  rand: () => number = Math.random,
): Agent | null {
  const candidates = agents.filter(
    (agent) =>
      !agent.person.host &&
      !agent.entering &&
      (agent.state === "idle" ||
        agent.state === "walk" ||
        agent.state === "chat"),
  );
  if (candidates.length === 0) return null;

  let chosen = candidates[0];
  let best = Infinity;
  for (const candidate of candidates) {
    const distance =
      Math.hypot(candidate.x - canX, candidate.y - canY) + rand() * 0.18;
    if (distance < best) {
      best = distance;
      chosen = candidate;
    }
  }

  releaseForErrand(chosen, agents, rand);
  chosen.state = "collecting";
  chosen.timer = 0;
  chosen.bubble = { text: pickCanLine(rand), ttl: 2.8, delay: 0.08 };
  chosen.canTrip = {
    canId,
    canX,
    canY,
    phase: "to",
    pace: CAN_COLLECT_PACE_MIN + rand() * CAN_COLLECT_PACE_SPAN,
    timer: 0,
    returnX: chosen.x,
    returnY: chosen.y,
  };
  return chosen;
}

interface WalkTarget {
  x: number;
  y: number;
  chase: Agent | null;
  chaseAngle: number;
}

/** Pick a free spot around `other` to stand at while chatting. */
function pickSpotAround(
  agent: Agent,
  other: Agent,
  agents: Agent[],
  rand: () => number,
): { x: number; y: number; angle: number } | null {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const angle = rand() * Math.PI * 2;
    const x = other.x + Math.cos(angle) * APPROACH_DISTANCE;
    const y = other.y + Math.sin(angle) * APPROACH_DISTANCE;
    if (!isWalkable(x, y)) continue;
    if (!segmentWalkable(agent.x, agent.y, x, y)) continue;
    if (Math.hypot(x - agent.x, y - agent.y) < 1.2) continue;
    // Don't park on top of a bystander.
    if (
      agents.some(
        (bystander) =>
          bystander !== agent &&
          bystander !== other &&
          Math.hypot(bystander.x - x, bystander.y - y) < SEPARATION,
      )
    ) {
      continue;
    }
    return { x, y, angle };
  }
  return null;
}

/** Send a chibi over to talk to the host if he's free and not occupied. */
function pickHostTarget(
  agent: Agent,
  agents: Agent[],
  rand: () => number,
): WalkTarget | null {
  if (agent.person.host) return null;
  if (agent.bubbleCooldown > 0.3) return null;
  const host = agents.find((other) => other.person.host);
  if (!host || host === agent) return null;
  if (host.entering) return null;
  if (host.state !== "idle" || host.partner || host.bubbleCooldown > 1) {
    return null;
  }
  // Only one visitor walks up to the host at a time, so he isn't swarmed.
  if (agents.some((other) => other !== agent && other.chase === host)) {
    return null;
  }
  // Approach from the sides so the host stays visible and clickable from the
  // default camera instead of being hidden behind whoever he's chatting with.
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const angle = rand() * Math.PI * 2;
    if (Math.abs(Math.cos(angle)) < 0.55) continue;
    const x = host.x + Math.cos(angle) * APPROACH_DISTANCE;
    const y = host.y + Math.sin(angle) * APPROACH_DISTANCE;
    if (!isWalkable(x, y)) continue;
    if (!segmentWalkable(agent.x, agent.y, x, y)) continue;
    if (Math.hypot(x - agent.x, y - agent.y) < 1.2) continue;
    if (
      agents.some(
        (bystander) =>
          bystander !== agent &&
          bystander !== host &&
          Math.hypot(bystander.x - x, bystander.y - y) < SEPARATION,
      )
    ) {
      continue;
    }
    return { x, y, chase: host, chaseAngle: angle };
  }
  return null;
}

function pickTarget(
  agent: Agent,
  agents: Agent[],
  rand: () => number,
): WalkTarget | null {
  // Often drift toward the host so he always has someone to talk to.
  if (rand() < HOST_PULL) {
    const hostTarget = pickHostTarget(agent, agents, rand);
    if (hostTarget) return hostTarget;
  }

  // Half the time, drift toward someone else in the space so that
  // conversations happen without any pre-arranged pairing.
  if (rand() < 0.5) {
    const others = agents.filter(
      (other) =>
        other !== agent &&
        !other.person.host &&
        !other.entering &&
        (other.state === "idle" || other.state === "walk") &&
        other.partner === null,
    );
    if (others.length > 0) {
      const other = others[Math.floor(rand() * others.length)];
      const spot = pickSpotAround(agent, other, agents, rand);
      if (spot) {
        return {
          x: spot.x,
          y: spot.y,
          chase: other,
          chaseAngle: spot.angle,
        };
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
    if (Math.hypot(x - agent.x, y - agent.y) < 1.8) continue;
    if (
      agents.some(
        (other) =>
          other !== agent && Math.hypot(other.x - x, other.y - y) < SEPARATION,
      )
    ) {
      continue;
    }
    return { x, y, chase: null, chaseAngle: 0 };
  }
  return null;
}

/** Characters a walker should keep clear of while moving. */
function blocksWalker(other: Agent) {
  return (
    other.state === "idle" ||
    other.state === "walk" ||
    other.state === "chat" ||
    other.state === "coffee" ||
    other.state === "watering" ||
    other.state === "collecting" ||
    other.state === "returning" ||
    other.state === "arriving" ||
    (other.state === "thrown" && Boolean(other.flight?.landed))
  );
}

/**
 * Try to advance a walker one step. If the straight path would crowd someone,
 * fan out to either side and slide around them; returns null if every
 * direction is blocked, so the caller can pause instead of jogging in place.
 */
function stepWalker(
  agent: Agent,
  agents: Agent[],
  step: number,
  heading: number,
): { x: number; y: number; heading: number } | null {
  for (const offset of STEER_OFFSETS) {
    const nextHeading = heading + offset;
    const x = agent.x + Math.sin(nextHeading) * step;
    const y = agent.y + Math.cos(nextHeading) * step;
    if (!isWalkable(x, y)) continue;

    let clear = true;
    for (const other of agents) {
      if (other === agent || !blocksWalker(other)) continue;
      const nextGap = Math.hypot(other.x - x, other.y - y);
      if (nextGap >= SEPARATION) continue;
      // If already inside someone's personal space, only moves that open the
      // gap are allowed.
      const currentGap = Math.hypot(other.x - agent.x, other.y - agent.y);
      if (nextGap > currentGap + 1e-6) continue;
      clear = false;
      break;
    }
    if (!clear) continue;

    // A sidestep must not leave the walkable floor along the way.
    if (offset !== 0 && !segmentWalkable(agent.x, agent.y, x, y)) continue;
    return { x, y, heading: nextHeading };
  }
  return null;
}

function findPartner(agent: Agent, agents: Agent[], rand: () => number) {
  const candidates: Agent[] = [];
  for (const other of agents) {
    if (other === agent) continue;
    if (other.entering) continue;
    if (other.state !== "idle" || other.partner) continue;
    if (other.bubbleCooldown > 0) continue;
    if (Math.hypot(other.x - agent.x, other.y - agent.y) > CHAT_RANGE) continue;
    candidates.push(other);
  }
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rand() * candidates.length)];
}

function startChat(
  a: Agent,
  b: Agent,
  rand: () => number,
  onChatStart?: (a: Person, b: Person) => void,
) {
  const duration = 3 + rand() * 2.4;
  a.state = "chat";
  a.partner = b;
  a.timer = duration;
  a.chase = null;
  a.moving = false;
  b.state = "chat";
  b.partner = a;
  b.timer = duration;
  b.chase = null;
  b.moving = false;

  a.bubble = {
    text: pickLine(a.person.relation, rand, a.person.host),
    ttl: BUBBLE_TIME,
    delay: 0,
  };
  b.bubble = {
    text: pickLine(b.person.relation, rand, b.person.host),
    ttl: BUBBLE_TIME,
    delay: 1.15 + rand() * 0.5,
  };

  onChatStart?.(a.person, b.person);
}

/** Finish a conversation for both participants and stagger their next chat. */
function endChat(agent: Agent, agents: Agent[], rand: () => number) {
  const partner = agent.partner;
  const hostInvolved = Boolean(agent.person.host || partner?.person.host);
  const idle = (who: Agent) => {
    who.state = "idle";
    who.partner = null;
    who.chase = null;
    who.moving = false;
    who.timer = who.person.host ? 0.25 + rand() * 0.35 : 0.5 + rand() * 1;
    // Keep both quiet long enough that they drift apart instead of
    // immediately restarting the same conversation.
    who.bubbleCooldown = hostInvolved
      ? 1.6 + rand() * 1.4
      : 3 + rand() * 5;
  };

  idle(agent);
  const bothVisitors = Boolean(
    partner && !agent.person.host && !partner.person.host,
  );
  if (partner && partner.partner === agent) idle(partner);
  if (partner && bothVisitors) {
    maybeStartCoffeeTrip(agent, partner, agents, rand);
  }
}

/** Two chibis finishing a chat sometimes decide to grab a coffee together. */
function maybeStartCoffeeTrip(
  a: Agent,
  b: Agent,
  agents: Agent[],
  rand: () => number,
) {
  if (a.person.host || b.person.host) return;
  if (a.coffee || b.coffee || a.partner || b.partner) return;
  if (a.state !== "idle" || b.state !== "idle") return;
  if (a.coffeeCooldown > 0 || b.coffeeCooldown > 0) return;
  // One pair at the machine at a time keeps the trip feeling like a treat.
  if (agents.some((other) => other.state === "coffee")) return;
  if (rand() >= COFFEE_CHANCE) return;
  startCoffeeTrip(a, b, rand);
}

function startCoffeeTrip(a: Agent, b: Agent, rand: () => number) {
  const pace = COFFEE_PACE_MIN + rand() * COFFEE_PACE_SPAN;
  const slotA: 0 | 1 = rand() < 0.5 ? 0 : 1;
  const slotB: 0 | 1 = slotA === 0 ? 1 : 0;
  const begin = (who: Agent, mate: Agent, slot: 0 | 1) => {
    who.coffee = {
      mate,
      slot,
      phase: "to",
      pace,
      returnX: who.x,
      returnY: who.y,
    };
    who.state = "coffee";
    who.partner = null;
    who.chase = null;
    who.blocked = 0;
    who.moving = false;
    who.hasCoffee = false;
    who.cupTimer = 0;
    who.timer = 0;
  };
  begin(a, b, slotA);
  begin(b, a, slotB);

  a.bubble = { text: pickCoffeeLine("invite", rand), ttl: 2.5, delay: 0 };
  b.bubble = { text: pickCoffeeLine("accept", rand), ttl: 2.5, delay: 0.7 };
}

/** Both halves of a pair are back in the crowd; keep the cup for a while. */
function finishCoffeeTrip(
  agent: Agent,
  trip: CoffeeTrip,
  rand: () => number,
  snapToSpot: boolean,
) {
  if (snapToSpot) {
    agent.x = trip.returnX;
    agent.y = trip.returnY;
  }
  agent.coffee = null;
  agent.state = "idle";
  agent.timer = 0.45 + rand() * 0.9;
  agent.partner = null;
  agent.chase = null;
  agent.blocked = 0;
  agent.moving = false;
  agent.bubbleCooldown = Math.max(agent.bubbleCooldown, 1.2);
  if (agent.hasCoffee) {
    agent.cupTimer = CUP_LINGER_MIN + rand() * CUP_LINGER_SPAN;
  }
  agent.coffeeCooldown = Math.max(
    agent.coffeeCooldown,
    COFFEE_COOLDOWN_MIN + rand() * COFFEE_COOLDOWN_SPAN,
  );
}

/** Walk one side of a two-chibi coffee run: out, wait for the order, back. */
function updateCoffeeTrip(
  agent: Agent,
  agents: Agent[],
  dt: number,
  rand: () => number,
) {
  const trip = agent.coffee;
  if (!trip) {
    agent.state = "idle";
    return;
  }
  const mate = trip.mate;
  if (mate.coffee?.mate !== agent || mate.state !== "coffee") {
    stopCoffee(agent, rand, 10);
    return;
  }

  if (trip.phase === "to") {
    const spot = COFFEE_SPOTS[trip.slot];
    const dx = spot.x - agent.x;
    const dy = spot.y - agent.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.1) {
      agent.x = spot.x;
      agent.y = spot.y;
      agent.blocked = 0;
      agent.angle = Math.atan2(
        COFFEE_MACHINE.x - agent.x,
        COFFEE_MACHINE.y - agent.y,
      );
      const mateTrip = mate.coffee;
      const mateSpot = COFFEE_SPOTS[mateTrip.slot];
      if (Math.hypot(mateSpot.x - mate.x, mateSpot.y - mate.y) < 0.12) {
        // Both at the counter: order and wait for the machine.
        const wait = COFFEE_WAIT_MIN + rand() * COFFEE_WAIT_SPAN;
        trip.phase = "waiting";
        mateTrip.phase = "waiting";
        agent.timer = wait;
        mate.timer = wait;
        agent.bubble = {
          text: pickCoffeeLine("order", rand),
          ttl: 2.4,
          delay: 0.1,
        };
      }
      return;
    }

    const step = Math.min(dist, trip.pace * dt);
    const moved = stepWalker(agent, agents, step, Math.atan2(dx, dy));
    if (moved) {
      agent.x = moved.x;
      agent.y = moved.y;
      agent.animT += step * 3.2;
      agent.angle = moved.heading;
      agent.moving = true;
      agent.blocked = 0;
    } else {
      agent.blocked += dt;
      if (agent.blocked >= COFFEE_STUCK_TIME) {
        // Couldn't get to the counter; turn around and walk back empty-handed.
        const mateTrip = mate.coffee;
        trip.phase = "back";
        mateTrip.phase = "back";
        agent.blocked = 0;
        mate.blocked = 0;
        agent.bubble = null;
        mate.bubble = null;
      }
    }
    return;
  }

  if (trip.phase === "waiting") {
    agent.angle = Math.atan2(
      COFFEE_MACHINE.x - agent.x,
      COFFEE_MACHINE.y - agent.y,
    );
    agent.timer -= dt;
    if (agent.timer <= 0) {
      const mateTrip = mate.coffee;
      trip.phase = "back";
      mateTrip.phase = "back";
      for (const who of [agent, mate]) {
        who.hasCoffee = true;
        who.cupTimer = 0;
        who.blocked = 0;
        who.bubbleCooldown =
          COFFEE_COOLDOWN_MIN + rand() * COFFEE_COOLDOWN_SPAN;
      }
      agent.bubble = {
        text: pickCoffeeLine("pickUp", rand),
        ttl: 2.4,
        delay: 0,
      };
      mate.bubble = {
        text: pickCoffeeLine("cheer", rand),
        ttl: 2.4,
        delay: 0.85,
      };
    }
    return;
  }

  // phase === "back": carry the coffees home to where they were chatting.
  const dx = trip.returnX - agent.x;
  const dy = trip.returnY - agent.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.08) {
    finishCoffeeTrip(agent, trip, rand, true);
    return;
  }
  const step = Math.min(dist, trip.pace * dt);
  const moved = stepWalker(agent, agents, step, Math.atan2(dx, dy));
  if (moved) {
    agent.x = moved.x;
    agent.y = moved.y;
    agent.animT += step * 3.2;
    agent.angle = moved.heading;
    agent.moving = true;
    agent.blocked = 0;
  } else {
    agent.blocked += dt;
    if (
      agent.blocked >= COFFEE_STUCK_TIME &&
      Math.hypot(agent.x, agent.y) <= WALK_RADIUS + 0.4
    ) {
      // Back near the group and blocked; settle here rather than hover.
      finishCoffeeTrip(agent, trip, rand, false);
    }
  }
}

/** Put the watering can away and return a chibi to the normal crowd. */
function finishWatering(agent: Agent, rand: () => number, snap = true) {
  const trip = agent.watering;
  if (trip && snap) {
    agent.x = trip.returnX;
    agent.y = trip.returnY;
  }
  agent.watering = null;
  agent.state = "idle";
  agent.partner = null;
  agent.chase = null;
  agent.blocked = 0;
  agent.moving = false;
  agent.timer = 0.45 + rand() * 0.9;
  agent.bubbleCooldown = Math.max(agent.bubbleCooldown, 1.5);
}

/** Walk to a plant, pour for a moment, then carry the can back home. */
function updateWateringTrip(
  agent: Agent,
  agents: Agent[],
  dt: number,
  rand: () => number,
) {
  const trip = agent.watering;
  if (!trip) {
    agent.state = "idle";
    return;
  }

  if (trip.phase === "to") {
    const dx = trip.standX - agent.x;
    const dy = trip.standY - agent.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.12) {
      agent.x = trip.standX;
      agent.y = trip.standY;
      agent.angle = Math.atan2(trip.plantX - agent.x, trip.plantY - agent.y);
      trip.phase = "watering";
      trip.timer = trip.pourTime;
      agent.blocked = 0;
      agent.moving = false;
      return;
    }
    const step = Math.min(dist, trip.pace * dt);
    const moved = stepWalker(agent, agents, step, Math.atan2(dx, dy));
    if (moved) {
      agent.x = moved.x;
      agent.y = moved.y;
      agent.animT += step * 3.2;
      agent.angle = moved.heading;
      agent.moving = true;
      agent.blocked = 0;
    } else {
      agent.blocked += dt;
      if (agent.blocked >= WATERING_STUCK_TIME) {
        // Couldn't reach the plant; turn around with the can and walk home.
        trip.phase = "back";
        agent.blocked = 0;
        agent.moving = false;
      }
    }
    return;
  }

  if (trip.phase === "watering") {
    agent.angle = Math.atan2(trip.plantX - agent.x, trip.plantY - agent.y);
    trip.timer -= dt;
    if (trip.timer <= 0) {
      trip.phase = "back";
      agent.blocked = 0;
      agent.moving = false;
    }
    return;
  }

  // phase === "back": carry the watering can back to where they came from.
  const dx = trip.returnX - agent.x;
  const dy = trip.returnY - agent.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.08) {
    finishWatering(agent, rand, true);
    return;
  }
  const step = Math.min(dist, trip.pace * dt);
  const moved = stepWalker(agent, agents, step, Math.atan2(dx, dy));
  if (moved) {
    agent.x = moved.x;
    agent.y = moved.y;
    agent.animT += step * 3.2;
    agent.angle = moved.heading;
    agent.moving = true;
    agent.blocked = 0;
  } else {
    agent.blocked += dt;
    if (
      agent.blocked >= WATERING_STUCK_TIME &&
      Math.hypot(agent.x, agent.y) <= WALK_RADIUS + 0.4
    ) {
      finishWatering(agent, rand, false);
    }
  }
}

/** Finish a can-collection errand and put the chibi back in the crowd. */
function finishCanCollection(agent: Agent, rand: () => number, snap = true) {
  const trip = agent.canTrip;
  if (trip && snap) {
    agent.x = trip.returnX;
    agent.y = trip.returnY;
  }
  agent.canTrip = null;
  agent.state = "idle";
  agent.partner = null;
  agent.chase = null;
  agent.blocked = 0;
  agent.moving = false;
  agent.timer = 0.45 + rand() * 0.9;
  agent.bubbleCooldown = Math.max(agent.bubbleCooldown, 1.5);
}

/** Walk to a dropped can, pick it up, then head back to where they stood. */
function updateCanTrip(
  agent: Agent,
  agents: Agent[],
  dt: number,
  rand: () => number,
  onCanCollected?: (canId: number) => void,
) {
  const trip = agent.canTrip;
  if (!trip) {
    agent.state = "idle";
    return;
  }

  if (trip.phase === "to") {
    const dx = trip.canX - agent.x;
    const dy = trip.canY - agent.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.55) {
      // Close enough to scoop up the can and take a few gulps. Turn toward
      // the default camera so the sip and can are visible to the viewer.
      agent.angle = Math.atan2(-agent.x, 28 - agent.y);
      onCanCollected?.(trip.canId);
      trip.phase = "drinking";
      trip.timer = CAN_DRINK_MIN + rand() * CAN_DRINK_SPAN;
      agent.blocked = 0;
      agent.moving = false;
      agent.bubble = { text: CAN_PICKUP_LINE, ttl: 2.6, delay: 0 };
      agent.bubbleCooldown = Math.max(agent.bubbleCooldown, 1.5);
      return;
    }
    const step = Math.min(dist, trip.pace * dt);
    const moved = stepWalker(agent, agents, step, Math.atan2(dx, dy));
    if (moved) {
      agent.x = moved.x;
      agent.y = moved.y;
      agent.animT += step * 3.2;
      agent.angle = moved.heading;
      agent.moving = true;
      agent.blocked = 0;
    } else {
      agent.blocked += dt;
      if (agent.blocked >= CAN_COLLECT_STUCK_TIME) {
        // Couldn't reach the can; leave it on the floor and head back.
        trip.phase = "back";
        agent.blocked = 0;
        agent.moving = false;
      }
    }
    return;
  }

  if (trip.phase === "drinking") {
    trip.timer -= dt;
    if (trip.timer <= 0) {
      trip.phase = "back";
      agent.blocked = 0;
      agent.moving = false;
    }
    return;
  }

  // phase === "back": return to the spot they were standing on before.
  const dx = trip.returnX - agent.x;
  const dy = trip.returnY - agent.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.08) {
    finishCanCollection(agent, rand, true);
    return;
  }
  const step = Math.min(dist, trip.pace * dt);
  const moved = stepWalker(agent, agents, step, Math.atan2(dx, dy));
  if (moved) {
    agent.x = moved.x;
    agent.y = moved.y;
    agent.animT += step * 3.2;
    agent.angle = moved.heading;
    agent.moving = true;
    agent.blocked = 0;
  } else {
    agent.blocked += dt;
    if (
      agent.blocked >= CAN_COLLECT_STUCK_TIME &&
      Math.hypot(agent.x, agent.y) <= WALK_RADIUS + 0.4
    ) {
      finishCanCollection(agent, rand, false);
    }
  }
}

function separate(agents: Agent[], pinned: Set<Agent> | null) {
  for (let i = 0; i < agents.length; i += 1) {
    for (let j = i + 1; j < agents.length; j += 1) {
      const a = agents[i];
      const b = agents[j];
      const aMobile =
        isCrowd(a) ||
        a.state === "coffee" ||
        a.state === "watering" ||
        a.state === "collecting";
      const bMobile =
        isCrowd(b) ||
        b.state === "coffee" ||
        b.state === "watering" ||
        b.state === "collecting";
      if (!aMobile || !bMobile) continue;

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
      // Someone who has just walked back to their spot (or the host, who is
      // anchored at the centre) holds their ground for this frame; the
      // neighbour yields the whole gap instead of both moving.
      const pinA = Boolean(a.person.host) || (pinned?.has(a) ?? false);
      const pinB = Boolean(b.person.host) || (pinned?.has(b) ?? false);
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
  /** Test/debug switch: when false, people stop wandering and chatting. */
  wander?: boolean;
  /** Called whenever two chibis start a new conversation. */
  onChatStart?: (a: Person, b: Person) => void;
  /** Called when a chibi picks up a can dropped by the vending machine. */
  onCanCollected?: (canId: number) => void;
}

export function updateAgents(
  agents: Agent[],
  dt: number,
  rand: () => number = Math.random,
  options: UpdateOptions = {},
) {
  const { wander = true, onChatStart, onCanCollected } = options;
  const arrivals = wander ? new Set<Agent>() : null;

  for (const agent of agents) {
    agent.moving = false;

    // --- Host entrance: inactive until the landing zoom-out finishes.
    if (agent.entering) continue;

    agent.coffeeCooldown = Math.max(0, agent.coffeeCooldown - dt);
    if (agent.hasCoffee && !agent.coffee) {
      agent.cupTimer -= dt;
      if (agent.cupTimer <= 0) {
        agent.hasCoffee = false;
        agent.cupTimer = 0;
      }
    }

    // --- Running in from beyond the screen edge after the host lands.
    if (agent.state === "arriving") {
      const goal = agent.via[0] ?? { x: agent.tx, y: agent.ty };
      const dx = goal.x - agent.x;
      const dy = goal.y - agent.y;
      const dist = Math.hypot(dx, dy);
      const reach = agent.via.length > 0 ? 0.35 : 0.08;
      if (dist < reach) {
        if (agent.via.length > 0) {
          agent.via.shift();
          continue;
        }
        agent.x = agent.tx;
        agent.y = agent.ty;
        agent.via = [];
        // The sprint is only for the run-in; back to a normal stroll now
        // that they've reached the area.
        agent.speed = pickWalkSpeed(rand);
        agent.state = "idle";
        agent.timer = 0.25 + rand() * 0.9;
        agent.bubbleCooldown = 0.4 + rand() * 1.4;
        agent.moving = false;
        continue;
      }
      const step = Math.min(dist, agent.speed * dt);
      agent.x += (dx / dist) * step;
      agent.y += (dy / dist) * step;
      // Longer strides than a stroll, so the sprint reads as running.
      agent.animT += step * 1.08;
      agent.angle = Math.atan2(dx, dy);
      agent.moving = true;
      continue;
    }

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

    // --- Coffee run: walk out in a pair, wait at the machine, walk back.
    if (agent.state === "coffee") {
      if (agent.coffee) updateCoffeeTrip(agent, agents, dt, rand);
      else agent.state = "idle";
      continue;
    }

    // --- Plant watering: carry a can to one pot, pour, and walk back.
    if (agent.state === "watering") {
      if (agent.watering) updateWateringTrip(agent, agents, dt, rand);
      else agent.state = "idle";
      continue;
    }

    // --- Can collection: scoop up a vended can, then return to the crowd.
    if (agent.state === "collecting") {
      if (agent.canTrip) {
        updateCanTrip(agent, agents, dt, rand, onCanCollected);
      } else {
        agent.state = "idle";
      }
      continue;
    }

    if (agent.state === "walk") {
      const chase = agent.chase;
      if (chase) {
        if (
          chase.state === "chat" ||
          chase.partner ||
          !isCrowd(chase) ||
          chase.entering
        ) {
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
            agent.blocked = 0;
            chase.state = "idle";
            chase.timer = 0;
            chase.chase = null;
            chase.blocked = 0;
            continue;
          }

          // Reached an idle friend: stop and strike up a conversation.
          if (chase.state === "idle" && gap <= CHAT_RANGE * 0.85) {
            agent.state = "idle";
            agent.timer = 0;
            agent.chase = null;
            agent.blocked = 0;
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
        agent.blocked = 0;
      } else {
        const step = Math.min(dist, agent.speed * dt);
        const moved = stepWalker(agent, agents, step, Math.atan2(dx, dy));
        if (moved) {
          agent.x = moved.x;
          agent.y = moved.y;
          agent.animT += step * 3.2;
          agent.angle = moved.heading;
          agent.moving = true;
          agent.blocked = 0;
        } else {
          // Someone is in the way. Hold still (no walk cycle) and give the
          // crowd a moment to clear; if it doesn't, stop and re-plan.
          agent.blocked += dt;
          if (agent.blocked >= BLOCKED_GIVE_UP) {
            agent.state = "idle";
            agent.timer = 0.35 + rand() * 0.7;
            agent.chase = null;
            agent.blocked = 0;
          }
        }
      }
      continue;
    }

    if (agent.person.host && agent.state === "idle") {
      // The host stays at the centre and faces the camera while waiting.
      agent.angle = 0;
    }

    agent.timer -= dt;

    if (agent.state === "chat") {
      const partner = agent.partner;
      if (!partner || partner.partner !== agent) {
        agent.state = "idle";
        agent.partner = null;
        agent.timer = 0.4;
        agent.bubbleCooldown = Math.max(agent.bubbleCooldown, 1.2);
        continue;
      }

      agent.angle = Math.atan2(partner.x - agent.x, partner.y - agent.y);

      if (agent.timer <= 0) {
        endChat(agent, agents, rand);
      }
      continue;
    }

    if (agent.timer > 0) continue;

    const partner =
      agent.bubbleCooldown <= 0 ? findPartner(agent, agents, rand) : null;
    if (partner) {
      startChat(agent, partner, rand, onChatStart);
      continue;
    }

    // The host chats with anyone who comes close, but never wanders off.
    if (agent.person.host) {
      agent.timer = 0.35 + rand() * 0.5;
      continue;
    }

    const target = pickTarget(agent, agents, rand);
    if (target) {
      agent.tx = target.x;
      agent.ty = target.y;
      agent.chase = target.chase;
      agent.chaseAngle = target.chaseAngle;
      agent.state = "walk";
      agent.blocked = 0;
    } else {
      agent.timer = 1;
    }
  }

  if (wander) separate(agents, arrivals);
}
