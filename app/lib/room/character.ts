// Procedural chibi characters with a gacha-lobby feel. Everything is built
// from a handful of shared primitives, so a seed always produces the same
// little person: pastel hair, fantasy outfit, and a bright rim light.

import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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
const HALO = new THREE.TorusGeometry(0.26, 0.028, 8, 32);

/** Geometry reused by every character; never dispose these individually. */
export const SHARED_GEOMETRIES = new Set<THREE.BufferGeometry>([
  BOX,
  SPHERE,
  CONE,
  OCTA,
  HALO,
]);

/** Fixed accent colours shared by every look (vertex colours supply the hue). */
const GOLD = "#f7c948";
const GLOW_GOLD = "#ffe9a8";
const DARK = "#231a2e";
const WHITE = "#ffffff";
const BLUSH = "#ff9aa8";

type SurfaceKind = "matte" | "gold" | "glow" | "eye" | "metal" | "water";

// Vertex-coloured materials shared by every chibi in the room. One material
// per surface finish keeps draw calls and material uploads low while each
// character still carries its own palette in its merged geometry's colours.
const MATTE = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.8,
  metalness: 0.02,
});
const GOLD_MAT = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.3,
  metalness: 0.55,
  emissive: "#4a3000",
  emissiveIntensity: 0.35,
});
const GLOW_MAT = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.4,
  metalness: 0.02,
  emissive: "#ffcf5c",
  emissiveIntensity: 1.1,
});
const METAL_MAT = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.34,
  metalness: 0.42,
});
const WATER_MAT = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.16,
  metalness: 0.04,
  emissive: "#2ea6e4",
  emissiveIntensity: 0.55,
  transparent: true,
  opacity: 0.82,
});

/** Materials owned by the module and reused by every rig; never dispose. */
export const SHARED_MATERIALS = new Set<THREE.Material>([
  MATTE,
  GOLD_MAT,
  GLOW_MAT,
  METAL_MAT,
  WATER_MAT,
]);

const eyeMaterials = new Map<string, THREE.MeshStandardMaterial>();

/** One shared emissive eye material per eye colour (the look sets the hue). */
function eyeMaterial(color: string) {
  let mat = eyeMaterials.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: color,
      emissiveIntensity: 0.32,
      roughness: 0.32,
      metalness: 0.02,
    });
    eyeMaterials.set(color, mat);
    SHARED_MATERIALS.add(mat);
  }
  return mat;
}

function materialFor(kind: SurfaceKind, eyeMat: THREE.Material): THREE.Material {
  switch (kind) {
    case "gold":
      return GOLD_MAT;
    case "glow":
      return GLOW_MAT;
    case "metal":
      return METAL_MAT;
    case "water":
      return WATER_MAT;
    case "eye":
      return eyeMat;
    default:
      return MATTE;
  }
}

interface ShapeOptions {
  cast?: boolean;
  kind?: SurfaceKind;
  rx?: number;
  ry?: number;
  rz?: number;
}

interface Part {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  color: THREE.Color;
  kind: SurfaceKind;
  castShadow: boolean;
}

/**
 * Collects one animated group's static pieces and bakes them into as few
 * merged meshes as possible (one per surface finish). Pieces inside a group —
 * head, torso, each arm, each leg, each carried prop — never move relative to
 * one another, so they can safely share a mesh. Each character's palette is
 * stored as vertex colours in its own merged geometry.
 */
class ShapeSet {
  private parts: Part[] = [];

