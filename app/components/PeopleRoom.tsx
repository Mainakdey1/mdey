"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import {
  PEOPLE,
  lookForPerson,
  type Person,
} from "../lib/people";
import {
  supportPointsForLook,
  type CharacterRig,
} from "../lib/room/character";
import {
  offscreenArrivalPoint,
  type ArrivalView,
} from "../lib/room/arrival";
import { createWorld, type World } from "../lib/room/world";
import {
  CHARACTER_HOLD_HEIGHT,
  CHARACTER_PIVOT_Y,
} from "../lib/room/metrics";
import { supportHeight, uprightness, yawFromQuat } from "../lib/room/physics";
import { chime } from "../lib/room/sound";
import {
  canGrab,
  createAgents,
  grabAgent,
  removeAgent,
  spawnAgent,
  spawnArrivingAgent,
  startCanCollection,
  startWatering,
  throwAgent,
  updateAgents,
  type Agent,
} from "../lib/room/sim";
import {
  personFromOwn,
  VISITOR_LIMIT,
  type OwnChibi,
  type PeopleResponse,
} from "../lib/visitor";
import CharacterCreator from "./CharacterCreator";
import PeopleChat from "./PeopleChat";
import PeopleMusicPlayer, {
  type PeopleMusicControls,
  type PeopleMusicStatus,
} from "./PeopleMusicPlayer";
import PeopleMusicToggle from "./PeopleMusicToggle";
import PersonProfile from "./PersonProfile";

const PROJECTED = new THREE.Vector3();
const NDC = new THREE.Vector2();
const DRAG_PLANE = new THREE.Plane();
const DRAG_POINT = new THREE.Vector3();
const PIVOT_OFFSET = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Centre of mass height while a grabbed character is held in the air. */
const HOLD_PIVOT_Y = CHARACTER_PIVOT_Y + CHARACTER_HOLD_HEIGHT;
/** Furthest a grabbed character can be pulled from the centre. */
const DRAG_LIMIT = 16;
/** Speed cap for throws, in metres per second. */
const MAX_THROW_SPEED = 22;
/** Horizontal distance moved before a press turns into a drag. */
const DRAG_THRESHOLD = 5;
/** Pointer history window used to measure throw velocity. */
const VELOCITY_WINDOW = 110;
/** Plant clicks within this window count toward the watering joke. */
const WATER_SPAM_WINDOW_MS = 3000;
/** Three plant clicks this quickly pop the water line over the chibi's head. */
const WATER_SPAM_CLICKS = 3;
const WATER_SPAM_MESSAGE = "maybe you're the one that needs some water";
/** Minimum gap between vending-machine dispenses. */
const VENDING_COOLDOWN_MS = 10_000;

/**
 * Host entrance: the space opens on a close-up POV of Mainak suspended high
 * above the floor. Clicking him drops him (and the camera) to the ground; once
 * he lands the camera pulls back to the normal view and visitors sprint in
 * from the horizon.
 */
const HOST_SUSPEND_HEIGHT = 15;
const SUSPEND_BOB = 0.13;
const HOST_FALL_TIME = 1;
const HOST_IMPACT_SQUASH_TIME = 0.16;
const HOST_SETTLE_TIME = 0.44;
const HOST_IMPACT_HOP = 0.35;
/** Beat between landing and the zoom-out so the impact reads. */
const HOST_ZOOM_HOLD = 0.16;
const HOST_ZOOM_TIME = 1.9;
/** Camera pose relative to the host's feet for the opening close-up POV. */
const HOST_POV = {
  offsetX: 0.55,
  eyeY: 1.55,
  offsetZ: 5.05,
  targetY: 1.22,
};

type EntrancePhase = "suspended" | "falling" | "zooming" | "entered";

const POV_POS = new THREE.Vector3();
const POV_TARGET = new THREE.Vector3();

/**
 * Portrait windows have a much narrower horizontal field of view. Pull the
 * close-up POV back a little there so the whole chibi stays in frame.
 */
function povScale(world: World) {
  const aspect = Math.max(0.2, world.camera.aspect);
  return Math.min(1.75, Math.max(1, 0.82 / aspect));
}

/** Place the camera in the close-up POV relative to the host's feet height. */
function setPovCamera(
  world: World,
  hostBaseY: number,
  dipY = 0,
  shake = 0,
  shakeTime = 0,
) {
  const scale = povScale(world);
  const sx = shake ? Math.sin(shakeTime * 53) * 0.016 * shake : 0;
  const sy = shake ? Math.sin(shakeTime * 47 + 1) * 0.022 * shake : 0;
  const tx = shake ? Math.sin(shakeTime * 59 + 2) * 0.01 * shake : 0;
  const px = HOST_POV.offsetX * scale + sx;
  const py = hostBaseY + HOST_POV.eyeY + dipY + sy;
  const pz = HOST_POV.offsetZ * scale;
  const ty = hostBaseY + HOST_POV.targetY + dipY * 0.65;
  world.camera.position.set(px, py, pz);
  world.controls.target.set(tx, ty, 0);
  world.camera.lookAt(tx, ty, 0);
}

interface DragState {
  pointerId: number;
  id: string;
  startX: number;
  startY: number;
  dragging: boolean;
  offsetX: number;
  offsetZ: number;
  lastX: number;
  lastZ: number;
  samples: { x: number; z: number; t: number }[];
}

interface PeopleRoomProps {
  /** Provided when the space is taking over the whole screen. */
  onExit?: () => void;
}

