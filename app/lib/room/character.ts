// Procedural chibi characters with a gacha-lobby feel. Everything is built
// from a handful of shared primitives, so a seed always produces the same
// little person: pastel hair, fantasy outfit, and a bright rim light.

import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import type { SupportPoint } from "./metrics";
import type { Look } from "./look";

export type { Look } from "./look";

export interface CharacterRig {
  group: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  /** Takeaway cup held on a coffee run; hidden until picked up. */
  cup: THREE.Group;
  /** Watering can held on a plant-watering trip; hidden until assigned. */
  can: THREE.Group;
  /** Brief blue water stream shown while pouring from the can. */
  canWater: THREE.Group;
  /** Soda can held while sipping a drink collected from the vending machine. */
  soda: THREE.Group;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPHERE = new THREE.SphereGeometry(0.5, 16, 12);
const CONE = new THREE.ConeGeometry(0.5, 1, 6);
const OCTA = new THREE.OctahedronGeometry(1);

/** Geometry reused by every character; never dispose these individually. */
export const SHARED_GEOMETRIES = new Set<THREE.BufferGeometry>([
  BOX,
  SPHERE,
  CONE,
  OCTA,
]);

function material(
  color: string,
  options: THREE.MeshStandardMaterialParameters = {},
) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.78,
    metalness: 0.02,
    ...options,
  });
}

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = false,
) {
  const mesh = new THREE.Mesh(BOX, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  return mesh;
}

function blob(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = false,
) {
  const mesh = new THREE.Mesh(SPHERE, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  return mesh;
}

function cone(
  radius: number,
  height: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = false,
) {
  const mesh = new THREE.Mesh(CONE, mat);
  mesh.scale.set(radius * 2, height, radius * 2);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  return mesh;
}

export function buildCharacter(look: Look): CharacterRig {
  const skin = material(look.skin, { roughness: 0.9 });
  const hair = material(look.hair, { roughness: 0.66 });
  const outfit = material(look.outfit);
  const accent = material(look.accent);
  const pants = material(look.pants);
  const shoe = material(look.shoe, { roughness: 0.55 });
  const eye = material(look.eye, {
    emissive: look.eye,
    emissiveIntensity: 0.32,
    roughness: 0.32,
  });
  const dark = material("#231a2e", { roughness: 0.5 });
  const white = material("#ffffff", { roughness: 0.45 });
  const blush = material("#ff9aa8", { roughness: 0.9 });
  const gold = material("#f7c948", {
    metalness: 0.55,
    roughness: 0.3,
    emissive: "#4a3000",
    emissiveIntensity: 0.35,
  });
  const glowGold = material("#ffe9a8", {
    emissive: "#ffcf5c",
    emissiveIntensity: 1.1,
    roughness: 0.4,
  });

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  // Legs: short chibi proportions with fantasy boots.
  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(0.15 * side, 0.72, 0);
    leg.add(box(0.2, 0.54, 0.22, pants, 0, -0.27, 0, true));
    leg.add(box(0.24, 0.06, 0.26, gold, 0, -0.46, 0));
    leg.add(box(0.23, 0.14, 0.32, shoe, 0, -0.58, 0.04, true));
    body.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Torso, belt and flared skirt.
  body.add(box(0.54, 0.6, 0.34, outfit, 0, 1.02, 0, true));
  body.add(box(0.56, 0.07, 0.36, gold, 0, 0.77, 0));
  body.add(box(0.64, 0.22, 0.46, accent, 0, 0.7, 0, true));
  body.add(box(0.34, 0.08, 0.36, accent, 0, 1.3, 0));
  const emblem = box(0.12, 0.12, 0.02, gold, 0, 1.06, 0.18);
  emblem.rotation.z = Math.PI / 4;
  body.add(emblem);

  // Cape for the extra fantasy flavour.
  if (look.cape) {
    const cape = box(0.66, 0.8, 0.06, accent, 0, 0.92, -0.25, true);
    cape.rotation.x = -0.06;
    body.add(cape);
    body.add(box(0.12, 0.1, 0.1, gold, 0, 1.28, -0.1));
  }

  // Arms with gold cuffs.
  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(0.35 * side, 1.24, 0);
    arm.add(box(0.15, 0.5, 0.18, outfit, 0, -0.25, 0, true));
    arm.add(box(0.17, 0.06, 0.19, gold, 0, -0.46, 0));
    arm.add(box(0.15, 0.13, 0.17, skin, 0, -0.54, 0, true));
    body.add(arm);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Head: oversized, gacha-style.
  body.add(box(0.14, 0.1, 0.14, skin, 0, 1.34, 0));
  const head = new THREE.Group();
  head.position.set(0, 1.4, 0);
  body.add(head);

  head.add(box(0.62, 0.56, 0.54, skin, 0, 0.3, 0, true));
  head.add(box(0.05, 0.14, 0.12, skin, -0.33, 0.28, 0));
  head.add(box(0.05, 0.14, 0.12, skin, 0.33, 0.28, 0));

  // Big anime eyes.
  for (const side of [-1, 1]) {
    head.add(box(0.15, 0.18, 0.02, white, 0.145 * side, 0.3, 0.275));
    head.add(box(0.1, 0.14, 0.02, eye, 0.145 * side, 0.29, 0.285));
    head.add(box(0.035, 0.05, 0.02, white, 0.12 * side, 0.335, 0.295));
    head.add(box(0.16, 0.03, 0.02, dark, 0.145 * side, 0.385, 0.278));
  }
  head.add(box(0.06, 0.025, 0.02, dark, 0, 0.16, 0.276));
  head.add(box(0.09, 0.035, 0.01, blush, -0.22, 0.19, 0.273));
  head.add(box(0.09, 0.035, 0.01, blush, 0.22, 0.19, 0.273));

  // Hair base.
  head.add(box(0.68, 0.18, 0.6, hair, 0, 0.61, -0.01, true));
  head.add(box(0.66, 0.5, 0.12, hair, 0, 0.34, -0.29, true));
  head.add(box(0.68, 0.15, 0.14, hair, 0, 0.5, 0.25));
  head.add(box(0.08, 0.36, 0.5, hair, -0.34, 0.3, -0.02));
  head.add(box(0.08, 0.36, 0.5, hair, 0.34, 0.3, -0.02));

  switch (look.hairStyle) {
    case 0:
      // Twin tails.
      for (const side of [-1, 1]) {
        head.add(box(0.14, 0.72, 0.16, hair, 0.42 * side, 0.02, -0.08, true));
        head.add(box(0.18, 0.08, 0.2, accent, 0.4 * side, 0.4, -0.08));
      }
      break;
    case 1: {
      // High ponytail.
      const tail = box(0.18, 0.6, 0.18, hair, 0, 0.72, -0.32, true);
      tail.rotation.x = -0.35;
      head.add(tail);
      head.add(box(0.16, 0.1, 0.16, accent, 0, 0.6, -0.24));
      break;
    }
    case 2:
      // Thick bob.
      for (const side of [-1, 1]) {
        head.add(box(0.12, 0.34, 0.44, hair, 0.33 * side, 0.16, -0.04));
      }
      break;
    case 3:
      // Spiky crown of hair.
      for (const [x, z, rz] of [
        [-0.22, 0.02, 0.5],
        [0.02, -0.06, 0.05],
        [0.24, 0.03, -0.5],
      ] as const) {
        const spike = cone(0.1, 0.3, hair, x, 0.72, z);
        spike.rotation.z = rz;
        head.add(spike);
      }
      break;
    case 4:
      // Long straight hair.
      head.add(box(0.54, 0.72, 0.14, hair, 0, 0.08, -0.32, true));
      break;
    case 5:
      // Space buns.
      for (const side of [-1, 1]) {
        head.add(blob(0.26, 0.26, 0.26, hair, 0.28 * side, 0.68, -0.06, true));
        head.add(box(0.1, 0.05, 0.1, accent, 0.28 * side, 0.56, -0.06));
      }
      break;
    default:
      // Side braid.
      for (let i = 0; i < 4; i += 1) {
        head.add(blob(0.15, 0.15, 0.15, hair, 0.42, 0.38 - i * 0.17, -0.06));
      }
      break;
  }

  switch (look.accessory) {
    case 1: {
      // Floating halo.
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.26, 0.028, 8, 32),
        glowGold,
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, 0.92, 0);
      head.add(halo);
      break;
    }
    case 2:
      // Cat ears.
      for (const side of [-1, 1]) {
        const ear = cone(0.11, 0.22, hair, 0.2 * side, 0.74, -0.02);
        ear.rotation.z = -0.16 * side;
        head.add(ear);
      }
      break;
    case 3:
      // Headphones.
      head.add(box(0.64, 0.06, 0.1, accent, 0, 0.68, 0));
      head.add(box(0.12, 0.22, 0.22, accent, -0.37, 0.32, 0, true));
      head.add(box(0.12, 0.22, 0.22, accent, 0.37, 0.32, 0, true));
      break;
    case 4: {
      // Ribbon bow.
      const left = box(0.2, 0.13, 0.08, accent, -0.13, 0.7, 0.16);
      left.rotation.z = 0.45;
      head.add(left);
      const right = box(0.2, 0.13, 0.08, accent, 0.13, 0.7, 0.16);
      right.rotation.z = -0.45;
      head.add(right);
      head.add(box(0.08, 0.1, 0.1, gold, 0, 0.7, 0.18));
      break;
    }
    case 5:
      // Little crown.
      for (const [x, h] of [
        [-0.16, 0.16],
        [0, 0.24],
        [0.16, 0.16],
      ] as const) {
        head.add(cone(0.055, h, gold, x, 0.74, 0));
      }
      break;
    case 6: {
      // Star pin.
      const star = new THREE.Mesh(OCTA, glowGold);
      star.scale.setScalar(0.07);
      star.position.set(0.26, 0.64, 0.2);
      head.add(star);
      break;
    }
    default:
      break;
  }

  // A little takeaway cup for coffee runs, hidden until it's picked up.
  const cup = new THREE.Group();
  const cupPaper = material("#f7f3ea", { roughness: 0.55 });
  const cupSleeve = material("#b23a34", { roughness: 0.65 });
  const cupCoffee = material("#3a2215", { roughness: 0.7 });
  cup.add(box(0.17, 0.2, 0.17, cupPaper, 0, 0.1, 0, true));
  cup.add(box(0.176, 0.07, 0.176, cupSleeve, 0, 0.1, 0, true));
  cup.add(box(0.15, 0.018, 0.15, cupCoffee, 0, 0.204, 0));
  cup.add(box(0.05, 0.09, 0.03, cupPaper, 0.1, 0.11, 0, true));
  // Rides at the hand and counter-rotates the carrying pose so it stays upright.
  cup.position.set(0, -0.58, 0.02);
  cup.rotation.x = 1.05;
  cup.visible = false;
  rightArm.add(cup);

  // A chunky sky-blue watering can for plant-care trips.
  const can = new THREE.Group();
  const canBlue = material("#58c4f2", { roughness: 0.34, metalness: 0.42 });
  const canDeep = material("#2f82b4", { roughness: 0.4, metalness: 0.36 });
  const canLight = material("#a8e6ff", { roughness: 0.28, metalness: 0.24 });
  const waterMat = material("#8fe6ff", {
    roughness: 0.16,
    metalness: 0.04,
    emissive: "#2ea6e4",
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.82,
  });
  // Body, decorative band and rolled top rim.
  can.add(box(0.25, 0.24, 0.27, canBlue, 0, 0.12, 0, true));
  can.add(box(0.26, 0.055, 0.28, canLight, 0, 0.085, 0, true));
  can.add(box(0.29, 0.04, 0.31, canDeep, 0, 0.255, 0, true));
  // Top carry handle loop.
  can.add(box(0.045, 0.17, 0.05, canDeep, -0.09, 0.35, -0.03, true));
  can.add(box(0.045, 0.17, 0.05, canDeep, 0.09, 0.35, -0.03, true));
  can.add(box(0.23, 0.05, 0.05, canDeep, 0, 0.44, -0.03, true));
  // Long spout rising forward to a wide rose head.
  const spout = box(0.07, 0.07, 0.36, canBlue, 0.04, 0.2, 0.235, true);
  spout.rotation.x = -0.34;
  can.add(spout);
  const rose = box(0.16, 0.045, 0.085, canLight, 0.04, 0.3, 0.395, true);
  rose.rotation.x = -0.34;
  can.add(rose);
  can.add(box(0.11, 0.055, 0.03, canDeep, 0.04, 0.3, 0.445, true));
  // Falling water stream, shown only while watering.
  const canWater = new THREE.Group();
  const drops: [number, number, number, number][] = [
    [0.04, 0.29, 0.48, 0.055],
    [0.04, 0.21, 0.535, 0.048],
    [0.04, 0.12, 0.58, 0.052],
    [0.04, 0.03, 0.615, 0.042],
  ];
  for (const [x, y, z, size] of drops) {
    canWater.add(box(size, size, size, waterMat, x, y, z));
  }
  canWater.visible = false;
  can.add(canWater);
  // Rides at the hand like the cup; counter-rotates the carry pose.
  can.position.set(0, -0.58, 0.04);
  can.rotation.x = 1.05;
  can.visible = false;
  rightArm.add(can);

  // Small soda can for sipping a drink collected from the vending machine.
  const soda = new THREE.Group();
  const sodaTeal = material("#2ec4b6", { roughness: 0.32, metalness: 0.5 });
  const sodaCream = material("#f7f3ea", { roughness: 0.42, metalness: 0.16 });
  const sodaCoral = material("#ff6b8a", { roughness: 0.36, metalness: 0.4 });
  const sodaMetal = material("#cfd8df", { roughness: 0.2, metalness: 0.9 });
  soda.add(box(0.125, 0.22, 0.125, sodaTeal, 0, 0.11, 0, true));
  soda.add(box(0.13, 0.08, 0.13, sodaCream, 0, 0.11, 0, true));
  soda.add(box(0.132, 0.026, 0.132, sodaCoral, 0, 0.11, 0, true));
  soda.add(box(0.134, 0.022, 0.134, sodaMetal, 0, 0.22, 0, true));
  soda.add(box(0.134, 0.022, 0.134, sodaMetal, 0, 0.0, 0, true));
  soda.position.set(0, -0.58, 0.05);
  soda.rotation.x = 1.05;
  soda.visible = false;
  rightArm.add(soda);

  return {
    group,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    cup,
    can,
    canWater,
    soda,
  };
}

