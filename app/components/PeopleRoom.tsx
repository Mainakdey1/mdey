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

/** Host entrance: drop in from above the camera frame, squash, then hop. */
const HOST_DROP_HEIGHT = 15;
const HOST_FALL_TIME = 0.9;
const HOST_IMPACT_SQUASH_TIME = 0.16;
const HOST_SETTLE_TIME = 0.44;
const HOST_ENTRANCE_TIME = HOST_FALL_TIME + HOST_SETTLE_TIME;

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

  const [roster, setRoster] = useState<Person[]>(PEOPLE);
  const [mine, setMine] = useState<OwnChibi | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [serviceAvailable, setServiceAvailable] = useState(false);
  const [visitorCount, setVisitorCount] = useState(0);
  const [visitorLimit, setVisitorLimit] = useState(VISITOR_LIMIT);
  const [rosterLoaded, setRosterLoaded] = useState(false);
  const [creator, setCreator] = useState<"create" | "edit" | null>(null);

  const [hoverPerson, setHoverPerson] = useState<Person | null>(null);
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

    // The host drops into the space while the visitor roster loads in parallel.
    // Always plays, even when reduced motion is enabled.
    const hostAgent =
      agents.find((agent) => agent.person.host) ?? null;
    let hostDrop = 0;
    let hostLanded = !hostAgent;
    if (hostAgent) {
      hostAgent.entering = true;
      hostAgent.timer = 0.35;
      const hostRig = rigs.get(hostAgent.person.id);
      if (hostRig) {
        hostRig.group.position.set(
          hostAgent.x,
          HOST_DROP_HEIGHT,
          hostAgent.y,
        );
      }
      world.placeShadow(hostAgent.person.id, hostAgent.x, hostAgent.y, HOST_DROP_HEIGHT);
    }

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

      // Advance the host's drop-in; visitors are already loading/roaming.
      if (!hostLanded && hostAgent) {
        hostDrop += dt;
        if (hostDrop >= HOST_ENTRANCE_TIME) {
          hostDrop = HOST_ENTRANCE_TIME;
          hostLanded = true;
          hostAgent.entering = false;
          hostAgent.timer = 0.25 + Math.random() * 0.3;
        }
      }

      const hostEntranceActive = !hostLanded && hostAgent !== null;
      let hostOffsetY = 0;
      let hostSquashY = 1;
      let hostSquashXZ = 1;
      let hostFalling = false;
      if (hostEntranceActive) {
        if (hostDrop < HOST_FALL_TIME) {
          const u = hostDrop / HOST_FALL_TIME;
          hostOffsetY = HOST_DROP_HEIGHT * (1 - u * u);
          hostFalling = true;
        } else {
          const settled = hostDrop - HOST_FALL_TIME;
          if (settled < HOST_IMPACT_SQUASH_TIME) {
            const s = Math.sin(
              Math.PI * (settled / HOST_IMPACT_SQUASH_TIME),
            );
            hostSquashY = 1 - 0.26 * s;
            hostSquashXZ = 1 + 0.14 * s;
          } else {
            const u =
              (settled - HOST_IMPACT_SQUASH_TIME) /
              (HOST_SETTLE_TIME - HOST_IMPACT_SQUASH_TIME);
            hostOffsetY = 0.35 * Math.sin(Math.PI * u) * (1 - 0.25 * u);
          }
        }
      }

      // The crowd always wanders and chats. Reduced motion only trims the
      // decorative idle bob and head sway further down, never the whole crowd.
      updateAgents(agents, dt, Math.random, {
        onChatStart: (a, b) => chime.playChat(a.seed, b.seed),
      });

      for (const agent of agents) {
        const rig = rigs.get(agent.person.id);
        if (!rig) continue;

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
              (hostEntrance ? hostOffsetY : 0),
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
          clearance = hostOffsetY;
        }
        world.placeShadow(agent.person.id, agent.x, agent.y, clearance);

        const walking =
          (agent.state === "walk" && agent.moving) ||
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
          if (hostFalling) {
            // Arms up and legs dangling while dropping in from above.
            const wobble = Math.sin(time * 0.012);
            const spread = 0.72 + wobble * 0.08;
            rig.leftArm.rotation.set(-0.35 + wobble * 0.12, 0, -spread);
            rig.rightArm.rotation.set(-0.35 - wobble * 0.12, 0, spread);
            rig.leftLeg.rotation.set(0.28 + wobble * 0.1, 0, -0.12);
            rig.rightLeg.rotation.set(0.28 - wobble * 0.1, 0, 0.12);
            rig.body.position.y = 0;
            rig.body.rotation.set(0.06 + wobble * 0.035, 0, wobble * 0.03);
            rig.head.rotation.set(-0.1, 0, wobble * 0.05);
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
          const swing = walking ? Math.sin(agent.animT * 2.6) * 0.62 : 0;
          rig.leftLeg.rotation.set(swing, 0, 0);
          rig.rightLeg.rotation.set(-swing, 0, 0);
          rig.leftArm.rotation.set(-swing * 0.85, 0, 0);
          rig.rightArm.rotation.set(swing * 0.85, 0, 0);
          rig.body.position.y = walking
            ? Math.abs(Math.sin(agent.animT * 2.6)) * 0.035
            : reduceMotion
              ? 0
              : Math.sin(time * 0.0018 + agent.x) * 0.01;
          rig.body.rotation.set(0, 0, 0);
          rig.head.rotation.set(
            agent.state === "chat" && !reduceMotion
              ? Math.sin(time * 0.006 + agent.x) * 0.08
              : 0,
            0,
            0,
          );
        }
      }

      // Hover ring.
      const hoveredId = hoverRef.current;
      if (hoveredId) {
        const hovered = agents.find((a) => a.person.id === hoveredId);
        if (hovered && canGrab(hovered)) world.placeHover(hovered.x, hovered.y, true);
        else world.placeHover(0, 0, false);
      } else {
        world.placeHover(0, 0, false);
      }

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
    };
  }, []);

  // Load visitor chibis from the database and add them to the live crowd.
  // The host is already in the space; visitors join as soon as they arrive.
  useEffect(() => {
    let cancelled = false;

    const loadRoster = async () => {
      try {
        const response = await fetch("/api/people", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as PeopleResponse;
        if (cancelled) return;

        const world = worldRef.current;
        const agents = agentsRef.current;
        if (world) {
          for (const person of data.people) {
            if (agents.some((agent) => agent.person.id === person.id)) continue;
            const agent = spawnAgent(agents, person);
            const rig = world.addCharacter(person.id, lookForPerson(person));
            rig.group.position.set(agent.x, 0, agent.y);
            rig.group.quaternion.setFromAxisAngle(UP, agent.angle);
            rigsRef.current.set(person.id, rig);
            world.placeShadow(person.id, agent.x, agent.y, 0);
          }
        }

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

  // Esc leaves the space (but only when no profile or creator is open).
  useEffect(() => {
    if (!onExit) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || selected || creator) return;
      onExit();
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
    // look (the gender toggle can change hair and accessories).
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
    const nextId = agent && canGrab(agent) ? agent.person.id : null;
    if (nextId === hoverRef.current) return;
    hoverRef.current = nextId;
    setHoverPerson(nextId && agent ? agent.person : null);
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
    if (agent && canGrab(agent)) setSelected(agent.person);
  };

  const handlePointerLeave = () => {
    if (dragRef.current?.dragging) return;
    hoverRef.current = null;
    setHoverPerson(null);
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
  const createLabel = !rosterLoaded
    ? "Loading visitors…"
    : mine
      ? "Your chibi"
      : registrationOpen
        ? "Create your chibi"
        : full
          ? "Space is full"
          : "Registration unavailable";
  const createDisabled = !rosterLoaded || (!mine && !registrationOpen);
  const createTitle = !rosterLoaded
    ? "Loading visitor chibis…"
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

  return (
    <div
      className="relative h-full w-full overflow-hidden font-sans"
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
              : hoverPerson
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

      {/* Minimal full-screen header */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-end gap-3 p-3 sm:p-5">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleCreateClick}
            disabled={createDisabled}
            title={createTitle}
            className="flex items-center gap-2 rounded-full border border-white/20 bg-white/90 px-3.5 py-2 text-xs font-semibold text-[#0b0f16] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/10 disabled:text-white/40 disabled:backdrop-blur-md"
          >
            {createLabel}
          </button>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs text-white/80 backdrop-blur-md transition hover:border-white/30 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
            >
              Exit space
              <kbd className="rounded border border-white/15 bg-black/30 px-1.5 py-0.5 font-sans text-[10px] text-white/50">
                Esc
              </kbd>
            </button>
          )}
        </div>
      </header>

      {/* Hovered character */}
      {hoverPerson && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/10 bg-black/50 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md sm:top-20">
          {hoverPerson.name}
        </div>
      )}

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