export default function PeopleRoom({ onExit }: PeopleRoomProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<World | null>(null);
  const agentsRef = useRef<Agent[]>([]);
  const rigsRef = useRef(new Map<string, CharacterRig>());
  const hoverRef = useRef<string | null>(null);
  const bubbleRefs = useRef(new Map<string, HTMLDivElement>());
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  /** Visitors waiting for the host to land before sprinting in. */
  const pendingVisitorsRef = useRef<Person[]>([]);
  const visitorsReleasedRef = useRef(false);
  const spawnPendingVisitorsRef = useRef<() => void>(() => {});
  const requestFallRef = useRef<() => void>(() => {});
  const phaseRef = useRef<EntrancePhase>("suspended");
  const [phase, setPhase] = useState<EntrancePhase>("suspended");

  const [roster, setRoster] = useState<Person[]>(PEOPLE);
  const [mine, setMine] = useState<OwnChibi | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [serviceAvailable, setServiceAvailable] = useState(false);
  const [visitorCount, setVisitorCount] = useState(0);
  const [visitorLimit, setVisitorLimit] = useState(VISITOR_LIMIT);
  const [rosterLoaded, setRosterLoaded] = useState(false);
  const [creator, setCreator] = useState<"create" | "edit" | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useRef(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicStatus, setMusicStatus] =
    useState<PeopleMusicStatus>("loading");
  const musicControlsRef = useRef<PeopleMusicControls | null>(null);

  const [hoverPerson, setHoverPerson] = useState<Person | null>(null);
  const [hoverPlant, setHoverPlant] = useState<number | null>(null);
  const [hoverVending, setHoverVending] = useState(false);
  const plantClickTimesRef = useRef<number[]>([]);
  const vendingReadyAtRef = useRef(0);
  const [heldId, setHeldId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Person | null>(null);
  const [failed, setFailed] = useState(false);

  // Build the 3D world, spawn the crowd, and run the loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    let world: World;
    try {
      world = createWorld(canvas);
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return;
    }
    worldRef.current = world;

    const agents = createAgents(PEOPLE);
    agentsRef.current = agents;
    const rigs = new Map<string, CharacterRig>();
    rigsRef.current = rigs;
    for (const agent of agents) {
      rigs.set(
        agent.person.id,
        world.addCharacter(agent.person.id, lookForPerson(agent.person)),
      );
    }

    // The host starts suspended high above the floor, seen in close-up. His
    // fall only starts when the visitor clicks him. Always plays, even when
    // reduced motion is enabled.
    const hostAgent = agents.find((agent) => agent.person.host) ?? null;
    let hostBaseY = HOST_SUSPEND_HEIGHT;
    if (hostAgent) {
      hostAgent.entering = true;
      hostAgent.timer = 0.35;
      const hostRig = rigs.get(hostAgent.person.id);
      if (hostRig) {
        hostRig.group.position.set(hostAgent.x, hostBaseY, hostAgent.y);
      }
      world.placeShadow(
        hostAgent.person.id,
        hostAgent.x,
        hostAgent.y,
        hostBaseY,
      );
    }

    // Camera starts locked on the suspended host; OrbitControls comes back
    // once the landing zoom-out finishes.
    world.autoFrame = false;
    world.controls.enabled = false;
    setPovCamera(world, hostBaseY);

    // --- Entrance state machine -----------------------------------------
    let entrancePhase: EntrancePhase = "suspended";
    const setEntrancePhase = (next: EntrancePhase) => {
      entrancePhase = next;
      phaseRef.current = next;
      setPhase(next);
    };
    phaseRef.current = "suspended";
    visitorsReleasedRef.current = false;

    let suspendedClock = 0;
    let fallStartY = HOST_SUSPEND_HEIGHT;
    let fallElapsed = 0;
    let zoomElapsed = 0;

    requestFallRef.current = () => {
      if (entrancePhase !== "suspended") return;
      fallStartY = hostBaseY;
      fallElapsed = 0;
      hoverRef.current = null;
      setHoverPerson(null);
      world.placeHover(0, 0, false);
      setEntrancePhase("falling");
    };

    // Visitors are queued while the host is still in the air; once he lands
    // they sprint in from just outside the screen border toward free spots.
    const spawnVisitorList = (visitors: Person[]) => {
      if (visitors.length === 0) return;
      // During the landing zoom the camera is still flying, so arrivals are
      // placed relative to where the overview will settle. Afterwards the
      // current orbit view is respected so newcomers still enter off-screen.
      const settledView: ArrivalView = (() => {
        const base = world.defaultView();
        if (phaseRef.current === "entered" && world.controls.enabled) {
          return {
            position: world.camera.position.clone(),
            target: world.controls.target.clone(),
            fov: world.camera.fov,
            aspect: world.camera.aspect,
          };
        }
        return {
          position: base.position,
          target: base.target,
          fov: world.camera.fov,
          aspect: world.camera.aspect,
        };
      })();
      visitors.forEach((person, index) => {
        if (agents.some((agent) => agent.person.id === person.id)) return;
        const agent = spawnArrivingAgent(
          agents,
          person,
          index,
          visitors.length,
          Math.random,
          (target) =>
            offscreenArrivalPoint(
              settledView,
              index,
              visitors.length,
              Math.random,
              target,
            ),
        );
        const rig = world.addCharacter(person.id, lookForPerson(person));
        rig.group.position.set(agent.x, 0, agent.y);
        rig.group.quaternion.setFromAxisAngle(UP, agent.angle);
        rigs.set(person.id, rig);
        world.placeShadow(person.id, agent.x, agent.y, 0);
      });
    };
    spawnPendingVisitorsRef.current = () => {
      const queued = pendingVisitorsRef.current;
      if (queued.length === 0) return;
      pendingVisitorsRef.current = [];
      spawnVisitorList(queued);
    };

    // Chirp softly whenever two chibis start a conversation.
    chime.attach();

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      world.resize(rect.width, rect.height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();

    let raf = 0;
    let last = 0;

    const frame = (time: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (time - last) / 1000) : 0.016;
      last = time;
      if (document.hidden) return;

      // Advance the entrance: suspended close-up → click-triggered fall →
      // landing zoom-out → normal orbit controls.
      const hostEntranceActive =
        hostAgent !== null && entrancePhase !== "entered";
      let hostSquashY = 1;
      let hostSquashXZ = 1;
      let hostFloating = false;
      let hostFalling = false;

      if (entrancePhase === "suspended") {
        suspendedClock += dt;
        hostBaseY =
          HOST_SUSPEND_HEIGHT + Math.sin(suspendedClock * 1.55) * SUSPEND_BOB;
        hostFloating = true;
        setPovCamera(world, hostBaseY);
      } else if (entrancePhase === "falling") {
        fallElapsed += dt;
        if (fallElapsed < HOST_FALL_TIME) {
          const u = fallElapsed / HOST_FALL_TIME;
          hostBaseY = fallStartY * (1 - u * u);
          hostFalling = true;
          setPovCamera(world, hostBaseY, 0, u, time * 0.001);
        } else {
          // Touchdown: freeze the impact frame, release the visitors, and
          // start pulling the camera back to the normal overview.
          hostBaseY = 0;
          fallElapsed = HOST_FALL_TIME;
          zoomElapsed = 0;
          setPovCamera(world, 0);
          visitorsReleasedRef.current = true;
          spawnPendingVisitorsRef.current();
          setEntrancePhase("zooming");
        }
      } else if (entrancePhase === "zooming") {
        zoomElapsed += dt;
        hostBaseY = 0;

        // Impact squash, then a small rebound hop while the camera pulls back.
        if (zoomElapsed < HOST_IMPACT_SQUASH_TIME) {
          const s = Math.sin(
            Math.PI * (zoomElapsed / HOST_IMPACT_SQUASH_TIME),
          );
          hostSquashY = 1 - 0.26 * s;
          hostSquashXZ = 1 + 0.14 * s;
        } else if (zoomElapsed < HOST_SETTLE_TIME) {
          const u =
            (zoomElapsed - HOST_IMPACT_SQUASH_TIME) /
            (HOST_SETTLE_TIME - HOST_IMPACT_SQUASH_TIME);
          hostBaseY = HOST_IMPACT_HOP * Math.sin(Math.PI * u) * (1 - 0.25 * u);
        }

        const zoomU = Math.min(
          1,
          Math.max(0, (zoomElapsed - HOST_ZOOM_HOLD) / HOST_ZOOM_TIME),
        );
        if (zoomU <= 0) {
          // A small camera dip from the landing impact.
          const dip =
            -0.16 *
            Math.sin(
              Math.PI * Math.min(1, zoomElapsed / HOST_IMPACT_SQUASH_TIME),
            );
          setPovCamera(world, 0, dip);
        } else {
          const eased = zoomU * zoomU * (3 - 2 * zoomU);
          const end = world.defaultView();
          const scale = povScale(world);
          POV_POS.set(
            HOST_POV.offsetX * scale,
            HOST_POV.eyeY,
            HOST_POV.offsetZ * scale,
          );
          POV_TARGET.set(0, HOST_POV.targetY, 0);
          world.camera.position.lerpVectors(POV_POS, end.position, eased);
          world.controls.target.lerpVectors(POV_TARGET, end.target, eased);
          world.camera.lookAt(world.controls.target);
        }

        if (zoomElapsed >= HOST_ZOOM_HOLD + HOST_ZOOM_TIME) {
          const end = world.defaultView();
          world.camera.position.copy(end.position);
          world.controls.target.copy(end.target);
          world.controls.update();
          world.controls.enabled = true;
          world.autoFrame = true;
          if (hostAgent) {
            hostAgent.entering = false;
            hostAgent.timer = 0.35 + Math.random() * 0.3;
          }
          setEntrancePhase("entered");
        }
      }

      // The crowd always wanders and chats. Reduced motion only trims the
      // decorative idle bob and head sway further down, never the whole crowd.
      updateAgents(agents, dt, Math.random, {
        onChatStart: (a, b) => chime.playChat(a.seed, b.seed),
        onCanCollected: (canId) => world.collectCan(canId),
      });

      for (const agent of agents) {
        const rig = rigs.get(agent.person.id);
        if (!rig) continue;
        rig.cup.visible = agent.hasCoffee;
        const pouring =
          agent.state === "watering" && agent.watering?.phase === "watering";
        const drinking =
          agent.state === "collecting" && agent.canTrip?.phase === "drinking";
        rig.can.visible = agent.watering !== null;
        rig.canWater.visible = pouring;
        rig.soda.visible = drinking;
        if (pouring) {
          rig.canWater.position.y =
            Math.sin(time * 0.018 + agent.x * 3.1) * 0.018;
        } else {
          rig.canWater.position.y = 0;
        }

        const hostEntrance = hostEntranceActive && agent === hostAgent;
        const flight = agent.flight;
        const held = agent.state === "held";
        const thrown = agent.state === "thrown" && flight !== null;
        const returning = agent.state === "returning" && flight !== null;
        const inFlight = thrown || returning;
        const airborne = thrown && flight !== null && !flight.landed;

        if (inFlight && flight) {
          // Tumble around the centre of mass, keeping the rig offset so the
          // pivot (not the feet) sits at flight.pivotY above the floor.
          rig.group.quaternion.set(flight.qx, flight.qy, flight.qz, flight.qw);
          PIVOT_OFFSET.set(0, -CHARACTER_PIVOT_Y, 0).applyQuaternion(
            rig.group.quaternion,
          );
          rig.group.position.set(
            agent.x + PIVOT_OFFSET.x,
            flight.pivotY + PIVOT_OFFSET.y,
            agent.y + PIVOT_OFFSET.z,
          );
        } else {
          // Upright: turn smoothly toward the heading. Held characters face
          // the direction they are being pulled in straight away.
          const q = rig.group.quaternion;
          const currentYaw = yawFromQuat(q.x, q.y, q.z, q.w);
          let delta = agent.angle - currentYaw;
          delta = Math.atan2(Math.sin(delta), Math.cos(delta));
          const nextYaw = held
            ? agent.angle
            : currentYaw + delta * Math.min(1, dt * 9);
          rig.group.quaternion.setFromAxisAngle(UP, nextYaw);
          rig.group.position.set(
            agent.x,
            (held ? CHARACTER_HOLD_HEIGHT : 0) +
              (hostEntrance ? hostBaseY : 0),
            agent.y,
          );
        }

        if (hostEntrance) {
          rig.group.scale.set(hostSquashXZ, hostSquashY, hostSquashXZ);
        } else {
          rig.group.scale.set(1, 1, 1);
        }

        // The floor shadow stays under the character and shrinks with height.
        let clearance = 0;
        if (held) {
          clearance = CHARACTER_HOLD_HEIGHT;
        } else if (inFlight && flight) {
          clearance = Math.max(
            0,
            flight.pivotY -
              supportHeight(
                flight.qx,
                flight.qy,
                flight.qz,
                flight.qw,
                agent.support,
              ),
          );
        } else if (hostEntrance) {
          clearance = hostBaseY;
        }
        world.placeShadow(agent.person.id, agent.x, agent.y, clearance);

        const sprinting = agent.state === "arriving" && agent.moving;
        const walking =
          ((agent.state === "walk" ||
            agent.state === "coffee" ||
            agent.state === "watering" ||
            agent.state === "collecting") &&
            agent.moving) ||
          sprinting ||
          (returning &&
            flight !== null &&
            uprightness(flight, agent.angle) > 0.75);

        if (held) {
          // Dangle and wobble a little while being carried around.
          const wobble = Math.sin(time * 0.012 + agent.x * 2);
          rig.leftLeg.rotation.set(0.25 + wobble * 0.22, 0, 0);
          rig.rightLeg.rotation.set(0.25 - wobble * 0.22, 0, 0);
          rig.leftArm.rotation.set(wobble * 0.3, 0, -0.28 + wobble * 0.08);
          rig.rightArm.rotation.set(-wobble * 0.3, 0, 0.28 + wobble * 0.08);
          rig.body.position.y = 0;
          rig.body.rotation.set(0, 0, 0);
          rig.head.rotation.set(0.08, 0, wobble * 0.06);
        } else if (airborne && flight) {
          // Flail arms and legs while tumbling through the air.
          const spin = Math.hypot(flight.wx, flight.wy, flight.wz);
          const flail = Math.sin(time * 0.024 + agent.x * 2.4 + agent.y);
          const spread = Math.min(1, 0.45 + spin * 0.08);
          rig.leftArm.rotation.set(flail * 0.9 - 0.25, 0, -spread * 0.95);
          rig.rightArm.rotation.set(-flail * 0.9 - 0.25, 0, spread * 0.95);
          rig.leftLeg.rotation.set(-flail * 0.6 + 0.15, 0, -spread * 0.2);
          rig.rightLeg.rotation.set(flail * 0.6 + 0.15, 0, spread * 0.2);
          rig.body.position.y = 0;
          rig.body.rotation.set(0, 0, 0);
          rig.head.rotation.set(-0.08 + flail * 0.08, 0, 0);
        } else if (thrown) {
          // Dazed on the floor for a moment before getting up.
          const twitch = Math.sin(time * 0.02 + agent.x * 3) * 0.05;
          rig.leftArm.rotation.set(0, 0, -0.55 + twitch);
          rig.rightArm.rotation.set(0, 0, 0.55 - twitch);
          rig.leftLeg.rotation.set(0, 0, -0.16);
          rig.rightLeg.rotation.set(0, 0, 0.16);
          rig.body.position.y = 0;
          rig.body.rotation.set(0, 0, 0);
          rig.head.rotation.set(0, 0, twitch);
        } else if (hostEntrance) {
          if (hostFloating || hostFalling) {
            // Arms out and legs dangling while suspended / dropping in.
            const wobble = Math.sin(time * (hostFloating ? 0.0019 : 0.012));
            const spread = (hostFloating ? 0.58 : 0.78) + wobble * 0.08;
            rig.leftArm.rotation.set(-0.3 + wobble * 0.12, 0, -spread);
            rig.rightArm.rotation.set(-0.3 - wobble * 0.12, 0, spread);
            rig.leftLeg.rotation.set(0.24 + wobble * 0.1, 0, -0.12);
            rig.rightLeg.rotation.set(0.24 - wobble * 0.1, 0, 0.12);
            rig.body.position.y = 0;
            rig.body.rotation.set(
              (hostFloating ? 0.02 : 0.06) + wobble * 0.035,
              0,
              wobble * 0.03,
            );
            rig.head.rotation.set(-0.08, 0, wobble * 0.05);
          } else {
            // Squash on impact, then a small rebound hop.
            const squash = 1 - hostSquashY;
            rig.leftArm.rotation.set(-0.1, 0, -0.25 - squash * 1.8);
            rig.rightArm.rotation.set(-0.1, 0, 0.25 + squash * 1.8);
            rig.leftLeg.rotation.set(0, 0, -0.08 - squash * 0.4);
            rig.rightLeg.rotation.set(0, 0, 0.08 + squash * 0.4);
            rig.body.position.y = 0;
            rig.body.rotation.set(0, 0, 0);
            rig.head.rotation.set(0.06, 0, 0);
          }
        } else {
          const swingAmp = sprinting ? 0.98 : 0.62;
          const swing = walking
            ? Math.sin(agent.animT * 2.6) * swingAmp
            : 0;
          const armSwing = sprinting ? 1.05 : 0.85;
          const armOut = sprinting ? 0.08 : 0;
          rig.leftLeg.rotation.set(swing, 0, 0);
          rig.rightLeg.rotation.set(-swing, 0, 0);
          rig.leftArm.rotation.set(-swing * armSwing, 0, -armOut);
          rig.rightArm.rotation.set(swing * armSwing, 0, armOut);
          if (agent.hasCoffee) {
            // Hold the takeaway cup steady in front while strolling with it.
            rig.rightArm.rotation.set(-1.05, 0, 0.2);
          }
          rig.body.position.y = walking
            ? Math.abs(Math.sin(agent.animT * 2.6)) *
              (sprinting ? 0.085 : 0.035)
            : reduceMotion
              ? 0
              : Math.sin(time * 0.0018 + agent.x) * 0.01;
          rig.body.rotation.set(sprinting ? 0.12 : 0, 0, 0);
          rig.head.rotation.set(
            agent.state === "chat" && !reduceMotion
              ? Math.sin(time * 0.006 + agent.x) * 0.08
              : 0,
            0,
            0,
          );
          if (pouring) {
            // Tip the watering can toward the plant and pour steadily.
            const pourWobble = Math.sin(time * 0.007 + agent.x * 2) * 0.035;
            rig.leftLeg.rotation.set(0, 0, 0);
            rig.rightLeg.rotation.set(0, 0, 0);
            rig.leftArm.rotation.set(-0.22, 0, -0.12);
            rig.rightArm.rotation.set(-0.62 + pourWobble, 0, 0.18);
            rig.body.position.y = 0;
            rig.body.rotation.set(0.06 + pourWobble * 0.3, 0, 0);
            rig.head.rotation.set(0.07, 0, 0);
          } else if (drinking) {
            // Raise the collected can and sip it a couple of times.
            const sip = 0.5 + 0.5 * Math.sin(time * 0.013 + agent.x * 2);
            rig.leftLeg.rotation.set(0, 0, 0);
            rig.rightLeg.rotation.set(0, 0, 0);
            rig.leftArm.rotation.set(0.05, 0, -0.12);
            rig.rightArm.rotation.set(-1.9 - sip * 0.32, 0, -0.24);
            rig.body.position.y = 0;
            rig.body.rotation.set(-0.03 - sip * 0.05, 0, 0);
            rig.head.rotation.set(-0.06 - sip * 0.12, -0.16, 0);
          } else if (agent.watering) {
            // Carry the watering can steady while walking to/from the plant.
            rig.rightArm.rotation.set(-1.05, 0, 0.2);
          }
        }
      }

      // Hover ring. During the opening close-up only the suspended host is
      // hoverable; everyone else waits until the entrance finishes.
      const hoveredId = hoverRef.current;
      if (hoveredId) {
        const hovered = agents.find((a) => a.person.id === hoveredId);
        const hoverable =
          hovered !== undefined &&
          (canGrab(hovered) ||
            (entrancePhase === "suspended" && Boolean(hovered.person.host)));
        if (hovered && hoverable) world.placeHover(hovered.x, hovered.y, true);
        else world.placeHover(0, 0, false);
      } else {
        world.placeHover(0, 0, false);
      }

      world.update(dt);
      world.render();

      // Speech bubbles projected from world space into the DOM overlay.
      for (const agent of agents) {
        const el = bubbleRefs.current.get(agent.person.id);
        if (!el) continue;
        const bubble = agent.bubble;
        if (!bubble || bubble.delay > 0) {
          el.style.opacity = "0";
          continue;
        }

        PROJECTED.set(agent.x, 2.45, agent.y).project(world.camera);
        if (PROJECTED.z > 1) {
          el.style.opacity = "0";
          continue;
        }

        const x = (PROJECTED.x * 0.5 + 0.5) * world.width;
        const y = (-PROJECTED.y * 0.5 + 0.5) * world.height;
        if (el.textContent !== bubble.text) el.textContent = bubble.text;
        el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        el.style.opacity = String(Math.max(0, Math.min(1, bubble.ttl / 0.3)));
      }
    };

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      chime.dispose();
      world.dispose();
      worldRef.current = null;
      agentsRef.current = [];
      rigs.clear();
      visitorsReleasedRef.current = false;
      spawnPendingVisitorsRef.current = () => {};
      requestFallRef.current = () => {};
    };
  }, []);

  // Load visitor chibis from the database while the host's entrance plays.
  // They queue up and sprint in from the horizon as soon as he lands (or join
  // straight away if the response arrives after the entrance has finished).
  useEffect(() => {
    let cancelled = false;

    const loadRoster = async () => {
      try {
        const response = await fetch("/api/people", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as PeopleResponse;
        if (cancelled) return;

        pendingVisitorsRef.current = data.people.filter(
          (person) => !person.host,
        );
        if (visitorsReleasedRef.current) spawnPendingVisitorsRef.current();

        setRoster(data.people);
        setMine(data.mine);
        setRegistrationOpen(data.registrationOpen);
        setServiceAvailable(data.serviceAvailable);
        setVisitorCount(data.visitorCount);
        setVisitorLimit(data.visitorLimit);
      } catch {
        if (!cancelled) setServiceAvailable(false);
      } finally {
        if (!cancelled) setRosterLoaded(true);
      }
    };

    void loadRoster();
    return () => {
      cancelled = true;
    };
  }, []);

  // Esc closes the chat first, then leaves the space when no profile or
  // creator is open.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || selected || creator) return;
      if (chatOpenRef.current) {
        chatOpenRef.current = false;
        setChatOpen(false);
        return;
      }
      onExit?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onExit, selected, creator]);

  const handleCreatorSaved = (chibi: OwnChibi, mode: "create" | "edit") => {
    const world = worldRef.current;
    const agents = agentsRef.current;
    const person = personFromOwn(chibi);
    const existing = agents.find((agent) => agent.person.id === person.id);

    if (mode === "create" || !existing) {
      // A new chibi pops in near the front of the crowd.
      if (world) {
        const agent = spawnAgent(agents, person, Math.random, {
          x: 0,
          y: 3.4,
        });
        const rig = world.addCharacter(person.id, lookForPerson(person));
        rig.group.position.set(agent.x, 0, agent.y);
        rig.group.quaternion.setFromAxisAngle(UP, agent.angle);
        rigsRef.current.set(person.id, rig);
        world.placeShadow(person.id, agent.x, agent.y, 0);
      }
      setRoster((prev) => [...prev.filter((p) => p.id !== person.id), person]);
      setVisitorCount((count) => count + 1);
      setRegistrationOpen(
        visitorCount + 1 < visitorLimit,
      );
      setMine(chibi);
      setCreator(null);
      setSelected(person);
      return;
    }

    // Editing: keep the same character in place and swap the rig for the new
    // custom look (the gender toggle can change hair and accessories).
    existing.person = person;
    existing.support = supportPointsForLook(lookForPerson(person));
    if (world) {
      world.removeCharacter(person.id);
      const rig = world.addCharacter(person.id, lookForPerson(person));
      rig.group.position.set(existing.x, 0, existing.y);
      rig.group.quaternion.setFromAxisAngle(UP, existing.angle);
      rigsRef.current.set(person.id, rig);
      world.placeShadow(person.id, existing.x, existing.y, 0);
    }
    setRoster((prev) =>
      prev.map((p) => (p.id === person.id ? person : p)),
    );
    setMine(chibi);
    setCreator(null);
    setSelected((prev) => (prev && prev.id === person.id ? person : prev));
    setHoverPerson((prev) => (prev && prev.id === person.id ? person : prev));
  };

  const handleRemoveOwn = async () => {
    if (!mine) return;
    const response = await fetch("/api/people/me", {
      method: "DELETE",
      cache: "no-store",
    });
    const data = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    if (!response.ok) {
      throw new Error(data?.error || "Couldn't remove your chibi.");
    }

    const id = mine.id;
    removeAgent(agentsRef.current, id);
    rigsRef.current.delete(id);
    worldRef.current?.removeCharacter(id);
    if (dragRef.current?.id === id) {
      dragRef.current = null;
      setHeldId(null);
      if (worldRef.current) worldRef.current.controls.enabled = true;
    }
    if (hoverRef.current === id) {
      hoverRef.current = null;
      setHoverPerson(null);
      worldRef.current?.placeHover(0, 0, false);
    }

    setRoster((prev) => prev.filter((p) => p.id !== id));
    setMine(null);
    setSelected(null);
    setVisitorCount((count) => Math.max(0, count - 1));
    setRegistrationOpen(true);
  };

  const pick = (clientX: number, clientY: number): string | null => {
    const world = worldRef.current;
    const canvas = canvasRef.current;
    if (!world || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;

    NDC.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    world.raycaster.setFromCamera(NDC, world.camera);
    const hits = world.raycaster.intersectObjects(
      world.characterGroups,
      true,
    );
    for (const hit of hits) {
      const id = hit.object.userData.agentId;
      if (typeof id === "string") return id;
    }
    return null;
  };

  const findAgent = (id: string | null): Agent | null => {
    if (!id) return null;
    return agentsRef.current.find((agent) => agent.person.id === id) ?? null;
  };

  /** Raycast the potted plants; returns the first plant index under a point. */
  const pickPlant = (clientX: number, clientY: number): number | null => {
    const world = worldRef.current;
    const canvas = canvasRef.current;
    if (!world || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;

    NDC.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    world.raycaster.setFromCamera(NDC, world.camera);
    const hits = world.raycaster.intersectObjects(
      world.plantPickTargets,
      false,
    );
    for (const hit of hits) {
      const index = hit.object.userData.plantIndex;
      if (typeof index === "number") return index;
    }
    return null;
  };

  /** Raycast the vending machine hit box under a point. */
  const pickVending = (clientX: number, clientY: number): boolean => {
    const world = worldRef.current;
    const canvas = canvasRef.current;
    if (!world || !canvas) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;

    NDC.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    world.raycaster.setFromCamera(NDC, world.camera);
    return (
      world.raycaster.intersectObjects(world.vendingPickTargets, false).length >
      0
    );
  };

  /** Roll a can out of the vending machine and send a chibi to collect it. */
  const triggerVending = () => {
    const world = worldRef.current;
    if (!world) return;
    const now = performance.now();
    if (now < vendingReadyAtRef.current) return;

    const can = world.dispenseCan();
    const collector = startCanCollection(
      agentsRef.current,
      can.id,
      can.floorX,
      can.floorY,
      Math.random,
    );
    if (!collector) {
      world.collectCan(can.id);
      return;
    }
    vendingReadyAtRef.current = now + VENDING_COOLDOWN_MS;
  };

  /** Send a random chibi to water the clicked plant; nag if clicked in spree. */
  const triggerWatering = (plantIndex: number) => {
    const chosen = startWatering(agentsRef.current, plantIndex, Math.random);

    const now = performance.now();
    const recent = plantClickTimesRef.current.filter(
      (time) => now - time <= WATER_SPAM_WINDOW_MS,
    );
    recent.push(now);
    plantClickTimesRef.current = recent;

    if (recent.length >= WATER_SPAM_CLICKS) {
      // Prefer the chibi just sent to water; if everyone is already busy
      // watering, pop the line over one of them (or any available chibi).
      const active = agentsRef.current.filter(
        (agent) => !agent.entering && !agent.person.host,
      );
      const messenger =
        chosen ??
        agentsRef.current.find((agent) => agent.state === "watering") ??
        active[Math.floor(Math.random() * active.length)] ??
        agentsRef.current.find((agent) => !agent.entering) ??
        null;
      if (messenger) {
        messenger.bubble = {
          text: WATER_SPAM_MESSAGE,
          ttl: 4.2,
          delay: 0,
        };
        messenger.bubbleCooldown = Math.max(messenger.bubbleCooldown, 4.2);
      }
    }
  };

  /** Project a screen point onto the plane a held character floats on. */
  const dragPointAt = (clientX: number, clientY: number) => {
    const world = worldRef.current;
    const canvas = canvasRef.current;
    if (!world || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    NDC.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    world.raycaster.setFromCamera(NDC, world.camera);
    DRAG_PLANE.set(UP, -HOLD_PIVOT_Y);
    const hit = world.raycaster.ray.intersectPlane(DRAG_PLANE, DRAG_POINT);
    return hit ? { x: hit.x, z: hit.z } : null;
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointerDownRef.current = { x: event.clientX, y: event.clientY };

    const agent = findAgent(pick(event.clientX, event.clientY));
    if (!agent || !canGrab(agent)) return;

    // The character might be dragged, so keep the camera still until release.
    // Capture the pointer so releasing outside the window still ends the drag.
    const world = worldRef.current;
    if (world) world.controls.enabled = false;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort; dragging still works inside the canvas.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      id: agent.person.id,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      offsetX: 0,
      offsetZ: 0,
      lastX: agent.x,
      lastZ: agent.y,
      samples: [],
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      const agent = findAgent(drag.id);

      if (!drag.dragging) {
        const moved = Math.hypot(
          event.clientX - drag.startX,
          event.clientY - drag.startY,
        );
        if (moved < DRAG_THRESHOLD) return;

        const world = worldRef.current;
        if (!agent || !world || !canGrab(agent)) {
          dragRef.current = null;
          if (world) world.controls.enabled = true;
          return;
        }

        grabAgent(agent);
        if (!agent.flight) return;
        agent.flight.pivotY = HOLD_PIVOT_Y;

        // Keep the character under the cursor where it was grabbed.
        const point = dragPointAt(event.clientX, event.clientY);
        drag.offsetX = point ? agent.x - point.x : 0;
        drag.offsetZ = point ? agent.y - point.z : 0;
        drag.dragging = true;
        drag.lastX = agent.x;
        drag.lastZ = agent.y;
        drag.samples = [{ x: agent.x, z: agent.y, t: performance.now() }];

        hoverRef.current = null;
        setHoverPerson(null);
        setHeldId(drag.id);
        world.placeHover(0, 0, false);
      }

      if (!agent || !agent.flight) return;
      const point = dragPointAt(event.clientX, event.clientY);
      if (!point) return;

      let nx = point.x + drag.offsetX;
      let nz = point.z + drag.offsetZ;
      const radius = Math.hypot(nx, nz);
      if (radius > DRAG_LIMIT) {
        nx *= DRAG_LIMIT / radius;
        nz *= DRAG_LIMIT / radius;
      }

      const movedX = nx - drag.lastX;
      const movedZ = nz - drag.lastZ;
      agent.x = nx;
      agent.y = nz;
      agent.flight.pivotY = HOLD_PIVOT_Y;
      if (Math.hypot(movedX, movedZ) > 0.02) {
        agent.angle = Math.atan2(movedX, movedZ);
      }
      drag.lastX = nx;
      drag.lastZ = nz;

      const now = performance.now();
      drag.samples.push({ x: nx, z: nz, t: now });
      while (
        drag.samples.length > 2 &&
        now - drag.samples[0].t > VELOCITY_WINDOW + 30
      ) {
        drag.samples.shift();
      }
      return;
    }

    if (pointerDownRef.current) return; // dragging the camera
    const agent = findAgent(pick(event.clientX, event.clientY));
    let nextId: string | null = null;
    if (agent) {
      if (phaseRef.current === "suspended") {
        // The opening close-up: only the floating host can be clicked.
        if (agent.person.host) nextId = agent.person.id;
      } else if (canGrab(agent)) {
        nextId = agent.person.id;
      }
    }
    if (nextId !== hoverRef.current) {
      hoverRef.current = nextId;
      setHoverPerson(nextId && agent ? agent.person : null);
    }
    const nextPlant =
      nextId === null && phaseRef.current === "entered"
        ? pickPlant(event.clientX, event.clientY)
        : null;
    setHoverPlant((previous) =>
      previous === nextPlant ? previous : nextPlant,
    );
    const nextVending =
      nextId === null &&
      nextPlant === null &&
      phaseRef.current === "entered" &&
      pickVending(event.clientX, event.clientY);
    setHoverVending((previous) =>
      previous === nextVending ? previous : nextVending,
    );
  };

  /** Ends a drag: throws the character with the pointer's recent velocity. */
  const finishDrag = (
    event: ReactPointerEvent<HTMLCanvasElement>,
    cancel = false,
  ): boolean => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return false;

    dragRef.current = null;
    const world = worldRef.current;
    if (world) world.controls.enabled = true;
    setHeldId(null);
    try {
      const canvas = event.currentTarget;
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Capture is already gone.
    }

    if (!drag.dragging) return false;

    const agent = findAgent(drag.id);
    if (!agent || !agent.flight) return true;

    let vx = 0;
    let vz = 0;
    if (!cancel && drag.samples.length >= 2) {
      const now = performance.now();
      const latest = drag.samples[drag.samples.length - 1];
      let oldest = drag.samples[0];
      for (let i = drag.samples.length - 2; i >= 0; i -= 1) {
        if (latest.t - drag.samples[i].t > VELOCITY_WINDOW) break;
        oldest = drag.samples[i];
      }
      const span = (latest.t - oldest.t) / 1000;
      // Ignore stale movement if the pointer was resting before release.
      if (now - latest.t < 100 && span > 0.008) {
        vx = (latest.x - oldest.x) / span;
        vz = (latest.z - oldest.z) / span;
      }
    }

    const speed = Math.hypot(vx, vz);
    if (speed > MAX_THROW_SPEED) {
      vx *= MAX_THROW_SPEED / speed;
      vz *= MAX_THROW_SPEED / speed;
    }
    throwAgent(agent, vx, vz);
    return true;
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const down = pointerDownRef.current;
    pointerDownRef.current = null;

    if (finishDrag(event)) return;

    if (!down) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;

    const agent = findAgent(pick(event.clientX, event.clientY));
    if (phaseRef.current === "suspended") {
      // Clicking Mainak in the opening close-up starts his fall.
      if (agent?.person.host) requestFallRef.current();
      return;
    }
    if (agent && canGrab(agent)) {
      setSelected(agent.person);
      return;
    }
    if (!agent) {
      const plantIndex = pickPlant(event.clientX, event.clientY);
      if (plantIndex !== null) {
        triggerWatering(plantIndex);
        return;
      }
      if (pickVending(event.clientX, event.clientY)) triggerVending();
    }
  };

  const handlePointerLeave = () => {
    if (dragRef.current?.dragging) return;
    hoverRef.current = null;
    setHoverPerson(null);
    setHoverPlant(null);
    setHoverVending(false);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    pointerDownRef.current = null;
    finishDrag(event, true);
  };

  const ownPerson = mine
    ? roster.find((person) => person.id === mine.id) ?? personFromOwn(mine)
    : null;
  const ownSelected = Boolean(mine && selected && selected.id === mine.id);
  const full = serviceAvailable && visitorCount >= visitorLimit;
  const createLabel = mine
    ? "Your chibi"
    : registrationOpen
      ? "Create your chibi"
      : full
        ? "Space is full"
        : "Registration unavailable";
  const createDisabled =
    phase !== "entered" || (!mine && !registrationOpen);
  const createTitle =
    phase !== "entered"
      ? "Mainak is dropping in…"
      : mine
        ? "Open your chibi"
        : registrationOpen
          ? "Register a chibi for this browser"
          : full
            ? "The space has reached its visitor limit."
            : "Visitor registration is not configured right now.";

  const handleCreateClick = () => {
    if (mine) {
      if (ownPerson) setSelected(ownPerson);
    } else if (registrationOpen) {
      setCreator("create");
    }
  };

  const canRegisterFromChat =
    phase === "entered" && serviceAvailable && registrationOpen && !mine;
  const chatRegisterHint = !serviceAvailable
    ? "Registration is unavailable right now, but you can still read the chat."
    : phase !== "entered"
      ? "Mainak is dropping in… you can create a chibi in a moment."
      : !registrationOpen
        ? "The space is full right now, but you can still read the chat."
        : "Create a chibi to join the room chat.";
  const handleChatCreate = () => {
    if (canRegisterFromChat) setCreator("create");
  };
  const handleChatOpenChange = (open: boolean) => {
    chatOpenRef.current = open;
    setChatOpen(open);
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden font-sans"
      data-entrance-phase={phase}
      style={{
        background:
          "linear-gradient(180deg, #5a5f66 0%, #353940 45%, #17191d 100%)",
      }}
    >
      <div ref={wrapRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          aria-label={`A large open space with ${roster.length} ${
            roster.length === 1 ? "character" : "characters"
          } walking around`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onPointerCancel={handlePointerCancel}
          className={`block h-full w-full touch-none select-none ${
            heldId
              ? "cursor-grabbing"
              : phase !== "entered"
                ? phase === "suspended" && hoverPerson?.host
                  ? "cursor-pointer"
                  : "cursor-default"
                : hoverPerson || hoverPlant !== null || hoverVending
                  ? "cursor-pointer"
                  : "cursor-grab active:cursor-grabbing"
          }`}
        />
      </div>

      {/* Speech bubbles */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {roster.map((person) => (
          <div
            key={person.id}
            ref={(el) => {
              if (el) bubbleRefs.current.set(person.id, el);
              else bubbleRefs.current.delete(person.id);
            }}
            className="absolute top-0 left-0 max-w-[220px] rounded-2xl rounded-bl-sm bg-white px-3 py-1.5 text-[13px] leading-snug font-medium text-[#0b0f16] opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.4)] will-change-transform"
          />
        ))}
      </div>

      {failed && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white/70">
          This browser could not start WebGL, so the 3D space cannot be shown.
        </div>
      )}

      {/* Minimal full-screen header: iOS-style home button on the left,
          room controls and the neon music toggle on the right. */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:p-5">
        {onExit && (
          <div className="pointer-events-auto">
            <button
              type="button"
              onClick={onExit}
              aria-label="Back to desktop"
              title="Back to desktop"
              data-testid="people-home-button"
              className="group relative flex size-14 items-center justify-center rounded-full bg-transparent p-0 text-white transition duration-200 hover:scale-[1.06] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70 active:scale-95 sm:size-[4.5rem]"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="size-full overflow-visible drop-shadow-[0_4px_7px_rgba(0,0,0,0.34)]"
              >
                <defs>
                  <linearGradient
                    id="mdey-home-edge"
                    x1="4"
                    y1="4"
                    x2="20"
                    y2="21"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
                    <stop offset="0.34" stopColor="#ffffff" stopOpacity="0.48" />
                    <stop offset="0.68" stopColor="#c4e2ff" stopOpacity="0.3" />
                    <stop offset="1" stopColor="#ffffff" stopOpacity="0.64" />
                  </linearGradient>
                  <filter
                    id="mdey-home-glass-bloom"
                    x="-30%"
                    y="-30%"
                    width="160%"
                    height="160%"
                    colorInterpolationFilters="sRGB"
                  >
                    <feGaussianBlur stdDeviation="0.16" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Simple flush-roof house with a rounded door opening that
                    meets the floor. Faint glass underlay, gradient rim and
                    subtle specular highlights give the edges a glass look. */}
                <g
                  filter="url(#mdey-home-glass-bloom)"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <g stroke="rgba(255,255,255,0.15)" strokeWidth="2.25">
                    <path d="M4.5 11.1 12 4.8l7.5 6.3v7c0 .95-.77 1.7-1.7 1.7H6.2c-.94 0-1.7-.76-1.7-1.7v-7Z" />
                    <path d="M9.9 19.8v-3.8c0-1.16.94-2.1 2.1-2.1s2.1.94 2.1 2.1v3.8" />
                  </g>
                  <g stroke="url(#mdey-home-edge)" strokeWidth="1.4">
                    <path d="M4.5 11.1 12 4.8l7.5 6.3v7c0 .95-.77 1.7-1.7 1.7H6.2c-.94 0-1.7-.76-1.7-1.7v-7Z" />
                    <path d="M9.9 19.8v-3.8c0-1.16.94-2.1 2.1-2.1s2.1.94 2.1 2.1v3.8" />
                  </g>
                  <path
                    d="M5.55 10.8 12 5.45l2.6 2.2"
                    stroke="rgba(255,255,255,0.82)"
                    strokeWidth="0.52"
                  />
                  <path
                    d="M5.7 12.1v5.6"
                    stroke="rgba(255,255,255,0.56)"
                    strokeWidth="0.46"
                  />
                  <path
                    d="M18.3 12.5v4.8"
                    stroke="rgba(255,255,255,0.32)"
                    strokeWidth="0.42"
                  />
                  <path
                    d="M10.6 19v-3"
                    stroke="rgba(255,255,255,0.4)"
                    strokeWidth="0.4"
                  />
                </g>
              </svg>
            </button>
          </div>
        )}
        <div className="pointer-events-auto flex items-center gap-2">
          {rosterLoaded && (
            <button
              type="button"
              onClick={handleCreateClick}
              disabled={createDisabled}
              title={createTitle}
              className="flex shrink-0 items-center gap-2 rounded-full border border-white/20 bg-white/90 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[#0b0f16] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/10 disabled:text-white/40 disabled:backdrop-blur-md"
            >
              {createLabel}
            </button>
          )}
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs text-white/80 backdrop-blur-md transition hover:border-white/30 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 sm:flex"
            >
              Exit space
              <kbd className="rounded border border-white/15 bg-black/30 px-1.5 py-0.5 font-sans text-[10px] text-white/50">
                Esc
              </kbd>
            </button>
          )}
          <PeopleMusicToggle
            playing={musicPlaying}
            ready={musicStatus === "ready"}
            onToggle={() => musicControlsRef.current?.togglePlayback()}
          />
        </div>
      </header>

      {/* Click-to-drop prompt for the opening close-up */}
      {phase === "suspended" && !failed && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-30 flex justify-center px-4 lg:top-auto lg:bottom-10">
          <button
            type="button"
            onClick={() => requestFallRef.current()}
            className="win-open pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/20 bg-black/45 px-4 py-2.5 text-xs font-medium text-white shadow-[0_12px_36px_rgba(0,0,0,0.4)] backdrop-blur-md transition hover:border-white/40 hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            <span className="relative flex size-2" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-white/70 opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex size-2 rounded-full bg-white" />
            </span>
            Click Mainak to drop him in
          </button>
        </div>
      )}

      {/* Hovered character */}
      {hoverPerson && phase === "entered" && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/10 bg-black/50 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md sm:top-20">
          {hoverPerson.name}
        </div>
      )}

      <PeopleMusicPlayer
        ref={musicControlsRef}
        onPlayingChange={setMusicPlaying}
        onStatusChange={setMusicStatus}
      />

      <PeopleChat
        open={chatOpen}
        onOpenChange={handleChatOpenChange}
        roster={roster}
        mine={mine}
        canRegister={canRegisterFromChat}
        registerHint={chatRegisterHint}
        onCreateChibi={handleChatCreate}
      />

      {selected &&
        !creator &&
        typeof document !== "undefined" &&
        createPortal(
          <PersonProfile
            person={selected}
            onClose={() => setSelected(null)}
            onEdit={ownSelected ? () => setCreator("edit") : undefined}
            onRemove={ownSelected ? handleRemoveOwn : undefined}
          />,
          document.body,
        )}

      {creator &&
        typeof document !== "undefined" &&
        createPortal(
          <CharacterCreator
            mode={creator}
            initial={creator === "edit" ? mine ?? undefined : undefined}
            onCancel={() => setCreator(null)}
            onSaved={handleCreatorSaved}
          />,
          document.body,
        )}
    </div>
  );
}