interface LimbPose {
  leftArmX: number;
  leftArmZ: number;
  rightArmX: number;
  rightArmZ: number;
  leftLegX: number;
  leftLegZ: number;
  rightLegX: number;
  rightLegZ: number;
  headX: number;
  headZ: number;
}

const NEUTRAL_POSE: LimbPose = {
  leftArmX: 0,
  leftArmZ: 0,
  rightArmX: 0,
  rightArmZ: 0,
  leftLegX: 0,
  leftLegZ: 0,
  rightLegX: 0,
  rightLegZ: 0,
  headX: 0,
  headZ: 0,
};

/**
 * Every limb pose the flight/return animations can show. Taking the convex
 * hull of the mesh in all of these poses gives the physics a floor collision
 * shape that always encloses the visible character, yet stays tight enough
 * that a chibi never visibly floats above the floor or clips into it.
 */
function animationPoses(): LimbPose[] {
  const poses: LimbPose[] = [NEUTRAL_POSE];

  // Walking / trotting home.
  for (const swing of [-1, -0.5, 0, 0.5, 1]) {
    poses.push({
      ...NEUTRAL_POSE,
      leftLegX: swing * 0.62,
      rightLegX: -swing * 0.62,
      leftArmX: -swing * 0.62 * 0.85,
      rightArmX: swing * 0.62 * 0.85,
    });
  }

  // Dazed on the floor before standing up.
  for (const twitch of [-0.05, 0, 0.05]) {
    poses.push({
      ...NEUTRAL_POSE,
      leftArmZ: -0.55 + twitch,
      rightArmZ: 0.55 - twitch,
      leftLegZ: -0.16,
      rightLegZ: 0.16,
      headZ: twitch,
    });
  }

  // Flailing in the air: dense samples across the (flail, spread) range so
  // the hull's chords stay within millimetres of the swinging limbs.
  for (const spread of [0.45, 0.5875, 0.725, 0.8625, 1]) {
    for (let step = -8; step <= 8; step += 1) {
      const flail = step / 8;
      poses.push({
        leftArmX: flail * 0.9 - 0.25,
        leftArmZ: -spread * 0.95,
        rightArmX: -flail * 0.9 - 0.25,
        rightArmZ: spread * 0.95,
        leftLegX: -flail * 0.6 + 0.15,
        leftLegZ: -spread * 0.2,
        rightLegX: flail * 0.6 + 0.15,
        rightLegZ: spread * 0.2,
        headX: -0.08 + flail * 0.08,
        headZ: 0,
      });
    }
  }

  return poses;
}