  add(
    geometry: THREE.BufferGeometry,
    color: string,
    kind: SurfaceKind,
    scale: [number, number, number],
    position: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
    cast = false,
  ) {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...scale),
    );
    this.parts.push({
      geometry,
      matrix,
      color: new THREE.Color(color),
      kind,
      castShadow: cast,
    });
  }

  box(
    w: number,
    h: number,
    d: number,
    color: string,
    x = 0,
    y = 0,
    z = 0,
    opts: ShapeOptions = {},
  ) {
    this.add(
      BOX,
      color,
      opts.kind ?? "matte",
      [w, h, d],
      [x, y, z],
      [opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0],
      opts.cast ?? false,
    );
  }

  blob(
    w: number,
    h: number,
    d: number,
    color: string,
    x = 0,
    y = 0,
    z = 0,
    opts: ShapeOptions = {},
  ) {
    this.add(
      SPHERE,
      color,
      opts.kind ?? "matte",
      [w, h, d],
      [x, y, z],
      [opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0],
      opts.cast ?? false,
    );
  }

  cone(
    radius: number,
    height: number,
    color: string,
    x = 0,
    y = 0,
    z = 0,
    opts: ShapeOptions = {},
  ) {
    this.add(
      CONE,
      color,
      opts.kind ?? "matte",
      [radius * 2, height, radius * 2],
      [x, y, z],
      [opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0],
      opts.cast ?? false,
    );
  }

  /** Bake all collected pieces into merged, vertex-coloured meshes. */
  build(target: THREE.Object3D, eyeMat: THREE.Material) {
    const buckets = new Map<SurfaceKind, Part[]>();
    for (const part of this.parts) {
      const list = buckets.get(part.kind);
      if (list) list.push(part);
      else buckets.set(part.kind, [part]);
    }
    for (const [kind, parts] of buckets) {
      const geometries: THREE.BufferGeometry[] = [];
      let castShadow = false;
      for (const part of parts) {
        castShadow ||= part.castShadow;
        // Merging needs matching attribute layouts; everything is flattened
        // to non-indexed position/normal/uv/color buffers.
        const geometry = part.geometry.index
          ? part.geometry.toNonIndexed()
          : part.geometry.clone();
        geometry.applyMatrix4(part.matrix);
        const count = geometry.getAttribute("position").count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i += 1) {
          colors[i * 3] = part.color.r;
          colors[i * 3 + 1] = part.color.g;
          colors[i * 3 + 2] = part.color.b;
        }
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        geometries.push(geometry);
      }
      const merged = mergeGeometries(geometries, false);
      for (const geometry of geometries) geometry.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, materialFor(kind, eyeMat));
      mesh.castShadow = castShadow;
      target.add(mesh);
    }
  }
}