const ANIMATION_POSES = animationPoses();
const supportCache = new Map<string, SupportPoint[]>();

/**
 * Convex hull vertices of a character over every animated pose, in local
 * feet-origin space. Cached per geometry variant (hair, accessory, cape).
 */
export function supportPointsForLook(look: Look): SupportPoint[] {
  const key = `${look.hairStyle}|${look.accessory}|${look.cape ? 1 : 0}`;
  const cached = supportCache.get(key);
  if (cached) return cached;

  const rig = buildCharacter(look);
  const source: THREE.Vector3[] = [];
  const vertex = new THREE.Vector3();

  rig.group.position.set(0, 0, 0);
  rig.group.rotation.set(0, 0, 0);
  rig.body.position.y = 0;
  rig.body.rotation.set(0, 0, 0);
  rig.group.updateMatrixWorld(true);

  for (const pose of ANIMATION_POSES) {
    rig.leftArm.rotation.set(pose.leftArmX, 0, pose.leftArmZ);
    rig.rightArm.rotation.set(pose.rightArmX, 0, pose.rightArmZ);
    rig.leftLeg.rotation.set(pose.leftLegX, 0, pose.leftLegZ);
    rig.rightLeg.rotation.set(pose.rightLegX, 0, pose.rightLegZ);
    rig.head.rotation.set(pose.headX, 0, pose.headZ);
    rig.group.updateMatrixWorld(true);

    // Hidden props (like the takeaway cup) must not inflate the hull.
    const collectVisible = (object: THREE.Object3D) => {
      if (!object.visible) return;
      if (object instanceof THREE.Mesh) {
        const position = object.geometry.getAttribute("position");
        for (let i = 0; i < position.count; i += 1) {
          vertex
            .fromBufferAttribute(position, i)
            .applyMatrix4(object.matrixWorld);
          source.push(vertex.clone());
        }
      }
      for (const child of object.children) collectVisible(child);
    };
    collectVisible(rig.group);
  }

  const hull = new ConvexGeometry(source);
  const hullPosition = hull.getAttribute("position");
  const seen = new Set<string>();
  const points: SupportPoint[] = [];
  for (let i = 0; i < hullPosition.count; i += 1) {
    const x = hullPosition.getX(i);
    const y = hullPosition.getY(i);
    const z = hullPosition.getZ(i);
    const id = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    points.push({ x, y, z });
  }
  hull.dispose();

  // Free the temporary rig's materials and any non-shared geometry.
  rig.group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (!SHARED_GEOMETRIES.has(object.geometry)) object.geometry.dispose();
    const material = object.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
  });

  supportCache.set(key, points);
  return points;
}