export function buildCharacter(look: Look): CharacterRig {
  const eyeMat = eyeMaterial(look.eye);
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  // Legs: short chibi proportions with fantasy boots.
  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(0.15 * side, 0.72, 0);
    const parts = new ShapeSet();
    parts.box(0.2, 0.54, 0.22, look.pants, 0, -0.27, 0, { cast: true });
    parts.box(0.24, 0.06, 0.26, GOLD, 0, -0.46, 0, { kind: "gold" });
    parts.box(0.23, 0.14, 0.32, look.shoe, 0, -0.58, 0.04, { cast: true });
    parts.build(leg, eyeMat);
    body.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Torso, belt and flared skirt.
  const torsoParts = new ShapeSet();
  torsoParts.box(0.54, 0.6, 0.34, look.outfit, 0, 1.02, 0, { cast: true });
  torsoParts.box(0.56, 0.07, 0.36, GOLD, 0, 0.77, 0, { kind: "gold" });
  torsoParts.box(0.64, 0.22, 0.46, look.accent, 0, 0.7, 0, { cast: true });
  torsoParts.box(0.34, 0.08, 0.36, look.accent, 0, 1.3, 0);
  torsoParts.box(0.12, 0.12, 0.02, GOLD, 0, 1.06, 0.18, {
    kind: "gold",
    rz: Math.PI / 4,
  });

  // Cape for the extra fantasy flavour.
  if (look.cape) {
    torsoParts.box(0.66, 0.8, 0.06, look.accent, 0, 0.92, -0.25, {
      cast: true,
      rx: -0.06,
    });
    torsoParts.box(0.12, 0.1, 0.1, GOLD, 0, 1.28, -0.1, { kind: "gold" });
  }

  // Little neck joining head and torso.
  torsoParts.box(0.14, 0.1, 0.14, look.skin, 0, 1.34, 0);
  torsoParts.build(body, eyeMat);

  // Arms with gold cuffs.
  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(0.35 * side, 1.24, 0);
    const parts = new ShapeSet();
    parts.box(0.15, 0.5, 0.18, look.outfit, 0, -0.25, 0, { cast: true });
    parts.box(0.17, 0.06, 0.19, GOLD, 0, -0.46, 0, { kind: "gold" });
    parts.box(0.15, 0.13, 0.17, look.skin, 0, -0.54, 0, { cast: true });
    parts.build(arm, eyeMat);
    body.add(arm);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Head: oversized, gacha-style.
  const head = new THREE.Group();
  head.position.set(0, 1.4, 0);
  body.add(head);
  const headParts = new ShapeSet();

  headParts.box(0.62, 0.56, 0.54, look.skin, 0, 0.3, 0, { cast: true });
  headParts.box(0.05, 0.14, 0.12, look.skin, -0.33, 0.28, 0);
  headParts.box(0.05, 0.14, 0.12, look.skin, 0.33, 0.28, 0);

  // Big anime eyes.
  for (const side of [-1, 1]) {
    headParts.box(0.15, 0.18, 0.02, WHITE, 0.145 * side, 0.3, 0.275);
    headParts.box(0.1, 0.14, 0.02, look.eye, 0.145 * side, 0.29, 0.285, {
      kind: "eye",
    });
    headParts.box(0.035, 0.05, 0.02, WHITE, 0.12 * side, 0.335, 0.295);
    headParts.box(0.16, 0.03, 0.02, DARK, 0.145 * side, 0.385, 0.278);
  }
  headParts.box(0.06, 0.025, 0.02, DARK, 0, 0.16, 0.276);
  headParts.box(0.09, 0.035, 0.01, BLUSH, -0.22, 0.19, 0.273);
  headParts.box(0.09, 0.035, 0.01, BLUSH, 0.22, 0.19, 0.273);

  // Hair base.
  headParts.box(0.68, 0.18, 0.6, look.hair, 0, 0.61, -0.01, { cast: true });
  headParts.box(0.66, 0.5, 0.12, look.hair, 0, 0.34, -0.29, { cast: true });
  headParts.box(0.68, 0.15, 0.14, look.hair, 0, 0.5, 0.25);
  headParts.box(0.08, 0.36, 0.5, look.hair, -0.34, 0.3, -0.02);
  headParts.box(0.08, 0.36, 0.5, look.hair, 0.34, 0.3, -0.02);

  switch (look.hairStyle) {
    case 0:
      // Twin tails.
      for (const side of [-1, 1]) {
        headParts.box(0.14, 0.72, 0.16, look.hair, 0.42 * side, 0.02, -0.08, {
          cast: true,
        });
        headParts.box(0.18, 0.08, 0.2, look.accent, 0.4 * side, 0.4, -0.08);
      }
      break;
    case 1:
      // High ponytail.
      headParts.box(0.18, 0.6, 0.18, look.hair, 0, 0.72, -0.32, {
        cast: true,
        rx: -0.35,
      });
      headParts.box(0.16, 0.1, 0.16, look.accent, 0, 0.6, -0.24);
      break;
    case 2:
      // Thick bob.
      for (const side of [-1, 1]) {
        headParts.box(0.12, 0.34, 0.44, look.hair, 0.33 * side, 0.16, -0.04);
      }
      break;
    case 3:
      // Spiky crown of hair.
      for (const [x, z, rz] of [
        [-0.22, 0.02, 0.5],
        [0.02, -0.06, 0.05],
        [0.24, 0.03, -0.5],
      ] as const) {
        headParts.cone(0.1, 0.3, look.hair, x, 0.72, z, { rz });
      }
      break;
    case 4:
      // Long straight hair.
      headParts.box(0.54, 0.72, 0.14, look.hair, 0, 0.08, -0.32, {
        cast: true,
      });
      break;
    case 5:
      // Space buns.
      for (const side of [-1, 1]) {
        headParts.blob(0.26, 0.26, 0.26, look.hair, 0.28 * side, 0.68, -0.06, {
          cast: true,
        });
        headParts.box(0.1, 0.05, 0.1, look.accent, 0.28 * side, 0.56, -0.06);
      }
      break;
    default:
      // Side braid.
      for (let i = 0; i < 4; i += 1) {
        headParts.blob(0.15, 0.15, 0.15, look.hair, 0.42, 0.38 - i * 0.17, -0.06);
      }
      break;
  }

  switch (look.accessory) {
    case 1:
      // Floating halo.
      headParts.add(HALO, GLOW_GOLD, "glow", [1, 1, 1], [0, 0.92, 0], [
        Math.PI / 2,
        0,
        0,
      ]);
      break;
    case 2:
      // Cat ears.
      for (const side of [-1, 1]) {
        headParts.cone(0.11, 0.22, look.hair, 0.2 * side, 0.74, -0.02, {
          rz: -0.16 * side,
        });
      }
      break;
    case 3:
      // Headphones.
      headParts.box(0.64, 0.06, 0.1, look.accent, 0, 0.68, 0);
      headParts.box(0.12, 0.22, 0.22, look.accent, -0.37, 0.32, 0, {
        cast: true,
      });
      headParts.box(0.12, 0.22, 0.22, look.accent, 0.37, 0.32, 0, {
        cast: true,
      });
      break;
    case 4:
      // Ribbon bow.
      headParts.box(0.2, 0.13, 0.08, look.accent, -0.13, 0.7, 0.16, {
        rz: 0.45,
      });
      headParts.box(0.2, 0.13, 0.08, look.accent, 0.13, 0.7, 0.16, {
        rz: -0.45,
      });
      headParts.box(0.08, 0.1, 0.1, GOLD, 0, 0.7, 0.18, { kind: "gold" });
      break;
    case 5:
      // Little crown.
      for (const [x, h] of [
        [-0.16, 0.16],
        [0, 0.24],
        [0.16, 0.16],
      ] as const) {
        headParts.cone(0.055, h, GOLD, x, 0.74, 0, { kind: "gold" });
      }
      break;
    case 6:
      // Star pin.
      headParts.add(OCTA, GLOW_GOLD, "glow", [0.07, 0.07, 0.07], [0.26, 0.64, 0.2]);
      break;
    default:
      break;
  }
  headParts.build(head, eyeMat);

  // A little takeaway cup for coffee runs, hidden until it's picked up.
  const cup = new THREE.Group();
  const cupParts = new ShapeSet();
  cupParts.box(0.17, 0.2, 0.17, "#f7f3ea", 0, 0.1, 0, { cast: true });
  cupParts.box(0.176, 0.07, 0.176, "#b23a34", 0, 0.1, 0, { cast: true });
  cupParts.box(0.15, 0.018, 0.15, "#3a2215", 0, 0.204, 0);
  cupParts.box(0.05, 0.09, 0.03, "#f7f3ea", 0.1, 0.11, 0, { cast: true });
  cupParts.build(cup, eyeMat);
  // Rides at the hand and counter-rotates the carrying pose so it stays upright.
  cup.position.set(0, -0.58, 0.02);
  cup.rotation.x = 1.05;
  cup.visible = false;
  rightArm.add(cup);

  // A chunky sky-blue watering can for plant-care trips.
  const can = new THREE.Group();
  const canParts = new ShapeSet();
  const canBlue = "#58c4f2";
  const canDeep = "#2f82b4";
  const canLight = "#a8e6ff";
  // Body, decorative band and rolled top rim.
  canParts.box(0.25, 0.24, 0.27, canBlue, 0, 0.12, 0, {
    cast: true,
    kind: "metal",
  });
  canParts.box(0.26, 0.055, 0.28, canLight, 0, 0.085, 0, {
    cast: true,
    kind: "metal",
  });
  canParts.box(0.29, 0.04, 0.31, canDeep, 0, 0.255, 0, {
    cast: true,
    kind: "metal",
  });
  // Top carry handle loop.
  canParts.box(0.045, 0.17, 0.05, canDeep, -0.09, 0.35, -0.03, {
    cast: true,
    kind: "metal",
  });
  canParts.box(0.045, 0.17, 0.05, canDeep, 0.09, 0.35, -0.03, {
    cast: true,
    kind: "metal",
  });
  canParts.box(0.23, 0.05, 0.05, canDeep, 0, 0.44, -0.03, {
    cast: true,
    kind: "metal",
  });
  // Long spout rising forward to a wide rose head.
  canParts.box(0.07, 0.07, 0.36, canBlue, 0.04, 0.2, 0.235, {
    cast: true,
    kind: "metal",
    rx: -0.34,
  });
  canParts.box(0.16, 0.045, 0.085, canLight, 0.04, 0.3, 0.395, {
    cast: true,
    kind: "metal",
    rx: -0.34,
  });
  canParts.box(0.11, 0.055, 0.03, canDeep, 0.04, 0.3, 0.445, {
    cast: true,
    kind: "metal",
  });
  canParts.build(can, eyeMat);
  // Falling water stream, shown only while watering.
  const canWater = new THREE.Group();
  const waterParts = new ShapeSet();
  const drops: [number, number, number, number][] = [
    [0.04, 0.29, 0.48, 0.055],
    [0.04, 0.21, 0.535, 0.048],
    [0.04, 0.12, 0.58, 0.052],
    [0.04, 0.03, 0.615, 0.042],
  ];
  for (const [x, y, z, size] of drops) {
    waterParts.box(size, size, size, "#8fe6ff", x, y, z, { kind: "water" });
  }
  waterParts.build(canWater, eyeMat);
  canWater.visible = false;
  can.add(canWater);
  // Rides at the hand like the cup; counter-rotates the carry pose.
  can.position.set(0, -0.58, 0.04);
  can.rotation.x = 1.05;
  can.visible = false;
  rightArm.add(can);

  // Small soda can for sipping a drink collected from the vending machine.
  const soda = new THREE.Group();
  const sodaParts = new ShapeSet();
  sodaParts.box(0.125, 0.22, 0.125, "#2ec4b6", 0, 0.11, 0, {
    cast: true,
    kind: "metal",
  });
  sodaParts.box(0.13, 0.08, 0.13, "#f7f3ea", 0, 0.11, 0, {
    cast: true,
    kind: "metal",
  });
  sodaParts.box(0.132, 0.026, 0.132, "#ff6b8a", 0, 0.11, 0, {
    cast: true,
    kind: "metal",
  });
  sodaParts.box(0.134, 0.022, 0.134, "#cfd8df", 0, 0.22, 0, {
    cast: true,
    kind: "metal",
  });
  sodaParts.box(0.134, 0.022, 0.134, "#cfd8df", 0, 0.0, 0, {
    cast: true,
    kind: "metal",
  });
  sodaParts.build(soda, eyeMat);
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

  // Flailing in the air: broad samples across the (flail, spread) range.
  // A sparser grid keeps the hull accurate while making lazy hull builds on
  // first grab cheap (the old 5 x 17 grid was ~4x heavier).
  for (const spread of [0.45, 0.725, 1]) {
    for (const flail of [-1, -0.5, 0, 0.5, 1]) {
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
    if (Array.isArray(material)) {
      material.forEach((item) => {
        if (!SHARED_MATERIALS.has(item)) item.dispose();
      });
    } else if (!SHARED_MATERIALS.has(material)) {
      material.dispose();
    }
  });

  supportCache.set(key, points);
  return points;
}
