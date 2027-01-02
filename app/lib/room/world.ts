// Three.js world for the People space: a grey gradient backdrop and a glossy
// grey floor with a procedural grid that reflects the characters and melts
// into the backdrop at its edges.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  buildCharacter,
  SHARED_GEOMETRIES,
  SHARED_MATERIALS,
  type CharacterRig,
} from "./character";
import type { Look } from "./look";
import {
  CHRISTMAS_TREE,
  COFFEE_MACHINE,
  DISCO_FLOOR,
  FLOOR_RADIUS,
  JUKEBOX_TABLE,
  PLANT_ROW,
  PLANT_ROW_POTS,
  VENDING_MACHINE,
} from "./scene";

export interface WorldPalette {
  backdropTop: string;
  backdropMid: string;
  backdropBottom: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  /** Grey base of the floor under the reflection. */
  floorBase: string;
  /** Tint multiplied onto the reflected image. */
  mirror: string;
  reflectivity: number;
  gridColor: string;
  gridOpacity: number;
  /** Distance from centre where the grid starts / finishes fading out. */
  gridStart: number;
  gridEnd: number;
  /** Distance from centre where the floor starts / finishes fading into the backdrop. */
  fadeStart: number;
  fadeEnd: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sun: string;
  sunIntensity: number;
  fill: string;
  fillIntensity: number;
  accent: string;
}

export const LIGHT_PALETTE: WorldPalette = {
  backdropTop: "#263246",
  backdropMid: "#151e2f",
  backdropBottom: "#070b14",
  fog: "#141c2b",
  fogNear: 55,
  fogFar: 130,
  floorBase: "#1b2536",
  mirror: "#dbe6f7",
  reflectivity: 0.48,
  gridColor: "#526b96",
  gridOpacity: 0.45,
  gridStart: 14,
  gridEnd: 30,
  fadeStart: 30,
  fadeEnd: 80,
  hemiSky: "#d9e6ff",
  hemiGround: "#2a3242",
  hemiIntensity: 1.12,
  sun: "#e8f0ff",
  sunIntensity: 2.05,
  fill: "#cfdcff",
  fillIntensity: 0.32,
  accent: "#ffffff",
};

export interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  raycaster: THREE.Raycaster;
  characterGroups: THREE.Group[];
  /** Invisible hit boxes around each potted plant, for click picking. */
  plantPickTargets: THREE.Object3D[];
  /** Invisible hit box around the vending machine, for click picking. */
  vendingPickTargets: THREE.Object3D[];
  /** Invisible hit box around the Christmas tree, for click picking. */
  christmasTreePickTargets: THREE.Object3D[];
  /** Invisible hit boxes around the jukebox table, for click picking. */
  jukeboxPickTargets: THREE.Object3D[];
  width: number;
  height: number;
  /**
   * When true (default), resizing the canvas keeps the camera at a sensible
   * distance. Entrance/zoom animations turn this off while they drive the camera.
   */
  autoFrame: boolean;
  addCharacter(id: string, look: Look): CharacterRig;
  /** Remove a character (and their shadow) from the scene and free its resources. */
  removeCharacter(id: string): void;
  placeHover(x: number, y: number, visible: boolean): void;
  /** Keep a character's ground shadow under them (and smaller when airborne). */
  placeShadow(id: string, x: number, z: number, height: number): void;
  /** Default un-orbited camera pose for the current aspect ratio. */
  defaultView(): { position: THREE.Vector3; target: THREE.Vector3 };
  resize(width: number, height: number): void;
  /** Eject a can from the vending machine; returns its id and landing spot. */
  dispenseCan(): { id: number; floorX: number; floorY: number };
  /** Remove a dispensed can (picked up by a chibi or cleaned up). */
  collectCan(id: number): void;
  /** Light up the translucent 4 x 4 RGB disco floor centered at (x, y). */
  showDanceTile(x: number, y: number, hype: boolean): void;
  /** Hide the currently lit RGB disco floor. */
  hideDanceTile(): void;
  /** Lower the mirror ball over the fixed disco floor, or raise it back up. */
  setDiscoBallLowered(lowered: boolean): void;
  /** Show/hide the Christmas tree's festive bulbs, star and glow. */
  setChristmasLights(on: boolean): void;
  /** Show/hide the distant winter train (tied to snow mode + landing). */
  setArcticTrainVisible(on: boolean): void;
  /** Advance small world props such as falling soda cans. */
  update(dt: number): void;
  render(): void;
  dispose(): void;
}

interface ActiveCan {
  id: number;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  floorX: number;
  floorY: number;
  bounces: number;
  resting: boolean;
}

const CAN_REST_Y = 0.14;
const CAN_START_HEIGHT = 0.62;
const CAN_FLIGHT_TIME = 0.55;
const CAN_GRAVITY = 11.5;

/** Dispose every mesh geometry and material inside a temporary prop group. */
function disposeObjectGroup(group: THREE.Group) {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const material = object.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
  });
}

/** Dispose a character rig's own geometries; shared materials stay alive. */
function disposeRigGroup(group: THREE.Group) {
  group.traverse((object) => {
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
}

/** Vertical grey gradient rendered behind the scene (and seen in the floor). */
function makeBackdropTexture(top: string, mid: string, bottom: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, top);
    gradient.addColorStop(0.45, mid);
    gradient.addColorStop(1, bottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 16, 512);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Glossy floor shader for the Reflector:
 *  - blends the mirrored scene over a grey base,
 *  - draws an anti-aliased 1 m grid with a stronger 4 m grid,
 *  - fades both grid and floor alpha out radially so the floor dissolves
 *    into the scene backdrop at its edges.
 */
const FLOOR_SHADER = {
  name: "GreyGlossFloor",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    baseColor: { value: new THREE.Color() },
    gridColor: { value: new THREE.Color() },
    gridOpacity: { value: 0.4 },
    reflectivity: { value: 0.5 },
    fadeStart: { value: 30 },
    fadeEnd: { value: 80 },
    gridStart: { value: 14 },
    gridEnd: { value: 30 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vLocal;

    #include <common>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vUv = textureMatrix * vec4( position, 1.0 );
      vLocal = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

      #include <logdepthbuf_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform vec3 baseColor;
    uniform vec3 gridColor;
    uniform float gridOpacity;
    uniform float reflectivity;
    uniform float fadeStart;
    uniform float fadeEnd;
    uniform float gridStart;
    uniform float gridEnd;

    varying vec4 vUv;
    varying vec2 vLocal;

    #include <common>
    #include <logdepthbuf_pars_fragment>

    // Anti-aliased line mask for a unit grid at the given scale.
    float gridMask( vec2 p, float width ) {
      vec2 g = abs( fract( p - 0.5 ) - 0.5 ) / ( fwidth( p ) * width );
      return 1.0 - min( min( g.x, g.y ), 1.0 );
    }

    void main() {
      #include <logdepthbuf_fragment>

      vec4 base = texture2DProj( tDiffuse, vUv );
      vec3 reflected = base.rgb * color;
      vec3 col = mix( baseColor, reflected, reflectivity );

      float dist = length( vLocal );

      float minor = gridMask( vLocal, 1.0 ) * 0.5;
      float major = gridMask( vLocal * 0.25, 1.4 );
      float grid = max( minor, major );
      float gridFade = 1.0 - smoothstep( gridStart, gridEnd, dist );
      col = mix( col, gridColor, grid * gridOpacity * gridFade );

      float alpha = 1.0 - smoothstep( fadeStart, fadeEnd, dist );
      gl_FragColor = vec4( col, alpha );

      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

/**
 * Retro espresso machine, built from simple primitives so it matches the
 * chibi toy-box look. Local origin is at floor level, front faces +Z.
 */
function buildCoffeeMachine(): THREE.Group {
  const group = new THREE.Group();

  const cream = new THREE.MeshStandardMaterial({
    color: "#e7decf",
    roughness: 0.55,
    metalness: 0.08,
  });
  const red = new THREE.MeshStandardMaterial({
    color: "#b23a34",
    roughness: 0.42,
    metalness: 0.16,
  });
  const chrome = new THREE.MeshStandardMaterial({
    color: "#d5dbe1",
    roughness: 0.22,
    metalness: 0.9,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: "#9aa3ab",
    roughness: 0.34,
    metalness: 0.82,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: "#23282e",
    roughness: 0.5,
    metalness: 0.35,
  });
  const cup = new THREE.MeshStandardMaterial({
    color: "#f7f3ea",
    roughness: 0.35,
    metalness: 0.02,
  });
  const coffee = new THREE.MeshStandardMaterial({
    color: "#3a2215",
    roughness: 0.6,
    metalness: 0.04,
  });
  const bean = new THREE.MeshStandardMaterial({
    color: "#5a341c",
    roughness: 0.72,
    metalness: 0.04,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: "#d8ecf3",
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const green = new THREE.MeshStandardMaterial({
    color: "#7dffb0",
    roughness: 0.4,
    metalness: 0.1,
    emissive: new THREE.Color("#3bd67a"),
    emissiveIntensity: 1.4,
  });

  const part = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: [number, number, number],
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Kick plate and lower cabinet with a red drawer and chrome handle.
  part(new THREE.BoxGeometry(1.94, 0.1, 1.16), dark, 0, 0.05, 0);
  part(new THREE.BoxGeometry(1.86, 0.86, 1.08), cream, 0, 0.53, -0.02);
  part(new THREE.BoxGeometry(1.56, 0.52, 0.05), red, 0, 0.55, 0.535);
  part(new THREE.BoxGeometry(0.56, 0.07, 0.07), chrome, 0, 0.55, 0.6);
  part(new THREE.BoxGeometry(1.6, 0.035, 0.025), chrome, 0, 0.16, 0.545);

  // Steel countertop with a slotted drip tray at the front.
  part(new THREE.BoxGeometry(1.98, 0.09, 1.3), steel, 0, 0.985, 0.03);
  part(new THREE.BoxGeometry(1.28, 0.025, 0.4), dark, 0, 1.04, 0.44);
  for (let i = -3; i <= 3; i += 1) {
    part(new THREE.BoxGeometry(0.025, 0.035, 0.4), steel, i * 0.17, 1.05, 0.44);
  }

  // Upper housing, chrome trim and the red front panel.
  part(new THREE.BoxGeometry(1.9, 1.0, 0.82), cream, 0, 1.53, -0.2);
  part(new THREE.BoxGeometry(1.95, 0.09, 0.86), chrome, 0, 1.06, -0.2);
  part(new THREE.BoxGeometry(1.34, 0.58, 0.06), red, 0, 1.6, 0.23);
  part(new THREE.BoxGeometry(1.42, 0.06, 0.08), chrome, 0, 1.92, 0.22);
  part(new THREE.BoxGeometry(1.42, 0.06, 0.08), chrome, 0, 1.28, 0.22);

  // Pressure gauge and status light on the right of the front panel.
  part(
    new THREE.CylinderGeometry(0.16, 0.16, 0.06, 24),
    chrome,
    0.46,
    1.68,
    0.28,
    [Math.PI / 2, 0, 0],
  );
  part(
    new THREE.CylinderGeometry(0.115, 0.115, 0.03, 24),
    cup,
    0.46,
    1.68,
    0.31,
    [Math.PI / 2, 0, 0],
  );
  part(new THREE.BoxGeometry(0.022, 0.09, 0.02), dark, 0.48, 1.71, 0.33, [
    0,
    0,
    -0.55,
  ]);
  part(new THREE.SphereGeometry(0.04, 12, 12), green, 0.72, 1.4, 0.27);

  // Vents and a tiny coffee-bean badge on the left of the front panel.
  for (let i = 0; i < 3; i += 1) {
    part(
      new THREE.BoxGeometry(0.26, 0.035, 0.03),
      dark,
      -0.48,
      1.42 + i * 0.1,
      0.265,
    );
  }
  const beanA = part(
    new THREE.SphereGeometry(0.085, 12, 12),
    bean,
    -0.45,
    1.79,
    0.27,
    [0, 0, 0.5],
  );
  beanA.scale.set(1, 1.35, 0.5);
  const beanB = part(
    new THREE.SphereGeometry(0.085, 12, 12),
    bean,
    -0.31,
    1.83,
    0.27,
    [0, 0, -0.45],
  );
  beanB.scale.set(1, 1.35, 0.5);

  // Group head, portafilter and twin spouts over the drip tray.
  part(
    new THREE.CylinderGeometry(0.24, 0.24, 0.14, 24),
    chrome,
    0,
    1.67,
    0.42,
  );
  part(
    new THREE.CylinderGeometry(0.2, 0.22, 0.22, 24),
    chrome,
    0,
    1.53,
    0.42,
  );
  part(
    new THREE.CylinderGeometry(0.2, 0.16, 0.1, 24),
    dark,
    0,
    1.38,
    0.42,
  );
  part(new THREE.BoxGeometry(0.09, 0.08, 0.62), dark, 0, 1.36, 0.74);
  part(
    new THREE.CylinderGeometry(0.025, 0.025, 0.1, 10),
    chrome,
    -0.065,
    1.28,
    0.42,
  );
  part(
    new THREE.CylinderGeometry(0.025, 0.025, 0.1, 10),
    chrome,
    0.065,
    1.28,
    0.42,
  );

  // Steam wand hanging off the left side of the group head.
  part(
    new THREE.CylinderGeometry(0.03, 0.03, 0.6, 12),
    chrome,
    -0.82,
    1.45,
    0.36,
    [0, 0, 0.5],
  );
  part(
    new THREE.CylinderGeometry(0.035, 0.02, 0.1, 12),
    chrome,
    -0.68,
    1.14,
    0.36,
  );

  // Fresh cups waiting on the tray.
  const addCup = (x: number, z: number, scale = 1) => {
    const cupY = 1.07 + 0.08 * scale;
    part(
      new THREE.CylinderGeometry(0.11 * scale, 0.085 * scale, 0.16 * scale, 20),
      cup,
      x,
      cupY,
      z,
    );
    part(
      new THREE.CylinderGeometry(0.093 * scale, 0.093 * scale, 0.014, 20),
      coffee,
      x,
      cupY + 0.08 * scale - 0.004,
      z,
    );
    part(
      new THREE.TorusGeometry(0.055 * scale, 0.018 * scale, 8, 16, Math.PI * 1.4),
      cup,
      x + 0.125 * scale,
      cupY,
      z,
      [0, 0, -Math.PI * 0.7],
    );
  };
  addCup(0, 0.42);
  addCup(-0.66, 0.42, 0.88);
  addCup(0.68, 0.36, 0.88);

  // Cup-warmer tray on top.
  part(new THREE.BoxGeometry(1.86, 0.06, 0.82), chrome, 0, 2.06, -0.2);

  // Bean hopper on the top left: glass cylinder over a bed of beans.
  part(
    new THREE.CylinderGeometry(0.27, 0.23, 0.34, 20),
    bean,
    -0.48,
    2.3,
    -0.22,
  );
  const hopper = part(
    new THREE.CylinderGeometry(0.31, 0.27, 0.56, 24),
    glass,
    -0.48,
    2.38,
    -0.22,
  );
  hopper.renderOrder = 2;
  part(
    new THREE.CylinderGeometry(0.34, 0.34, 0.06, 24),
    chrome,
    -0.48,
    2.69,
    -0.22,
  );
  part(new THREE.SphereGeometry(0.06, 12, 12), dark, -0.48, 2.75, -0.22);

  // Stacks of cups warming on the top right.
  const stackCup = (x: number, y: number, z: number) => {
    part(
      new THREE.CylinderGeometry(0.1, 0.08, 0.15, 18),
      cup,
      x,
      y,
      z,
    );
  };
  stackCup(0.42, 2.17, -0.1);
  stackCup(0.42, 2.31, -0.1);
  stackCup(0.68, 2.17, -0.16);

  return mergePropGroup(group);
}

function propMaterial(
  color: string,
  options: THREE.MeshStandardMaterialParameters = {},
) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.62,
    metalness: 0.08,
    ...options,
  });
}

function addPropPart(
  group: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotation?: [number, number, number],
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// Shared, vertex-coloured prop materials. Static room props bake their colours
// into merged geometry and draw through these few materials, so the mirror
// pass does not re-look-up a shader program for ~100 different materials.
const PROP_MATTE = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.58,
  metalness: 0.1,
});
const PROP_METAL = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.26,
  metalness: 0.88,
});
const PROP_GLASS = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.12,
  metalness: 0.05,
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
const PROP_GLOW = new Map<string, THREE.MeshStandardMaterial>();
for (const material of [PROP_MATTE, PROP_METAL, PROP_GLASS]) {
  SHARED_MATERIALS.add(material);
}

function propGlowMaterial(emissive: THREE.Color, intensity: number) {
  const key = `${emissive.getHexString()}|${intensity.toFixed(2)}`;
  let material = PROP_GLOW.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.1,
      emissive: emissive.clone(),
      emissiveIntensity: intensity,
    });
    PROP_GLOW.set(key, material);
    SHARED_MATERIALS.add(material);
  }
  return material;
}

interface PropPart {
  geometry: THREE.BufferGeometry;
  color: THREE.Color;
  material: THREE.MeshStandardMaterial;
}

/**
 * Design-then-merge convention for static room props:
 * build the prop from separate readable primitives while iterating on its
 * look; once settled, fold its static meshes into a few merged,
 * vertex-coloured meshes (matte, metal, glass and per-colour glow) through the
 * shared module-level materials. This keeps the mirror pass cheap (Three.js
 * caches shader programs per material and re-looks them up on each pass).
 *
 * Call this at the end of a builder, after hit boxes are added. Meshes flagged
 * `userData.keep` (animated/toggled parts such as tree bulbs or the star) are
 * left untouched, as are invisible MeshBasic pick boxes (opacity 0), non-standard
 * materials and anything already outside this group. Shared materials are
 * registered in SHARED_MATERIALS so disposal skips them; the original prop
 * geometry and materials are freed after baking. For characters, the
 * equivalent is ShapeSet in character.ts (per animated group). See AGENTS.md.
 */
function mergePropGroup(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relative = new THREE.Matrix4();
  const buckets = new Map<string, PropPart[]>();
  const removed: THREE.Mesh[] = [];

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    let ancestor: THREE.Object3D | null = object;
    while (ancestor && ancestor !== root.parent) {
      if (ancestor.userData?.keep) return;
      ancestor = ancestor.parent;
    }
    const source = object.material;
    if (
      Array.isArray(source) ||
      !(source instanceof THREE.MeshStandardMaterial) ||
      source.visible === false ||
      source.opacity === 0
    ) {
      return;
    }
    relative.multiplyMatrices(rootInverse, object.matrixWorld);
    const geometry = object.geometry.index
      ? object.geometry.toNonIndexed()
      : object.geometry.clone();
    geometry.applyMatrix4(relative);
    const count = geometry.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = source.color.r;
      colors[i * 3 + 1] = source.color.g;
      colors[i * 3 + 2] = source.color.b;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const emissiveOn =
      source.emissive.getHex() !== 0 && source.emissiveIntensity > 0.3;
    const key = source.transparent && source.opacity < 0.999
      ? "glass"
      : emissiveOn
        ? `glow:${source.emissive.getHexString()}:${source.emissiveIntensity.toFixed(2)}`
        : source.metalness >= 0.5
          ? "metal"
          : "matte";
    const bucket = buckets.get(key);
    const part: PropPart = { geometry, color: source.color, material: source };
    if (bucket) bucket.push(part);
    else buckets.set(key, [part]);
    removed.push(object as THREE.Mesh);
  });

  for (const [key, parts] of buckets) {
    const merged = mergeGeometries(
      parts.map((part) => part.geometry),
      false,
    );
    for (const part of parts) part.geometry.dispose();
    if (!merged) continue;
    const source = parts[0].material;
    let material: THREE.Material;
    if (key === "glass") material = PROP_GLASS;
    else if (key === "metal") material = PROP_METAL;
    else if (key.startsWith("glow:")) {
      material = propGlowMaterial(source.emissive, source.emissiveIntensity);
    } else material = PROP_MATTE;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (key === "glass") mesh.renderOrder = 2;
    root.add(mesh);
  }

  for (const mesh of removed) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  return root;
}

/**
 * Retro snack-and-drink vending machine, built from primitives to match the
 * espresso machine beside it. Local origin is at floor level, front faces +Z.
 */
function buildVendingMachine(): THREE.Group {
  const group = new THREE.Group();

  const cream = propMaterial("#dfe3e2", { roughness: 0.5, metalness: 0.1 });
  const blue = propMaterial("#2d5f8a", { roughness: 0.48, metalness: 0.16 });
  const blueDark = propMaterial("#1d3c59", { roughness: 0.55, metalness: 0.2 });
  const chrome = propMaterial("#d5dbe1", { roughness: 0.22, metalness: 0.9 });
  const steel = propMaterial("#a3acb4", { roughness: 0.34, metalness: 0.82 });
  const dark = propMaterial("#20252b", { roughness: 0.52, metalness: 0.3 });
  const interior = propMaterial("#141a21", { roughness: 0.7, metalness: 0.1 });
  const glass = propMaterial("#d8ecf3", {
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const signGlow = propMaterial("#fff0bd", {
    roughness: 0.4,
    metalness: 0.02,
    emissive: new THREE.Color("#ffd166"),
    emissiveIntensity: 0.85,
  });
  const displayGlow = propMaterial("#7dffb0", {
    roughness: 0.4,
    emissive: new THREE.Color("#3bd67a"),
    emissiveIntensity: 1.2,
  });
  const ledRed = propMaterial("#ff5d5d", {
    roughness: 0.4,
    emissive: new THREE.Color("#ff3b3b"),
    emissiveIntensity: 1.1,
  });
  const canMaterials = [
    propMaterial("#e4574f", { roughness: 0.36, metalness: 0.5 }),
    propMaterial("#f2b544", { roughness: 0.36, metalness: 0.5 }),
    propMaterial("#43b3a0", { roughness: 0.36, metalness: 0.5 }),
    propMaterial("#8a73e8", { roughness: 0.36, metalness: 0.5 }),
    propMaterial("#f08a4b", { roughness: 0.36, metalness: 0.5 }),
    propMaterial("#e27aa8", { roughness: 0.36, metalness: 0.5 }),
    propMaterial("#4d9be6", { roughness: 0.36, metalness: 0.5 }),
  ];
  const label = propMaterial("#f4f0e6", { roughness: 0.6 });

  const part = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: [number, number, number],
  ) => addPropPart(group, geometry, material, x, y, z, rotation);

  // Kick plate, feet, and lower cabinet holding the delivery bin.
  part(new THREE.BoxGeometry(1.9, 0.12, 1.02), dark, 0, 0.06, -0.02);
  part(new THREE.BoxGeometry(1.86, 0.72, 0.96), cream, 0, 0.48, -0.04);
  part(new THREE.BoxGeometry(1.9, 0.05, 1.0), chrome, 0, 0.86, -0.04);

  // Upper cabinet with a bold blue front panel and chrome cap.
  part(new THREE.BoxGeometry(1.86, 1.58, 0.9), cream, 0, 1.66, -0.06);
  part(new THREE.BoxGeometry(1.78, 1.5, 0.08), blue, 0, 1.66, 0.42);
  part(new THREE.BoxGeometry(1.92, 0.1, 0.98), chrome, 0, 2.5, -0.06);
  part(new THREE.BoxGeometry(1.84, 0.05, 0.92), blueDark, 0, 2.44, -0.06);
  part(new THREE.BoxGeometry(1.86, 0.05, 0.94), blueDark, 0, 0.9, -0.04);

  // Glowing marquee above the window with a little three-bar logo.
  part(new THREE.BoxGeometry(1.42, 0.28, 0.05), signGlow, -0.06, 2.22, 0.47);
  part(new THREE.BoxGeometry(1.5, 0.34, 0.035), chrome, -0.06, 2.22, 0.455);
  part(new THREE.BoxGeometry(0.12, 0.15, 0.025), ledRed, -0.42, 2.22, 0.502);
  part(new THREE.BoxGeometry(0.12, 0.15, 0.025), canMaterials[2], -0.26, 2.22, 0.502);
  part(new THREE.BoxGeometry(0.12, 0.15, 0.025), canMaterials[1], -0.1, 2.22, 0.502);
  part(new THREE.BoxGeometry(0.05, 0.05, 0.025), dark, 0.06, 2.27, 0.502);
  part(new THREE.BoxGeometry(0.05, 0.05, 0.025), dark, 0.06, 2.17, 0.502);
  part(new THREE.BoxGeometry(0.05, 0.05, 0.025), dark, 0.16, 2.22, 0.502);

  // Display window: dark interior, glass, shelves, and rows of snacks.
  const windowX = -0.3;
  const windowY = 1.44;
  const windowW = 1.14;
  const windowH = 1.04;
  part(new THREE.BoxGeometry(windowW + 0.08, windowH + 0.08, 0.05), chrome, windowX, windowY, 0.462);
  part(new THREE.BoxGeometry(windowW, windowH, 0.04), interior, windowX, windowY, 0.47);

  const rows = 4;
  const cols = 5;
  const shelfBase = 0.95;
  const rowGap = 0.245;
  const colGap = 0.205;
  for (let row = 0; row < rows; row += 1) {
    const shelfY = shelfBase + row * rowGap;
    part(new THREE.BoxGeometry(windowW, 0.024, 0.2), steel, windowX, shelfY, 0.435);
    part(new THREE.BoxGeometry(windowW, 0.014, 0.02), label, windowX, shelfY + 0.004, 0.548);
    for (let col = 0; col < cols; col += 1) {
      const canX = windowX - ((cols - 1) / 2) * colGap + col * colGap;
      const material = canMaterials[(row * 3 + col * 2) % canMaterials.length];
      const bottle = (row + col) % 4 === 3;
      if (bottle) {
        part(
          new THREE.CylinderGeometry(0.06, 0.068, 0.15, 12),
          material,
          canX,
          shelfY + 0.088,
          0.425,
        );
        part(
          new THREE.CylinderGeometry(0.028, 0.045, 0.06, 10),
          material,
          canX,
          shelfY + 0.19,
          0.425,
        );
        part(
          new THREE.CylinderGeometry(0.03, 0.03, 0.025, 10),
          chrome,
          canX,
          shelfY + 0.232,
          0.425,
        );
      } else {
        const can = part(
          new THREE.CylinderGeometry(0.072, 0.072, 0.18, 14),
          material,
          canX,
          shelfY + 0.112,
          0.425,
        );
        can.rotation.y = col * 0.7;
        part(
          new THREE.CylinderGeometry(0.06, 0.06, 0.012, 12),
          chrome,
          canX,
          shelfY + 0.208,
          0.425,
        );
        // A pale band around the middle of each can.
        part(
          new THREE.CylinderGeometry(0.0735, 0.0735, 0.045, 14),
          label,
          canX,
          shelfY + 0.112,
          0.425,
        );
      }
    }
  }
  const pane = part(new THREE.BoxGeometry(windowW + 0.02, windowH + 0.02, 0.02), glass, windowX, windowY, 0.532);
  pane.renderOrder = 2;

  // Right-hand control column: display, keypad, coin slot and return.
  const panelX = 0.61;
  part(new THREE.BoxGeometry(0.5, 1.1, 0.06), blueDark, panelX, 1.47, 0.462);
  part(new THREE.BoxGeometry(0.3, 0.12, 0.05), dark, panelX, 1.86, 0.49);
  part(new THREE.BoxGeometry(0.23, 0.065, 0.03), displayGlow, panelX, 1.86, 0.517);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      part(
        new THREE.BoxGeometry(0.085, 0.06, 0.04),
        (row + col) % 3 === 2 ? canMaterials[1] : label,
        panelX - 0.13 + col * 0.13,
        1.68 - row * 0.1,
        0.5,
      );
    }
  }
  part(new THREE.BoxGeometry(0.18, 0.25, 0.05), chrome, panelX, 1.15, 0.49);
  part(new THREE.BoxGeometry(0.035, 0.13, 0.03), dark, panelX, 1.17, 0.52);
  part(new THREE.BoxGeometry(0.14, 0.045, 0.03), ledRed, panelX, 1.06, 0.52);
  part(new THREE.BoxGeometry(0.2, 0.14, 0.06), dark, panelX, 0.99, 0.49);
  part(new THREE.BoxGeometry(0.16, 0.025, 0.05), steel, panelX, 0.98, 0.52);

  // Recessed delivery bin with a hinged chrome flap.
  const binY = 0.57;
  part(new THREE.BoxGeometry(1.34, 0.34, 0.05), blueDark, 0, binY, 0.465);
  part(new THREE.BoxGeometry(1.22, 0.24, 0.06), interior, 0, binY, 0.485);
  const flap = part(
    new THREE.BoxGeometry(1.24, 0.25, 0.035),
    chrome,
    0,
    binY + 0.065,
    0.526,
    [-0.16, 0, 0],
  );
  flap.castShadow = true;
  part(new THREE.BoxGeometry(1.3, 0.035, 0.06), steel, 0, binY + 0.185, 0.515);
  part(new THREE.BoxGeometry(0.34, 0.05, 0.035), dark, 0, binY + 0.142, 0.575);

  // Side vents and a little pixel-stripe decal on both flanks.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      part(
        new THREE.BoxGeometry(0.04, 0.26, 0.05),
        blueDark,
        side * 0.935,
        1.55 + i * 0.16,
        0.12,
      );
    }
    part(
      new THREE.BoxGeometry(0.04, 0.1, 0.46),
      canMaterials[2],
      side * 0.935,
      1.24,
      -0.08,
    );
    part(
      new THREE.BoxGeometry(0.04, 0.1, 0.3),
      canMaterials[1],
      side * 0.935,
      1.12,
      -0.16,
    );
  }

  return mergePropGroup(group);
}

/** Chunky soda can that pops out of the vending machine and bounces to rest. */
function buildDrinkCan(): THREE.Group {
  const group = new THREE.Group();
  const teal = propMaterial("#2ec4b6", { roughness: 0.32, metalness: 0.55 });
  const cream = propMaterial("#f7f3ea", { roughness: 0.42, metalness: 0.18 });
  const coral = propMaterial("#ff6b8a", { roughness: 0.36, metalness: 0.42 });
  const metal = propMaterial("#cfd8df", { roughness: 0.2, metalness: 0.9 });
  const dark = propMaterial("#24313d", { roughness: 0.5, metalness: 0.45 });

  const part = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: [number, number, number],
  ) => addPropPart(group, geometry, material, x, y, z, rotation);

  // Body, cream label band with a coral stripe, and chrome top/bottom rims.
  part(new THREE.CylinderGeometry(0.086, 0.086, 0.255, 18), teal, 0, 0, 0);
  part(new THREE.CylinderGeometry(0.088, 0.088, 0.085, 18), cream, 0, 0.01, 0);
  part(new THREE.CylinderGeometry(0.089, 0.089, 0.028, 18), coral, 0, 0.01, 0);
  part(new THREE.CylinderGeometry(0.092, 0.086, 0.02, 18), metal, 0, 0.1375, 0);
  part(new THREE.CylinderGeometry(0.086, 0.092, 0.02, 18), metal, 0, -0.1375, 0);
  part(new THREE.BoxGeometry(0.05, 0.014, 0.045), metal, 0.02, 0.155, 0);
  part(new THREE.BoxGeometry(0.026, 0.02, 0.03), dark, -0.03, 0.155, 0);

  group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  return group;
}

interface ChristmasTree {
  group: THREE.Group;
  bulbs: { material: THREE.MeshStandardMaterial; color: THREE.Color }[];
  star: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
  hit: THREE.Mesh;
}

/** Festive low-poly Christmas tree with unlit bulbs that can be switched on. */
function buildChristmasTree(): ChristmasTree {
  const group = new THREE.Group();

  // Red planter, gold rim and trunk.
  addPropPart(
    group,
    new THREE.CylinderGeometry(0.46, 0.35, 0.36, 16),
    propMaterial("#a53838", { roughness: 0.56, metalness: 0.08 }),
    0,
    0.18,
    0,
  );
  addPropPart(
    group,
    new THREE.CylinderGeometry(0.49, 0.47, 0.065, 16),
    propMaterial("#d9b45c", { roughness: 0.38, metalness: 0.42 }),
    0,
    0.365,
    0,
  );
  addPropPart(
    group,
    new THREE.CylinderGeometry(0.13, 0.19, 0.55, 10),
    propMaterial("#6a472f", { roughness: 0.86 }),
    0,
    0.43,
    0,
  );

  const tiers = [
    { yBase: 0.5, h: 1.42, r: 1.25 },
    { yBase: 1.26, h: 1.34, r: 1.02 },
    { yBase: 1.96, h: 1.24, r: 0.79 },
    { yBase: 2.6, h: 1.14, r: 0.56 },
  ];
  const tierColors = ["#1f6b4a", "#247a55", "#2c8960", "#34966b"];
  tiers.forEach((tier, index) => {
    const cone = addPropPart(
      group,
      new THREE.ConeGeometry(tier.r, tier.h, 12),
      propMaterial(tierColors[index], { roughness: 0.82, metalness: 0.02 }),
      0,
      tier.yBase + tier.h / 2,
      0,
    );
    cone.rotation.y = index * 0.42;
  });

  // String-light bulbs wrapped around each tier in staggered rings.
  const bulbColors = [
    "#ff4d6d",
    "#ffd166",
    "#5dff8a",
    "#4db8ff",
    "#ff6ee7",
    "#fff3d6",
  ];
  const bulbMaterials = bulbColors.map(
    (color) =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(color).multiplyScalar(0.42),
        emissive: color,
        emissiveIntensity: 0.03,
        roughness: 0.36,
        metalness: 0.1,
        toneMapped: false,
      }),
  );
  const bulbGeometry = new THREE.SphereGeometry(0.075, 10, 8);
  const rings = [
    { tier: 0, f: 0.28, count: 7, phase: 0.2 },
    { tier: 0, f: 0.62, count: 6, phase: 0.9 },
    { tier: 1, f: 0.3, count: 6, phase: 0.5 },
    { tier: 1, f: 0.66, count: 5, phase: 1.25 },
    { tier: 2, f: 0.32, count: 5, phase: 0.15 },
    { tier: 2, f: 0.68, count: 4, phase: 1.05 },
    { tier: 3, f: 0.34, count: 4, phase: 0.75 },
    { tier: 3, f: 0.72, count: 3, phase: 0.2 },
  ];
  let bulbIndex = 0;
  for (const ring of rings) {
    const tier = tiers[ring.tier];
    const y = tier.yBase + ring.f * tier.h;
    const radius = tier.r * (1 - ring.f) + 0.045;
    for (let k = 0; k < ring.count; k += 1) {
      const angle = ring.phase + (k / ring.count) * Math.PI * 2;
      const material = bulbMaterials[bulbIndex % bulbMaterials.length];
      const bulb = new THREE.Mesh(bulbGeometry, material);
      bulb.position.set(
        Math.cos(angle) * radius,
        y - 0.015,
        Math.sin(angle) * radius,
      );
      bulb.scale.setScalar(0.9 + (bulbIndex % 4) * 0.055);
      bulb.userData.keep = true;
      group.add(bulb);
      bulbIndex += 1;
    }
  }

  // Gold star topper.
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? 0.31 : 0.135;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starGeometry = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.1,
    bevelEnabled: false,
  });
  starGeometry.center();
  const starMaterial = new THREE.MeshStandardMaterial({
    color: "#b99745",
    emissive: "#ffb703",
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.5,
  });
  const starMesh = addPropPart(group, starGeometry, starMaterial, 0, 3.98, 0);
  starMesh.castShadow = true;
  starMesh.userData.keep = true;

  // Warm glow that only shines when the bulbs are on.
  const light = new THREE.PointLight("#ffd58a", 0, 7, 2);
  light.position.set(0, 2.1, 1.0);
  group.add(light);

  // Invisible hit box covering the tree so it is easy to click.
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(2.75, 4.35, 2.75),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );
  hit.position.set(0, 2.08, 0);
  hit.userData.christmasTree = true;
  group.add(hit);
  mergePropGroup(group);

  return {
    group,
    bulbs: bulbMaterials.map((material, index) => ({
      material,
      color: new THREE.Color(bulbColors[index]),
    })),
    star: starMaterial,
    light,
    hit,
  };
}

/** Circular diner table with a retro black boombox sitting on top. */
function buildJukeboxTable(): { group: THREE.Group; hit: THREE.Mesh } {
  const group = new THREE.Group();
  const chrome = propMaterial("#d5dbe1", { roughness: 0.22, metalness: 0.9 });
  const steel = propMaterial("#9ba5ae", { roughness: 0.34, metalness: 0.8 });
  const dark = propMaterial("#23252c", { roughness: 0.5, metalness: 0.25 });
  const cream = propMaterial("#e8d9c5", { roughness: 0.62, metalness: 0.06 });
  const dinerRed = propMaterial("#a53838", { roughness: 0.55, metalness: 0.12 });
  const charcoal = propMaterial("#1c1f25", { roughness: 0.46, metalness: 0.34 });
  const charcoalDark = propMaterial("#101216", { roughness: 0.58, metalness: 0.22 });
  const charcoalLight = propMaterial("#2e333c", { roughness: 0.44, metalness: 0.32 });
  const trimRed = propMaterial("#45252b", { roughness: 0.5, metalness: 0.18 });
  const glassDark = propMaterial("#090b10", { roughness: 0.16, metalness: 0.5 });
  const coneCream = propMaterial("#d9d1bd", { roughness: 0.72, metalness: 0.02 });
  const coneLine = propMaterial("#b5ab94", { roughness: 0.7, metalness: 0.02 });
  const gold = propMaterial("#e3b85a", { roughness: 0.3, metalness: 0.55 });
  const labelCream = propMaterial("#f2ead8", { roughness: 0.62, metalness: 0.02 });
  const ledGreen = propMaterial("#52ff8a", {
    roughness: 0.3,
    metalness: 0.08,
    emissive: "#35ff86",
    emissiveIntensity: 1.25,
    toneMapped: false,
  });
  const ledAmber = propMaterial("#ffd166", {
    roughness: 0.3,
    metalness: 0.08,
    emissive: "#ffb703",
    emissiveIntensity: 1.15,
    toneMapped: false,
  });
  const ledRed = propMaterial("#ff5a5f", {
    roughness: 0.3,
    metalness: 0.08,
    emissive: "#ff3242",
    emissiveIntensity: 1.2,
    toneMapped: false,
  });

  const part = (
    parent: THREE.Group,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: [number, number, number],
  ) => addPropPart(parent, geometry, material, x, y, z, rotation);

  // Floor pedestal and round diner table.
  part(group, new THREE.CylinderGeometry(0.58, 0.66, 0.09, 24), chrome, 0, 0.045, 0);
  part(group, new THREE.CylinderGeometry(0.09, 0.14, 0.86, 16), steel, 0, 0.52, 0);
  part(group, new THREE.CylinderGeometry(0.36, 0.5, 0.06, 20), dark, 0, 0.955, 0);
  part(group, new THREE.CylinderGeometry(1.03, 1.03, 0.11, 28), cream, 0, 1.02, 0);
  part(
    group,
    new THREE.TorusGeometry(1.03, 0.045, 8, 36),
    chrome,
    0,
    1.02,
    0,
    [Math.PI / 2, 0, 0],
  );
  part(group, new THREE.CylinderGeometry(0.74, 0.74, 0.012, 28), dinerRed, 0, 1.081, 0);

  // Tabletop 80s boombox.
  const boom = new THREE.Group();
  boom.position.y = 1.082;
  group.add(boom);

  // Four small feet under the cabinet.
  for (const x of [-0.68, 0.68]) {
    for (const z of [-0.15, 0.15]) {
      part(boom, new THREE.BoxGeometry(0.16, 0.05, 0.12), charcoalDark, x, 0.025, z);
    }
  }

  // Long charcoal cabinet, raised top plate and dark cherry side trim.
  part(boom, new THREE.BoxGeometry(1.7, 0.74, 0.46), charcoal, 0, 0.46, 0);
  part(boom, new THREE.BoxGeometry(1.72, 0.035, 0.48), charcoalLight, 0, 0.848, 0);
  part(boom, new THREE.BoxGeometry(0.03, 0.7, 0.42), trimRed, -0.86, 0.46, 0);
  part(boom, new THREE.BoxGeometry(0.03, 0.7, 0.42), trimRed, 0.86, 0.46, 0);
  part(boom, new THREE.BoxGeometry(1.6, 0.64, 0.025), charcoalDark, 0, 0.46, 0.238);
  part(boom, new THREE.BoxGeometry(1.61, 0.022, 0.032), chrome, 0, 0.505, 0.252);

  // Four round cream-cone woofers with colored dust caps.
  const capColors = ["#bfd94a", "#e5485a", "#34c6b2", "#4ec56b"];
  [-0.6, -0.2, 0.2, 0.6].forEach((x, index) => {
    const cap = propMaterial(capColors[index], {
      roughness: 0.5,
      metalness: 0.08,
    });
    part(boom, new THREE.CircleGeometry(0.174, 28), charcoalDark, x, 0.29, 0.253);
    part(boom, new THREE.CircleGeometry(0.148, 28), coneCream, x, 0.29, 0.256);
    part(
      boom,
      new THREE.TorusGeometry(0.108, 0.008, 6, 24),
      coneLine,
      x,
      0.29,
      0.259,
    );
    part(boom, new THREE.CircleGeometry(0.058, 20), cap, x, 0.29, 0.261);
    part(
      boom,
      new THREE.TorusGeometry(0.178, 0.012, 8, 28),
      chrome,
      x,
      0.29,
      0.258,
    );
  });

  // Left upper cassette bay: chrome frame + two glass decks.
  part(boom, new THREE.BoxGeometry(0.66, 0.27, 0.018), chrome, -0.47, 0.635, 0.248);
  part(boom, new THREE.BoxGeometry(0.62, 0.23, 0.014), glassDark, -0.47, 0.635, 0.258);
  for (const deckX of [-0.63, -0.31]) {
    part(boom, new THREE.BoxGeometry(0.285, 0.18, 0.016), chrome, deckX, 0.66, 0.267);
    part(boom, new THREE.BoxGeometry(0.25, 0.145, 0.012), glassDark, deckX, 0.66, 0.276);
    for (const spool of [-0.062, 0.062]) {
      part(boom, new THREE.CircleGeometry(0.032, 18), labelCream, deckX + spool, 0.67, 0.283);
      part(boom, new THREE.CircleGeometry(0.012, 12), charcoalDark, deckX + spool, 0.67, 0.286);
    }
    part(boom, new THREE.BoxGeometry(0.15, 0.018, 0.012), gold, deckX, 0.585, 0.283);
    for (const btn of [-0.055, 0, 0.055]) {
      part(boom, new THREE.BoxGeometry(0.036, 0.02, 0.012), btn === 0 ? ledAmber : chrome, deckX + btn, 0.535, 0.276);
    }
  }

  // Right upper tuner / equalizer panel.
  part(boom, new THREE.BoxGeometry(0.88, 0.27, 0.018), chrome, 0.35, 0.635, 0.248);
  part(boom, new THREE.BoxGeometry(0.84, 0.23, 0.014), charcoalDark, 0.35, 0.635, 0.258);

  // Tuning scale strip with needle and tick marks.
  part(boom, new THREE.BoxGeometry(0.55, 0.062, 0.012), labelCream, 0.18, 0.71, 0.267);
  for (let i = 0; i < 7; i += 1) {
    part(boom, new THREE.BoxGeometry(0.008, 0.045, 0.012), dark, -0.04 + i * 0.072, 0.71, 0.274);
  }
  part(boom, new THREE.BoxGeometry(0.018, 0.072, 0.012), ledRed, 0.15, 0.71, 0.278);

  // Eight mini LED VU columns.
  for (let i = 0; i < 8; i += 1) {
    const x = -0.02 + i * 0.066;
    part(boom, new THREE.BoxGeometry(0.05, 0.11, 0.012), charcoal, x, 0.595, 0.267);
    part(boom, new THREE.BoxGeometry(0.034, 0.034, 0.012), ledGreen, x, 0.563, 0.275);
    part(boom, new THREE.BoxGeometry(0.034, 0.028, 0.012), ledAmber, x, 0.598, 0.275);
    if (i % 3 !== 1) {
      part(boom, new THREE.BoxGeometry(0.034, 0.022, 0.012), ledRed, x, 0.628, 0.275);
    }
  }

  // Two round knobs on the right side of the tuner panel.
  part(boom, new THREE.CircleGeometry(0.056, 22), labelCream, 0.66, 0.66, 0.27);
  part(boom, new THREE.CircleGeometry(0.024, 16), chrome, 0.66, 0.66, 0.273);
  part(boom, new THREE.CircleGeometry(0.032, 18), ledAmber, 0.66, 0.565, 0.271);
  part(boom, new THREE.CircleGeometry(0.013, 12), charcoalDark, 0.66, 0.565, 0.273);

  // Top carry handle, antenna and a couple of top controls.
  part(boom, new THREE.BoxGeometry(0.09, 0.085, 0.09), charcoalDark, -0.34, 0.9, -0.04);
  part(boom, new THREE.BoxGeometry(0.09, 0.085, 0.09), charcoalDark, 0.54, 0.9, -0.04);
  part(boom, new THREE.BoxGeometry(1.02, 0.06, 0.11), charcoal, 0.1, 0.965, -0.04);
  for (const bx of [-0.62, -0.5, -0.38]) {
    part(boom, new THREE.BoxGeometry(0.085, 0.025, 0.07), bx === -0.5 ? ledAmber : gold, bx, 0.885, 0.07);
  }
  part(boom, new THREE.CylinderGeometry(0.034, 0.04, 0.055, 10), charcoalDark, 0.68, 0.89, -0.12);
  part(boom, new THREE.CylinderGeometry(0.009, 0.012, 1.06, 8), steel, 0.68, 1.445, -0.12);
  part(boom, new THREE.SphereGeometry(0.022, 8, 8), chrome, 0.68, 1.975, -0.12);

  // Invisible hit box over the whole table + boombox.
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 3.1, 2.3),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );
  hit.position.set(0, 1.5, 0);
  hit.userData.jukebox = true;
  group.add(hit);

  mergePropGroup(group);
  return { group, hit };
}

/** One potted plant in the back row (its plant group is positioned by caller). */
function addPottedPlant(
  group: THREE.Group,
  variant: number,
): void {
  const terracotta = propMaterial("#b56a4c", { roughness: 0.82, metalness: 0.02 });
  const terracottaRim = propMaterial("#c97d5e", { roughness: 0.78, metalness: 0.02 });
  const ceramicDark = propMaterial("#3d4854", { roughness: 0.46, metalness: 0.2 });
  const ceramicCream = propMaterial("#d7d0c2", { roughness: 0.62, metalness: 0.04 });
  const soil = propMaterial("#3a2a20", { roughness: 0.95, metalness: 0 });
  const greens = [
    propMaterial("#3f8c59", { roughness: 0.82, metalness: 0.02 }),
    propMaterial("#2f7249", { roughness: 0.84, metalness: 0.02 }),
    propMaterial("#5ea96d", { roughness: 0.8, metalness: 0.02 }),
    propMaterial("#78bd7d", { roughness: 0.78, metalness: 0.02 }),
  ];
  const stem = propMaterial("#5a4330", { roughness: 0.88, metalness: 0.02 });
  const petalMats = [
    propMaterial("#ff9f68", { roughness: 0.62, metalness: 0.02 }),
    propMaterial("#ff8fb1", { roughness: 0.62, metalness: 0.02 }),
    propMaterial("#ffd166", { roughness: 0.62, metalness: 0.02 }),
  ];

  const part = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: [number, number, number],
  ) => addPropPart(group, geometry, material, x, y, z, rotation);

  const darkPot = variant === 1 || variant === 4;
  const potMat = darkPot
    ? ceramicDark
    : variant === 2
      ? ceramicCream
      : terracotta;
  const potRimMat = darkPot
    ? ceramicDark
    : variant === 2
      ? ceramicCream
      : terracottaRim;
  const rimR = variant === 2 ? 0.46 : 0.42;
  const baseR = variant === 2 ? 0.34 : 0.3;
  const potH = variant === 2 ? 0.72 : 0.54;

  // Saucer, tapered pot, chunky rolled rim and soil.
  part(new THREE.CylinderGeometry(rimR + 0.08, rimR + 0.1, 0.05, 22), potMat, 0, 0.025, 0);
  part(new THREE.CylinderGeometry(rimR - 0.02, baseR, potH, 22), potMat, 0, 0.05 + potH / 2, 0);
  part(new THREE.CylinderGeometry(rimR + 0.035, rimR + 0.02, 0.11, 22), potRimMat, 0, 0.05 + potH - 0.03, 0);
  part(new THREE.CylinderGeometry(rimR - 0.05, rimR - 0.05, 0.03, 20), soil, 0, 0.05 + potH + 0.015, 0);

  const top = 0.05 + potH + 0.03;

  if (variant === 0) {
    // Snake plant: tall upright sword leaves in two green tones.
    const blades: [number, number, number, number, number][] = [
      [-0.14, 0.04, 1.48, 0.4, 0],
      [0.12, 0.06, 1.74, -0.3, 0.1],
      [0.02, -0.12, 1.3, 0.15, -0.45],
      [-0.2, -0.16, 1.06, 0.55, -0.3],
      [0.22, -0.14, 1.16, -0.6, -0.2],
      [-0.02, 0.14, 0.98, 0.2, 0.55],
      [0.26, 0.16, 0.84, -0.5, 0.4],
    ];
    blades.forEach(([x, z, height, rotZ, rotX], index) => {
      const leaf = part(
        new THREE.ConeGeometry(0.095, height, 5),
        greens[index % 2 === 0 ? 0 : 1],
        x,
        top + height / 2 - 0.02,
        z,
        [rotX, 0, rotZ],
      );
      leaf.scale.set(1, 1, 0.72);
    });
    // A pale central rib on a couple of tall blades.
    part(new THREE.ConeGeometry(0.032, 1.4, 4), greens[2], -0.14, top + 0.7, 0.06, [0.04, 0, 0.4]);
    return;
  }

  if (variant === 1) {
    // Broad-leaf monstera-style bush on slender stems.
    const leaves: [number, number, number, number, number, number][] = [
      [-0.42, 0.62, 0.12, 0.34, 0.42, 0.3],
      [0.34, 0.82, 0.05, -0.38, 0.28, -0.2],
      [-0.12, 1.06, -0.06, 0.16, 0.22, 0.1],
      [0.46, 0.46, 0.28, -0.48, 0.48, -0.45],
      [-0.3, 0.34, 0.3, 0.26, 0.55, 0.5],
      [0.06, 0.8, 0.3, -0.1, 0.36, 0.05],
    ];
    leaves.forEach(([x, y, z, rotZ, rotX, rotY], index) => {
      part(new THREE.CylinderGeometry(0.018, 0.026, y + 0.12, 6), stem, x * 0.32, top + (y + 0.12) / 2 - 0.05, z * 0.3, [rotX * 0.45, 0, rotZ * 0.45]);
      const leaf = part(
        new THREE.SphereGeometry(0.5, 14, 10),
        greens[index % greens.length],
        x,
        top + y + 0.12,
        z,
        [rotX, rotY, rotZ],
      );
      leaf.scale.set(0.72, 0.2, 0.5);
    });
    return;
  }

  if (variant === 2) {
    // Tall fiddle-leaf / indoor tree with a rounded canopy.
    part(new THREE.CylinderGeometry(0.045, 0.065, 1.5, 10), stem, 0, top + 0.75, 0);
    part(new THREE.CylinderGeometry(0.028, 0.038, 0.6, 8), stem, 0.12, top + 1.14, 0.02, [0, 0, -0.55]);
    part(new THREE.CylinderGeometry(0.028, 0.038, 0.5, 8), stem, -0.1, top + 1.0, 0.05, [0.2, 0, 0.65]);
    const leaves: [number, number, number, number, number, number][] = [
      [-0.46, 1.16, 0.02, 0.35, 0.4, 0.5],
      [0.5, 1.26, -0.02, -0.3, 0.36, -0.4],
      [-0.22, 1.6, 0.06, 0.42, 0.35, 0.4],
      [0.26, 1.56, -0.04, -0.5, 0.32, -0.3],
      [-0.42, 0.86, 0.12, 0.1, 0.5, 0.7],
      [0.4, 0.88, 0.12, -0.1, 0.5, -0.7],
      [0, 1.88, 0, 0.06, 0.25, 0.1],
      [0.36, 1.86, -0.08, -0.6, 0.25, -0.2],
      [-0.34, 1.82, -0.06, 0.58, 0.25, 0.2],
    ];
    leaves.forEach(([x, y, z, rotZ, rotX, rotY], index) => {
      const leaf = part(
        new THREE.SphereGeometry(0.5, 14, 10),
        greens[(index + 1) % greens.length],
        x,
        top + y,
        z,
        [rotX, rotY, rotZ],
      );
      leaf.scale.set(0.64, 0.2, 0.46);
    });
    return;
  }

  if (variant === 3) {
    // Rounded topiary shrub with a little trunk.
    part(new THREE.CylinderGeometry(0.055, 0.075, 0.5, 8), stem, 0, top + 0.24, 0);
    const puffs: [number, number, number, number, number][] = [
      [0, 0.94, 0, 0.62, 0.56],
      [-0.3, 0.82, 0.08, 0.44, 0.4],
      [0.3, 0.86, -0.04, 0.46, 0.42],
      [0.04, 1.24, 0.02, 0.4, 0.36],
      [-0.12, 0.64, 0.26, 0.38, 0.34],
    ];
    puffs.forEach(([x, y, z, sx, sy], index) => {
      const puff = part(
        new THREE.SphereGeometry(0.5, 14, 12),
        greens[index % 2 === 0 ? 0 : 1],
        x,
        top + y,
        z,
      );
      puff.scale.set(sx * 1.5, sy * 1.5, sx * 1.5);
    });
    // A couple of lighter leaf tips on the sunlit side.
    part(new THREE.SphereGeometry(0.5, 10, 8), greens[3], 0.2, top + 1.12, 0.26).scale.set(0.28, 0.22, 0.24);
    return;
  }

  // Variant 4: flowering bush with warm little blossoms.
  const bushPuffs: [number, number, number, number][] = [
    [-0.18, 0.38, 0.05, 0.62],
    [0.2, 0.46, -0.02, 0.66],
    [0, 0.68, 0.04, 0.54],
    [-0.32, 0.58, 0.14, 0.42],
    [0.26, 0.68, -0.12, 0.4],
  ];
  bushPuffs.forEach(([x, y, z, scale], index) => {
    const puff = part(
      new THREE.SphereGeometry(0.5, 12, 10),
      greens[index % 2 === 0 ? 1 : 2],
      x,
      top + y,
      z,
    );
    puff.scale.set(scale, scale * 0.86, scale);
  });
  const blossoms: [number, number, number, number][] = [
    [-0.3, 0.54, 0.4, 0],
    [0.08, 0.86, 0.32, 1],
    [0.36, 0.52, 0.26, 2],
    [-0.08, 0.46, 0.5, 1],
    [0.22, 0.84, 0.02, 0],
    [-0.38, 0.7, 0.12, 2],
    [0.02, 0.98, 0.2, 1],
  ];
  blossoms.forEach(([x, y, z, color]) => {
    part(new THREE.SphereGeometry(0.075, 10, 8), petalMats[color], x, top + y, z);
    part(new THREE.SphereGeometry(0.032, 8, 8), petalMats[2], x, top + y, z + 0.06);
  });
}

/** A row of five potted plants along the back edge of the floor, plus one
 *  invisible raycast hit box per plant so each pot can be clicked. */
function buildPlantRow(): {
  group: THREE.Group;
  targets: THREE.Object3D[];
} {
  const row = new THREE.Group();
  const targets: THREE.Object3D[] = [];
  const hitGeometry = new THREE.BoxGeometry(1.5, 2.6, 1.5);
  const hitMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });

  PLANT_ROW_POTS.forEach((localX, index) => {
    const plant = new THREE.Group();
    plant.position.x = localX;
    addPottedPlant(plant, index);

    const hit = new THREE.Mesh(hitGeometry, hitMaterial);
    hit.position.y = 1.3;
    hit.userData.plantIndex = index;
    plant.add(hit);

    row.add(plant);
    targets.push(hit);
  });
  mergePropGroup(row);
  return { group: row, targets };
}


/* -------------------------------------------------------------------------- */
/* Distant winter train (main camera layer only)                              */
/* -------------------------------------------------------------------------- */

const ARCTIC_LAYER = 1;
const ARCTIC_TRAIN_SPEED = 4.6;
const ARCTIC_TRAIN_SCALE = 1.15;
/** Beat after snow mode + landing before the first train pass starts (s). */
const ARCTIC_TRAIN_START_DELAY = 4;
/** How far beyond the left frame edge the train's nose starts / wraps back to. */
const ARCTIC_TRAIN_START_LEAD = 50;
/** Tail clearance past the right edge before wrapping (fade ends at +8). */
const ARCTIC_TRAIN_WRAP_CLEARANCE = 12;

/** Rounded rectangle centred on (cx, cy), used for panels and body profiles. */
function trainRoundedRect(
  w: number,
  h: number,
  r: number,
  cx = 0,
  cy = 0,
): THREE.Shape {
  const radius = Math.max(0.001, Math.min(r, w / 2, h / 2));
  const x = cx - w / 2;
  const y = cy - h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + w - radius, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + radius);
  shape.lineTo(x + w, y + h - radius);
  shape.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  shape.lineTo(x + radius, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

/**
 * Extrude an (x, y) cross-section along Z. `depth` is the thickness of the
 * flat-sided core; the bevel adds `bevel` on each face, so the finished body is
 * `depth + 2 * bevel` wide with softly rounded edges.
 */
function trainExtrudeZ(
  shape: THREE.Shape,
  depth: number,
  bevel: number,
  bevelSegments = 2,
  curveSegments = 8,
): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(depth - bevel * 2, 0.01),
    steps: 1,
    curveSegments,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

/** Extrude a (z, y) cross-section along the train's X axis, centred on X. */
function trainExtrudeX(
  shape: THREE.Shape,
  length: number,
  bevel: number,
  bevelSegments = 2,
  curveSegments = 10,
): THREE.BufferGeometry {
  const depth = Math.max(length - bevel * 2, 0.01);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    curveSegments,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

/** Domed roof / snow cross-section in (z, y), extruded along X. */
function trainArchShape(
  width: number,
  base: number,
  top: number,
  skirt = 0.1,
): THREE.Shape {
  const hw = width / 2;
  const rise = Math.max(0.05, top - base);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, base - skirt);
  shape.lineTo(-hw, base);
  shape.bezierCurveTo(
    -hw * 0.9,
    base + rise * 0.62,
    -hw * 0.5,
    top,
    0,
    top,
  );
  shape.bezierCurveTo(
    hw * 0.5,
    top,
    hw * 0.9,
    base + rise * 0.62,
    hw,
    base,
  );
  shape.lineTo(hw, base - skirt);
  shape.closePath();
  return shape;
}

function makeTrainBannerTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const { width, height } = canvas;
    const notch = 84;

    // Swallowtail cloth, matching the trailing reference banner.
    const traceCloth = () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(width, 0);
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.lineTo(notch, height / 2);
      ctx.closePath();
    };
    traceCloth();
    const cloth = ctx.createLinearGradient(0, 0, 0, height);
    cloth.addColorStop(0, "#fffdf8");
    cloth.addColorStop(0.5, "#f6f1e6");
    cloth.addColorStop(1, "#dfd6c4");
    ctx.fillStyle = cloth;
    ctx.fill();

    ctx.save();
    traceCloth();
    ctx.clip();

    // Billowing fabric folds.
    const folds: Array<[number, number, number]> = [
      [128, 60, 0.11],
      [300, 46, 0.075],
      [548, 58, 0.08],
      [760, 44, 0.07],
      [916, 56, 0.06],
    ];
    for (const [x, w, alpha] of folds) {
      const fold = ctx.createLinearGradient(x, 0, x + w, 0);
      fold.addColorStop(0, "rgba(72,88,112,0)");
      fold.addColorStop(0.45, `rgba(72,88,112,${alpha})`);
      fold.addColorStop(0.62, `rgba(255,255,255,${alpha * 0.9})`);
      fold.addColorStop(1, "rgba(72,88,112,0)");
      ctx.fillStyle = fold;
      ctx.fillRect(x, 0, w, height);
    }
    const sheen = ctx.createLinearGradient(0, 0, 0, height);
    sheen.addColorStop(0, "rgba(255,255,255,0.45)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0)");
    sheen.addColorStop(1, "rgba(58,72,94,0.16)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, width, height);

    // Double trim line along the top and bottom hems.
    ctx.strokeStyle = "rgba(164,28,36,0.85)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(notch + 20, 20);
    ctx.lineTo(width - 14, 20);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(notch + 20, height - 20);
    ctx.lineTo(width - 14, height - 20);
    ctx.stroke();
    ctx.strokeStyle = "rgba(214,164,84,0.9)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(notch + 34, 34);
    ctx.lineTo(width - 26, 34);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(notch + 34, height - 34);
    ctx.lineTo(width - 26, height - 34);
    ctx.stroke();

    // Bold festive italic serif message.
    const message = "Merry Christmas and a Happy New Year 2027";
    let fontSize = 170;
    while (fontSize > 40) {
      ctx.font = `italic 700 ${fontSize}px Georgia, "Times New Roman", serif`;
      if (ctx.measureText(message).width <= 770) break;
      fontSize -= 2;
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(74,10,14,0.28)";
    ctx.fillText(message, 572, height / 2 + 9);
    ctx.fillStyle = "#a31c24";
    ctx.fillText(message, 568, height / 2 + 4);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillText(message, 567, height / 2 + 2);

    // Holly sprigs tucked into two corners.
    const holly = (x: number, y: number, flip: number) => {
      const leaf = (angle: number, len: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle * flip);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.5, -len * 0.34, len, 0);
        ctx.quadraticCurveTo(len * 0.5, len * 0.34, 0, 0);
        ctx.fillStyle = "#2f6b48";
        ctx.fill();
        ctx.restore();
      };
      leaf(-0.65, 40);
      leaf(0.35, 40);
      for (const [bx, by] of [
        [7, 7],
        [17, 3],
        [12, 15],
      ]) {
        ctx.beginPath();
        ctx.arc(x + bx * flip, y + by, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = "#bf2630";
        ctx.fill();
      }
    };
    holly(152, 54, 1);
    holly(888, 204, -1);

    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeTrainNumberBoardTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#0a0e15";
    ctx.fillRect(0, 0, 512, 144);
    const sheen = ctx.createLinearGradient(0, 0, 0, 144);
    sheen.addColorStop(0, "rgba(150,172,204,0.22)");
    sheen.addColorStop(0.45, "rgba(0,0,0,0)");
    sheen.addColorStop(1, "rgba(0,0,0,0.34)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 144);
    ctx.strokeStyle = "#97a2b3";
    ctx.lineWidth = 15;
    ctx.strokeRect(7, 7, 498, 130);
    ctx.font = '700 106px "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f8f2e4";
    ctx.fillText("3810", 256, 80);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Floating winter train in the far background: a snow-dusted red CP-style cab
 * unit pulling seven red Bernina coaches, with a "Merry Christmas" swallowtail
 * banner towed from the tail. Built from extruded, beveled profiles and small
 * modeled details, then folded into a handful of merged vertex-coloured
 * meshes. Isolated on ARCTIC_LAYER so the floor mirror pass skips it entirely.
 */
function buildArcticTrain(): {
  root: THREE.Group;
  train: THREE.Group;
  materials: THREE.Material[];
  banner: THREE.Mesh;
  bannerBaseY: number;
  front: number;
  back: number;
} {
  const root = new THREE.Group();
  root.position.set(0, 0, -46);
  const train = new THREE.Group();

  // Palette: CP "Action Red" locomotive + Bernina-red passenger cars.
  const red = propMaterial("#d93a30", { roughness: 0.42, metalness: 0.14 });
  const redBright = propMaterial("#e94c3d", { roughness: 0.38, metalness: 0.14 });
  const redDark = propMaterial("#a4242a", { roughness: 0.5, metalness: 0.14 });
  const cream = propMaterial("#f2ecdf", { roughness: 0.6, metalness: 0.04 });
  const stripeBlue = propMaterial("#2b73cf", { roughness: 0.38, metalness: 0.2 });
  const stripeYellow = propMaterial("#f2c14e", {
    roughness: 0.42,
    metalness: 0.22,
  });
  const roofGrey = propMaterial("#c4ced9", { roughness: 0.48, metalness: 0.24 });
  const snow = propMaterial("#f4f9ff", { roughness: 0.96, metalness: 0 });
  const ice = propMaterial("#d7edff", { roughness: 0.16, metalness: 0.2 });
  const chassis = propMaterial("#121a26", { roughness: 0.62, metalness: 0.4 });
  const wheelDark = propMaterial("#0c121b", { roughness: 0.52, metalness: 0.46 });
  const steel = propMaterial("#b9c7d8", { roughness: 0.25, metalness: 0.86 });
  const rimSteel = propMaterial("#8c9eb5", { roughness: 0.3, metalness: 0.82 });
  const darkSteel = propMaterial("#4d5c70", { roughness: 0.36, metalness: 0.74 });
  const brass = propMaterial("#d8a359", { roughness: 0.3, metalness: 0.74 });
  const glassDark = propMaterial("#12304a", { roughness: 0.14, metalness: 0.42 });
  const windowAmber = propMaterial("#ffd18a", {
    roughness: 0.4,
    metalness: 0.02,
    emissive: new THREE.Color("#ff9c2b"),
    emissiveIntensity: 1.4,
  });
  const windowHot = propMaterial("#fff3d6", {
    roughness: 0.32,
    metalness: 0.02,
    emissive: new THREE.Color("#ffd584"),
    emissiveIntensity: 2.7,
  });
  const lampWarm = propMaterial("#fff7e6", {
    roughness: 0.2,
    metalness: 0.02,
    emissive: new THREE.Color("#ffe3a6"),
    emissiveIntensity: 3.4,
  });
  const lampRed = propMaterial("#ff6b55", {
    roughness: 0.3,
    metalness: 0.05,
    emissive: new THREE.Color("#ff3a28"),
    emissiveIntensity: 2.4,
  });

  const put = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotation?: [number, number, number],
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (rotation) mesh.rotation.set(...rotation);
    train.add(mesh);
    return mesh;
  };

  /** Flat graphic panel on the side of a body; `depth` is its |z| offset. */
  const sideShape = (
    shape: THREE.Shape,
    material: THREE.Material,
    x: number,
    y: number,
    side: number,
    depth: number,
  ) => {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), material);
    mesh.position.set(x, y, side * depth);
    mesh.rotation.y = side > 0 ? 0 : Math.PI;
    train.add(mesh);
    return mesh;
  };

  const rod = (
    from: [number, number, number],
    to: [number, number, number],
    radius: number,
    material: THREE.Material,
  ) => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const direction = b.clone().sub(a);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, direction.length(), 6),
      material,
    );
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
    train.add(mesh);
  };

  const snowBlob = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
  ) => {
    const mesh = put(new THREE.SphereGeometry(1, 12, 8), snow, x, y, z);
    mesh.scale.set(rx, ry, rz);
  };

  const icicle = (x: number, y: number, z: number, length: number) => {
    put(
      new THREE.ConeGeometry(0.042, length, 5),
      ice,
      x,
      y - length * 0.5,
      z,
      [0, 0, Math.PI],
    );
  };

  // ---- Running gear ------------------------------------------------------
  const TRACK = 0.62;

  const wheel = (x: number, radius: number) => {
    for (const side of [-1, 1]) {
      const z = side * TRACK;
      put(
        new THREE.CylinderGeometry(radius, radius, 0.16, 18),
        wheelDark,
        x,
        radius,
        z,
        [Math.PI / 2, 0, 0],
      );
      // Polished tyre rim and hub on the outer face.
      put(
        new THREE.TorusGeometry(radius - 0.032, 0.038, 6, 22),
        rimSteel,
        x,
        radius,
        z + side * 0.085,
      );
      put(
        new THREE.CylinderGeometry(radius * 0.34, radius * 0.34, 0.08, 14),
        steel,
        x,
        radius,
        z + side * 0.095,
        [Math.PI / 2, 0, 0],
      );
      put(
        new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, 0.06, 10),
        red,
        x,
        radius,
        z + side * 0.14,
        [Math.PI / 2, 0, 0],
      );
    }
  };

  const bogie = (
    cx: number,
    wheelRadius: number,
    wheelbase: number,
    springs: number[],
  ) => {
    for (const dx of [-wheelbase, wheelbase]) wheel(cx + dx, wheelRadius);
    for (const side of [-1, 1]) {
      const z = side * (TRACK + 0.15);
      // Side frame bar riding above the axle line.
      put(
        trainExtrudeZ(
          trainRoundedRect(1.36, 0.2, 0.08, cx, 0.52),
          0.12,
          0.02,
          2,
          6,
        ),
        chassis,
        0,
        0,
        z,
      );
      for (const dx of [-wheelbase, wheelbase]) {
        // Journal box + axle end cap.
        put(
          new THREE.CylinderGeometry(0.105, 0.105, 0.1, 12),
          darkSteel,
          cx + dx,
          0.52,
          z + side * 0.055,
          [Math.PI / 2, 0, 0],
        );
        put(
          new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10),
          steel,
          cx + dx,
          0.52,
          z + side * 0.115,
          [Math.PI / 2, 0, 0],
        );
      }
      // Coil springs tucked under the frame.
      for (const dx of springs) {
        put(
          new THREE.CylinderGeometry(0.066, 0.066, 0.18, 10),
          steel,
          cx + dx,
          0.37,
          z,
        );
        for (const sy of [0.37, 0.43]) {
          put(
            new THREE.TorusGeometry(0.07, 0.018, 5, 12),
            darkSteel,
            cx + dx,
            sy,
            z,
          );
        }
      }
    }
  };

  // ---- Passenger coaches (Bernina-style, 7 cars) -------------------------
  const COACH_LENGTH = 3.4;
  const COACH_HALF = COACH_LENGTH / 2;
  const COACH_COUNT = 7;
  const COACH_PITCH = COACH_LENGTH + 0.22;
  /** Flat side plane of every extruded body; details sit just outside it. */
  const BODY_SIDE = 0.72;
  const DETAIL_Z = BODY_SIDE + 0.015;
  const coachCenters = Array.from(
    { length: COACH_COUNT },
    (_, index) => 1.12 - index * COACH_PITCH,
  );

  const addCoach = (cx: number, index: number) => {
    const bodyBottom = 0.58;
    const bodyTop = 2.36;
    put(
      trainExtrudeZ(
        trainRoundedRect(
          COACH_LENGTH,
          bodyTop - bodyBottom,
          0.17,
          cx,
          (bodyBottom + bodyTop) / 2,
        ),
        1.44,
        0.09,
        3,
        8,
      ),
      index % 2 === 0 ? red : redBright,
      0,
      0,
      0,
    );

    // Arched light-grey roof under a thick snow blanket.
    put(
      trainExtrudeX(
        trainArchShape(1.64, 2.32, 2.72, 0.12),
        COACH_LENGTH + 0.02,
        0.05,
        3,
        12,
      ),
      roofGrey,
      cx,
      0,
      0,
    );
    put(
      trainExtrudeX(
        trainArchShape(1.68, 2.3, 2.87, 0.08),
        COACH_LENGTH - 0.46,
        0.07,
        4,
        12,
      ),
      snow,
      cx,
      0,
      0,
    );
    snowBlob(cx - 0.98, 2.86, 0.04, 0.42, 0.17, 0.58);
    snowBlob(cx - 0.3, 2.9, -0.05, 0.36, 0.15, 0.5);
    snowBlob(cx + 0.42, 2.87, 0.06, 0.44, 0.18, 0.6);
    snowBlob(cx + 1.04, 2.84, -0.03, 0.38, 0.16, 0.55);
    snowBlob(cx - 1.52, 2.58, 0.0, 0.2, 0.17, 0.66);
    snowBlob(cx + 1.52, 2.58, 0.0, 0.2, 0.17, 0.66);
    for (const side of [-1, 1]) {
      snowBlob(cx - 0.55, 2.56, side * 0.66, 0.34, 0.15, 0.22);
      snowBlob(cx + 0.55, 2.54, side * 0.66, 0.3, 0.14, 0.2);
      const icicleXs = [-1.44, -1.06, -0.66, -0.22, 0.2, 0.62, 1.02, 1.42];
      const icicleLens = [0.17, 0.24, 0.13, 0.27, 0.16, 0.22, 0.12, 0.2];
      icicleXs.forEach((dx, i) => {
        icicle(
          cx + dx,
          2.31,
          side * 0.88,
          icicleLens[(i + (side > 0 ? 0 : 3)) % icicleLens.length],
        );
      });
    }

    // Underframe, slung equipment and bogies.
    put(
      trainExtrudeZ(
        trainRoundedRect(COACH_LENGTH - 0.16, 0.28, 0.08, cx, 0.55),
        0.98,
        0.03,
        2,
        6,
      ),
      chassis,
      0,
      0,
      0,
    );
    put(
      trainExtrudeZ(
        trainRoundedRect(0.78, 0.28, 0.07, cx - 0.2, 0.36),
        0.82,
        0.03,
        2,
        6,
      ),
      darkSteel,
      0,
      0,
      0,
    );
    for (const side of [-1, 1]) {
      put(
        new THREE.CylinderGeometry(0.125, 0.125, 0.64, 12),
        side > 0 ? steel : darkSteel,
        cx + 0.42,
        0.36,
        side * 0.26,
        [0, 0, Math.PI / 2],
      );
    }
    bogie(cx - 1.12, 0.27, 0.4, [-0.24, 0.24]);
    bogie(cx + 1.12, 0.27, 0.4, [-0.24, 0.24]);

    // Side panels, doors, panoramic lit windows and snow drip lines.
    for (const side of [-1, 1]) {
      // Skirt shadow, cream sill stripe, cantrail stripe.
      sideShape(
        trainRoundedRect(COACH_LENGTH - 0.26, 0.09, 0.02, 0, 0.68),
        redDark,
        cx,
        0,
        side,
        DETAIL_Z,
      );
      sideShape(
        trainRoundedRect(COACH_LENGTH - 0.2, 0.045, 0.018, 0, 1.44),
        cream,
        cx,
        0,
        side,
        DETAIL_Z,
      );
      sideShape(
        trainRoundedRect(COACH_LENGTH - 0.24, 0.04, 0.016, 0, 2.24),
        roofGrey,
        cx,
        0,
        side,
        DETAIL_Z,
      );

      // End doors with lit door windows and handles.
      for (const end of [-1, 1]) {
        const dx = end * 1.5;
        sideShape(
          trainRoundedRect(0.38, 1.62, 0.09, dx, 1.5),
          redDark,
          cx,
          0,
          side,
          DETAIL_Z + 0.004,
        );
        sideShape(
          trainRoundedRect(0.31, 1.55, 0.07, dx, 1.5),
          redBright,
          cx,
          0,
          side,
          DETAIL_Z + 0.016,
        );
        sideShape(
          trainRoundedRect(0.2, 0.36, 0.06, dx, 1.95),
          redDark,
          cx,
          0,
          side,
          DETAIL_Z + 0.028,
        );
        sideShape(
          trainRoundedRect(0.15, 0.31, 0.045, dx, 1.95),
          windowAmber,
          cx,
          0,
          side,
          DETAIL_Z + 0.04,
        );
        sideShape(
          trainRoundedRect(0.09, 0.15, 0.03, dx - 0.015, 2.01),
          windowHot,
          cx,
          0,
          side,
          DETAIL_Z + 0.052,
        );
        sideShape(
          trainRoundedRect(0.028, 0.14, 0.014, dx - end * 0.09, 1.56),
          steel,
          cx,
          0,
          side,
          DETAIL_Z + 0.052,
        );
      }

      // Four big panoramic windows per side, warm and softly layered.
      for (const dx of [-0.93, -0.31, 0.31, 0.93]) {
        sideShape(
          trainRoundedRect(0.585, 0.69, 0.14, dx, 1.84),
          redDark,
          cx,
          0,
          side,
          DETAIL_Z + 0.006,
        );
        sideShape(
          trainRoundedRect(0.52, 0.62, 0.105, dx, 1.84),
          windowAmber,
          cx,
          0,
          side,
          DETAIL_Z + 0.026,
        );
        sideShape(
          trainRoundedRect(0.33, 0.26, 0.075, dx - 0.045, 1.97),
          windowHot,
          cx,
          0,
          side,
          DETAIL_Z + 0.046,
        );
        sideShape(
          trainRoundedRect(0.25, 0.08, 0.035, dx + 0.07, 1.67),
          windowHot,
          cx,
          0,
          side,
          DETAIL_Z + 0.046,
        );
      }
    }
  };

  coachCenters.forEach((cx, index) => addCoach(cx, index));

  // Flexible gangways + couplers bridging the gaps between vehicles.
  const addGangway = (x: number) => {
    put(
      trainExtrudeZ(trainRoundedRect(0.24, 1.5, 0.08, 0, 1.5), 1.02, 0.04, 2, 6),
      chassis,
      x,
      0,
      0,
    );
    for (const dx of [-0.09, 0, 0.09]) {
      put(new THREE.BoxGeometry(0.045, 1.56, 1.1), darkSteel, x + dx, 1.5, 0);
    }
    put(new THREE.BoxGeometry(0.3, 0.12, 0.24), chassis, x, 0.5, 0);
  };
  addGangway((3.0 + coachCenters[0] + COACH_HALF) / 2);
  for (let i = 0; i < coachCenters.length - 1; i += 1) {
    addGangway((coachCenters[i] + coachCenters[i + 1]) / 2);
  }

  // ---- Locomotive: red CP-style cab unit --------------------------------
  const hull = new THREE.Shape();
  hull.moveTo(3.0, 0.6);
  hull.lineTo(3.0, 2.58);
  hull.quadraticCurveTo(3.0, 2.66, 3.12, 2.66);
  hull.lineTo(6.42, 2.66);
  hull.bezierCurveTo(7.5, 2.64, 8.48, 2.31, 9.13, 1.82);
  hull.bezierCurveTo(9.52, 1.52, 9.6, 1.08, 9.22, 0.8);
  hull.lineTo(8.82, 0.62);
  hull.lineTo(3.0, 0.6);
  put(trainExtrudeZ(hull, 1.44, 0.1, 4, 20), red, 0, 0, 0);

  // Raised cab roof and snow-capped hood.
  put(
    trainExtrudeX(trainArchShape(1.48, 2.56, 2.98, 0.12), 1.96, 0.05, 3, 12),
    red,
    5.96,
    0,
    0,
  );
  put(
    trainExtrudeX(trainArchShape(1.56, 2.54, 3.12, 0.1), 1.68, 0.07, 4, 12),
    snow,
    6.02,
    0,
    0,
  );
  snowBlob(5.48, 3.08, 0.05, 0.36, 0.16, 0.52);
  snowBlob(5.98, 3.12, -0.04, 0.4, 0.17, 0.56);
  snowBlob(6.5, 3.08, 0.05, 0.38, 0.16, 0.5);
  // Rounded drifts curling over the ends of the cab-roof cap.
  snowBlob(5.23, 2.68, 0.02, 0.19, 0.19, 0.62);
  snowBlob(6.84, 2.68, 0, 0.19, 0.18, 0.58);

  put(
    trainExtrudeX(trainArchShape(1.62, 2.58, 2.86, 0.1), 1.78, 0.07, 4, 12),
    snow,
    3.98,
    0,
    0,
  );
  snowBlob(3.28, 2.82, 0.04, 0.34, 0.16, 0.56);
  snowBlob(3.86, 2.87, -0.05, 0.4, 0.17, 0.6);
  snowBlob(4.46, 2.82, 0.04, 0.36, 0.16, 0.55);
  // Rounded snow drifts curling over both ends of the hood cap.
  snowBlob(3.14, 2.68, 0, 0.19, 0.18, 0.62);
  snowBlob(4.83, 2.68, 0, 0.19, 0.18, 0.62);

  // Exhaust stack, horn cluster and bell emerging from the cab-roof snow.
  put(new THREE.CylinderGeometry(0.095, 0.125, 0.3, 12), chassis, 4.95, 2.78, 0);
  put(
    new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12),
    darkSteel,
    4.95,
    2.93,
    0,
  );
  for (const side of [-1, 1]) {
    put(
      new THREE.CylinderGeometry(0.045, 0.085, 0.34, 10),
      brass,
      6.66,
      3.1,
      side * 0.24,
      [0, 0, -1.28],
    );
  }
  put(new THREE.CylinderGeometry(0.075, 0.1, 0.16, 12), brass, 6.5, 3.14, 0);
  put(new THREE.SphereGeometry(0.08, 10, 8), brass, 6.5, 3.22, 0);

  // Frame, fuel tank, air reservoirs and three-axle trucks.
  put(
    trainExtrudeZ(trainRoundedRect(7.02, 0.26, 0.09, 6.24, 0.58), 0.98, 0.03, 2, 6),
    chassis,
    0,
    0,
    0,
  );
  put(
    trainExtrudeZ(trainRoundedRect(1.95, 0.56, 0.17, 6.24, 0.38), 0.84, 0.1, 3, 8),
    chassis,
    0,
    0,
    0,
  );
  for (const side of [-1, 1]) {
    put(
      new THREE.CylinderGeometry(0.135, 0.135, 0.9, 14),
      darkSteel,
      8.02,
      0.4,
      side * 0.38,
      [0, 0, Math.PI / 2],
    );
    for (const bx of [7.72, 8.32]) {
      put(
        new THREE.TorusGeometry(0.14, 0.022, 6, 14),
        steel,
        bx,
        0.4,
        side * 0.38,
        [0, Math.PI / 2, 0],
      );
    }
  }
  bogie(4.05, 0.33, 0.48, [-0.36, 0, 0.36]);
  bogie(8.42, 0.33, 0.48, [-0.36, 0, 0.36]);

  // Snow-capped pilot / snowplow with couplings and air hoses.
  const plow = new THREE.Shape();
  plow.moveTo(8.86, 0.64);
  plow.lineTo(9.96, 0.34);
  plow.quadraticCurveTo(10.03, 0.24, 9.9, 0.14);
  plow.lineTo(9.28, 0.07);
  plow.lineTo(8.86, 0.5);
  plow.closePath();
  put(trainExtrudeZ(plow, 1.42, 0.045, 2, 10), chassis, 0, 0, 0);
  for (const side of [-1, 1]) {
    put(
      new THREE.BoxGeometry(0.5, 0.05, 0.025),
      cream,
      9.33,
      0.39,
      side * 0.765,
      [0, 0, -0.56],
    );
    put(
      new THREE.BoxGeometry(0.14, 0.06, 0.04),
      lampWarm,
      9.66,
      0.32,
      side * 0.6,
      [0, 0, -0.56],
    );
  }
  snowBlob(9.48, 0.52, 0, 0.44, 0.13, 0.6);
  snowBlob(9.9, 0.41, 0, 0.15, 0.11, 0.5);
  put(new THREE.BoxGeometry(0.34, 0.13, 0.2), chassis, 10.02, 0.4, 0);
  put(new THREE.BoxGeometry(0.12, 0.2, 0.3), darkSteel, 10.2, 0.4, 0);

  // Dual sealed-beam headlights low on the nose plus a nose-crest lamp.
  for (const side of [-1, 1]) {
    put(
      new THREE.CylinderGeometry(0.125, 0.145, 0.12, 16),
      steel,
      9.4,
      1.63,
      side * 0.34,
      [0, 0, Math.PI / 2],
    );
    put(
      new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16),
      lampWarm,
      9.475,
      1.63,
      side * 0.34,
      [0, 0, Math.PI / 2],
    );
  }
  put(
    new THREE.CylinderGeometry(0.13, 0.16, 0.22, 14),
    steel,
    8.03,
    2.5,
    0,
    [0, 0, -1.27],
  );
  put(
    new THREE.CylinderGeometry(0.105, 0.105, 0.05, 14),
    lampWarm,
    8.16,
    2.54,
    0,
    [0, 0, -1.27],
  );

  // Twin cab windshields reclining on the nose slope.
  for (const side of [-1, 1]) {
    put(
      new THREE.BoxGeometry(0.5, 0.035, 0.36),
      glassDark,
      7.12,
      2.7,
      side * 0.34,
      [0, 0, -0.14],
    );
    put(
      new THREE.BoxGeometry(0.54, 0.03, 0.4),
      steel,
      7.115,
      2.688,
      side * 0.34,
      [0, 0, -0.14],
    );
  }

  // Snow drifted along the nose crest, flanking the nose lamp.
  snowBlob(7.66, 2.56, 0, 0.34, 0.1, 0.68);
  snowBlob(8.56, 2.29, 0.04, 0.36, 0.09, 0.6);
  snowBlob(9.14, 1.95, -0.02, 0.2, 0.075, 0.48);

  // Flank details: livery bands, portholes, cab door, windows, snow & rails.
  const numberBoardTexture = makeTrainNumberBoardTexture();
  const numberBoardMaterial = new THREE.MeshBasicMaterial({
    map: numberBoardTexture,
    toneMapped: false,
    fog: false,
  });
  const numberBoardIconGeometry = (z: number, rotationY: number) => {
    const geometry = new THREE.PlaneGeometry(0.56, 0.16);
    geometry.rotateY(rotationY);
    geometry.translate(6.42, 2.53, z);
    return geometry;
  };
  const numberBoards = mergeGeometries([
    numberBoardIconGeometry(0.742, 0),
    numberBoardIconGeometry(-0.742, Math.PI),
  ]);
  if (numberBoards) {
    const mesh = new THREE.Mesh(numberBoards, numberBoardMaterial);
    train.add(mesh);
  }

  for (const side of [-1, 1]) {
    // Blue mid-body band with yellow and cream pin-striping.
    const blueBand = new THREE.Shape();
    blueBand.moveTo(3.04, 1.3);
    blueBand.lineTo(8.82, 1.3);
    blueBand.lineTo(8.5, 1.6);
    blueBand.lineTo(3.04, 1.6);
    blueBand.closePath();
    put(
      trainExtrudeZ(blueBand, 0.03, 0.012, 2, 4),
      stripeBlue,
      0,
      0,
      side * 0.735,
    );
    sideShape(
      trainRoundedRect(5.6, 0.04, 0.015, 5.95, 1.445),
      stripeYellow,
      0,
      0,
      side,
      0.772,
    );
    sideShape(
      trainRoundedRect(5.44, 0.04, 0.015, 5.8, 1.635),
      cream,
      0,
      0,
      side,
      0.768,
    );
    sideShape(
      trainRoundedRect(5.86, 0.075, 0.02, 5.93, 0.93),
      cream,
      0,
      0,
      side,
      DETAIL_Z + 0.008,
    );

    // Chrome-rimmed portholes along the hood.
    for (const dx of [3.62, 4.24, 4.86]) {
      put(
        new THREE.CylinderGeometry(0.165, 0.165, 0.05, 18),
        glassDark,
        dx,
        1.93,
        side * 0.735,
        [Math.PI / 2, 0, 0],
      );
      put(new THREE.TorusGeometry(0.18, 0.045, 8, 22), steel, dx, 1.93, side * 0.755);
      put(
        new THREE.BoxGeometry(0.11, 0.022, 0.02),
        glassDark,
        dx + 0.1,
        2.02,
        side * 0.772,
        [0, 0, -0.7],
      );
    }

    // Cab door with seam, grab handle and lit door window.
    sideShape(
      trainRoundedRect(0.48, 1.78, 0.09, 5.58, 1.6),
      redDark,
      0,
      0,
      side,
      0.733,
    );
    sideShape(
      trainRoundedRect(0.4, 1.7, 0.07, 5.58, 1.6),
      redBright,
      0,
      0,
      side,
      0.75,
    );
    sideShape(
      trainRoundedRect(0.3, 0.42, 0.08, 5.58, 2.16),
      steel,
      0,
      0,
      side,
      0.768,
    );
    sideShape(
      trainRoundedRect(0.24, 0.36, 0.06, 5.58, 2.16),
      windowAmber,
      0,
      0,
      side,
      0.788,
    );
    sideShape(
      trainRoundedRect(0.14, 0.14, 0.04, 5.58, 2.24),
      windowHot,
      0,
      0,
      side,
      0.806,
    );
    sideShape(
      trainRoundedRect(0.035, 0.17, 0.016, 5.7, 1.72),
      steel,
      0,
      0,
      side,
      0.802,
    );

    // Twin lit cab windows in bright chrome frames.
    for (const dx of [6.18, 6.68]) {
      sideShape(
        trainRoundedRect(0.47, 0.5, 0.1, dx, 2.17),
        steel,
        0,
        0,
        side,
        0.736,
      );
      sideShape(
        trainRoundedRect(0.4, 0.43, 0.08, dx, 2.17),
        windowAmber,
        0,
        0,
        side,
        0.756,
      );
      sideShape(
        trainRoundedRect(0.26, 0.18, 0.06, dx - 0.04, 2.27),
        windowHot,
        0,
        0,
        side,
        0.776,
      );
    }

    // Nose handrails and cab grab irons.
    for (const [from, to] of [
      [
        [6.95, 2.02, side * 0.825],
        [8.85, 1.86, side * 0.825],
      ],
      [
        [6.95, 1.76, side * 0.825],
        [8.95, 1.62, side * 0.825],
      ],
    ] as Array<[[number, number, number], [number, number, number]]>) {
      rod(from, to, 0.027, steel);
    }
    for (const [px, py] of [
      [6.96, 2.02],
      [7.8, 1.96],
      [8.64, 1.88],
      [9.03, 1.78],
    ] as const) {
      rod([px, py, side * 0.825], [px, py - 0.26, side * 0.79], 0.024, steel);
    }
    rod([5.87, 1.16, side * 0.8], [5.87, 1.92, side * 0.8], 0.026, steel);
    rod([5.68, 1.16, side * 0.8], [5.68, 1.5, side * 0.8], 0.024, steel);

    // Icicles on the hood and cab roof eaves.
    const hoodIcicles: Array<[number, number]> = [
      [3.16, 0.2],
      [3.52, 0.13],
      [3.9, 0.25],
      [4.28, 0.14],
      [4.64, 0.2],
      [4.92, 0.11],
    ];
    hoodIcicles.forEach(([dx, len], i) => {
      icicle(dx, 2.58, side * 0.85, len * (side > 0 ? 1 : i % 2 === 0 ? 0.8 : 1.1));
    });
    const cabIcicles: Array<[number, number]> = [
      [5.26, 0.14],
      [5.64, 0.24],
      [6.02, 0.12],
      [6.42, 0.22],
      [6.78, 0.13],
    ];
    cabIcicles.forEach(([dx, len], i) => {
      icicle(dx, 2.54, side * 0.82, len * (side > 0 ? 1 : i % 2 === 0 ? 1.15 : 0.85));
    });

    // Red marker lamps on the rear corners.
    put(
      new THREE.CylinderGeometry(0.075, 0.085, 0.06, 12),
      darkSteel,
      2.9,
      2.02,
      side * 0.52,
      [0, 0, Math.PI / 2],
    );
    put(
      new THREE.CylinderGeometry(0.05, 0.05, 0.045, 12),
      lampRed,
      2.86,
      2.02,
      side * 0.52,
      [0, 0, Math.PI / 2],
    );
  }

  // ---- Towed "Merry Christmas" banner -----------------------------------
  const tailX = coachCenters[coachCenters.length - 1] - COACH_HALF;
  const bannerLength = 10.4;
  const bannerHeight = 2.6;
  const bannerLeadX = tailX - 1.35;
  const bannerCenterX = bannerLeadX - bannerLength / 2;
  const bannerBaseY = 2.78;
  const bannerGeometry = new THREE.PlaneGeometry(bannerLength, bannerHeight, 30, 4);
  const bannerPosition = bannerGeometry.attributes.position;
  for (let i = 0; i < bannerPosition.count; i += 1) {
    const x = bannerPosition.getX(i);
    const u = (x + bannerLength / 2) / bannerLength; // 0 trailing, 1 leading
    const ripple = Math.sin(u * Math.PI * 2.4 + 0.45);
    bannerPosition.setZ(
      i,
      ripple * (0.06 + 0.4 * (1 - u)) + Math.sin(u * 9.5) * 0.03,
    );
    bannerPosition.setY(
      i,
      bannerPosition.getY(i) - 0.17 * Math.sin(Math.PI * u),
    );
  }
  bannerGeometry.computeVertexNormals();
  const bannerMaterial = new THREE.MeshBasicMaterial({
    map: makeTrainBannerTexture(),
    transparent: true,
    alphaTest: 0.05,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const banner = new THREE.Mesh(bannerGeometry, bannerMaterial);
  banner.position.set(bannerCenterX, bannerBaseY, 0);
  banner.renderOrder = 3;
  train.add(banner);

  // V-shaped bridle lines from the last carriage to the banner corners.
  for (const corner of [-1, 1]) {
    rod(
      [tailX, 2.02, 0],
      [bannerLeadX - 0.08, bannerBaseY + corner * bannerHeight * 0.43, 0],
      0.032,
      chassis,
    );
  }

  // Fold every opaque part into a handful of merged vertex-coloured meshes.
  // The textured banner and number boards use basic materials, so they stay
  // separate (one draw call each).
  mergePropGroup(train);

  train.scale.setScalar(ARCTIC_TRAIN_SCALE);
  train.position.set(0, 0.86, 0);
  root.add(train);

  // Clone the merged train's materials so opacity can fade independently of
  // the shared prop materials used everywhere else in the room. Fog is turned
  // off so the red livery and snow stay crisp at this distance.
  const materials: THREE.Material[] = [];
  root.traverse((object) => {
    object.layers.set(ARCTIC_LAYER);
    if (object instanceof THREE.Mesh) {
      object.castShadow = false;
      object.receiveShadow = false;
      const source = object.material;
      const sourceList = Array.isArray(source) ? source : [source];
      const clones = sourceList.map((material) => {
        const clone = material.clone();
        clone.transparent = true;
        clone.opacity = 0;
        if ("fog" in clone) (clone as { fog: boolean }).fog = false;
        materials.push(clone);
        return clone;
      });
      object.material = Array.isArray(source) ? clones : clones[0];
    }
  });

  train.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(train);

  return {
    root,
    train,
    materials,
    banner,
    bannerBaseY,
    front: bounds.max.x,
    back: bounds.min.x,
  };
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createWorld(canvas: HTMLCanvasElement): World {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const backdrop = makeBackdropTexture(
    LIGHT_PALETTE.backdropTop,
    LIGHT_PALETTE.backdropMid,
    LIGHT_PALETTE.backdropBottom,
  );
  scene.background = backdrop;
  scene.fog = new THREE.Fog(
    LIGHT_PALETTE.fog,
    LIGHT_PALETTE.fogNear,
    LIGHT_PALETTE.fogFar,
  );

  // Pulled far back so the whole crowd fits comfortably in the frame.
  const BASE_DISTANCE = 47.5;
  const MAX_DISTANCE = 90;
  const BASE_TARGET = new THREE.Vector3(0, 0.9, 0);
  const BASE_OFFSET_DIR = new THREE.Vector3(
    0,
    15 - BASE_TARGET.y,
    30,
  ).normalize();
  const distanceForAspect = (aspect: number) =>
    Math.min(
      MAX_DISTANCE,
      BASE_DISTANCE * Math.max(1, 0.95 / Math.max(0.01, aspect)),
    );

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 300);
  camera.position.set(0, 15, 30);
  // The main camera sees the distant arctic backdrop; the mirror camera below
  // stays on layer 0 so that background isn't rendered twice.
  camera.layers.enable(ARCTIC_LAYER);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(BASE_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 10;
  controls.maxDistance = MAX_DISTANCE;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = Math.PI / 2 - 0.08;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.7;
  controls.update();

  const hemi = new THREE.HemisphereLight(
    LIGHT_PALETTE.hemiSky,
    LIGHT_PALETTE.hemiGround,
    LIGHT_PALETTE.hemiIntensity,
  );
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(
    LIGHT_PALETTE.sun,
    LIGHT_PALETTE.sunIntensity,
  );
  sun.position.set(8, 16, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 3;
  scene.add(sun);

  const fill = new THREE.PointLight(
    LIGHT_PALETTE.fill,
    LIGHT_PALETTE.fillIntensity,
    60,
    1.6,
  );
  fill.position.set(-9, 6, -8);
  scene.add(fill);

  // Glossy floor: a real mirror pass so the characters reflect underneath,
  // with the grid and radial fade handled in the shader so the rim blends
  // straight into the backdrop.
  const mirror = new Reflector(new THREE.CircleGeometry(FLOOR_RADIUS, 128), {
    clipBias: 0.003,
    textureWidth: 1024,
    textureHeight: 1024,
    color: LIGHT_PALETTE.mirror,
    multisample: 4,
    shader: FLOOR_SHADER,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.renderOrder = -1;
  const mirrorMaterial = mirror.material as THREE.ShaderMaterial;
  mirrorMaterial.transparent = true;
  scene.add(mirror);

  // Render the reflection as a top-level pass instead of Reflector's nested
  // onBeforeRender render. A nested render gets its own Three render state
  // with a different lights-state version, which makes every lit material
  // miss the program cache on every main/mirror pass (~200 shader lookups a
  // frame). Top-level passes share one render state, so the cache stays warm.
  mirror.onBeforeRender = () => {};
  const mirrorCamera = new THREE.PerspectiveCamera();
  mirrorCamera.layers.set(0);
  const mirrorWorldPosition = new THREE.Vector3();
  const cameraWorldPosition = new THREE.Vector3();
  const mirrorRotation = new THREE.Matrix4();
  const mirrorNormal = new THREE.Vector3();
  const mirrorLookAt = new THREE.Vector3();
  const mirrorView = new THREE.Vector3();
  const mirrorTarget = new THREE.Vector3();
  const mirrorPlane = new THREE.Plane();
  const mirrorClipPlane = new THREE.Vector4();
  const mirrorQ = new THREE.Vector4();
  const mirrorTextureMatrix = mirrorMaterial.uniforms
    .textureMatrix.value as THREE.Matrix4;
  const MIRROR_CLIP_BIAS = 0.003;

  const renderReflection = () => {
    mirrorWorldPosition.setFromMatrixPosition(mirror.matrixWorld);
    cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    mirrorRotation.extractRotation(mirror.matrixWorld);
    // Reflector's plane normal is +Z in its local (unrotated) orientation.
    mirrorNormal.set(0, 0, 1).applyMatrix4(mirrorRotation);
    mirrorView.subVectors(mirrorWorldPosition, cameraWorldPosition);
    if (mirrorView.dot(mirrorNormal) > 0) return;

    mirrorView.reflect(mirrorNormal).negate();
    mirrorView.add(mirrorWorldPosition);
    mirrorRotation.extractRotation(camera.matrixWorld);
    mirrorLookAt.set(0, 0, -1).applyMatrix4(mirrorRotation);
    mirrorLookAt.add(cameraWorldPosition);
    mirrorTarget.subVectors(mirrorWorldPosition, mirrorLookAt);
    mirrorTarget.reflect(mirrorNormal).negate();
    mirrorTarget.add(mirrorWorldPosition);

    mirrorCamera.near = camera.near;
    mirrorCamera.far = camera.far;
    mirrorCamera.fov = camera.fov;
    mirrorCamera.aspect = camera.aspect;
    mirrorCamera.position.copy(mirrorView);
    mirrorCamera.up.set(0, 1, 0);
    mirrorCamera.up.applyMatrix4(mirrorRotation);
    mirrorCamera.up.reflect(mirrorNormal);
    mirrorCamera.lookAt(mirrorTarget);
    mirrorCamera.updateMatrixWorld();
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCamera.projectionMatrix.elements[8] *= -1;
    mirrorCamera.projectionMatrix.elements[12] *= -1;

    mirrorTextureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    mirrorTextureMatrix.multiply(mirrorCamera.projectionMatrix);
    mirrorTextureMatrix.multiply(mirrorCamera.matrixWorldInverse);
    mirrorTextureMatrix.multiply(mirror.matrixWorld);

    // Oblique near plane clips geometry below the floor from the reflection.
    mirrorPlane.setFromNormalAndCoplanarPoint(
      mirrorNormal,
      mirrorWorldPosition,
    );
    mirrorPlane.applyMatrix4(mirrorCamera.matrixWorldInverse);
    mirrorClipPlane.set(
      mirrorPlane.normal.x,
      mirrorPlane.normal.y,
      mirrorPlane.normal.z,
      mirrorPlane.constant,
    );
    const projection = mirrorCamera.projectionMatrix;
    mirrorQ.x =
      (Math.sign(mirrorClipPlane.x) + projection.elements[8]) /
      projection.elements[0];
    mirrorQ.y =
      (Math.sign(mirrorClipPlane.y) + projection.elements[9]) /
      projection.elements[5];
    mirrorQ.z = -1.0;
    mirrorQ.w = (1.0 + projection.elements[10]) / projection.elements[14];
    mirrorClipPlane.multiplyScalar(2.0 / mirrorClipPlane.dot(mirrorQ));
    projection.elements[2] = mirrorClipPlane.x;
    projection.elements[6] = mirrorClipPlane.y;
    projection.elements[10] = mirrorClipPlane.z + 1.0 - MIRROR_CLIP_BIAS;
    projection.elements[14] = mirrorClipPlane.w;

    const currentTarget = renderer.getRenderTarget();
    const shadowAutoUpdate = renderer.shadowMap.autoUpdate;
    mirror.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(mirror.getRenderTarget());
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, mirrorCamera);
    renderer.shadowMap.autoUpdate = shadowAutoUpdate;
    renderer.setRenderTarget(currentTarget);
    mirror.visible = true;
  };

  // Soft highlight under the character the pointer is over.
  const hoverMaterial = new THREE.MeshBasicMaterial({
    color: LIGHT_PALETTE.accent,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const hoverDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 36),
    hoverMaterial,
  );
  hoverDisc.rotation.x = -Math.PI / 2;
  hoverDisc.position.y = 0.03;
  hoverDisc.renderOrder = 3;
  hoverDisc.visible = false;
  scene.add(hoverDisc);

  // Saturated retro mosaic disco floor: a 4 x 4 block of 1m tiles with
  // dark purple seams and bright neon tiles that snap through a palette.
  const danceTileMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uHype: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uHype;
      varying vec2 vUv;

      vec3 neonPalette(float i) {
        float n = mod(i, 8.0);
        if (n < 1.0) return vec3(1.0, 0.08, 0.52);
        if (n < 2.0) return vec3(1.0, 0.09, 0.19);
        if (n < 3.0) return vec3(1.0, 0.55, 0.06);
        if (n < 4.0) return vec3(1.0, 0.92, 0.12);
        if (n < 5.0) return vec3(0.12, 0.95, 0.32);
        if (n < 6.0) return vec3(0.0, 0.9, 0.95);
        if (n < 7.0) return vec3(0.1, 0.28, 1.0);
        return vec3(0.62, 0.12, 1.0);
      }

      void main() {
        vec2 cellCoord = vUv * 4.0;
        vec2 cellId = floor(cellCoord);
        vec2 local = fract(cellCoord);
        float id = cellId.x + cellId.y * 4.0;

        // Each tile cycles its own palette index at a slightly different beat.
        float cellTime =
          uTime * (1.65 + 0.38 * mod(id, 3.0)) + id * 0.29 + cellId.y * 0.17;
        float beat = floor(cellTime);
        float idx = cellId.x * 3.0 + cellId.y * 5.0 + beat;
        vec3 tile = neonPalette(idx);

        // Brief warm flash right after a tile switches colour.
        float flash = 1.0 - smoothstep(0.0, 0.24, fract(cellTime));
        tile = mix(tile, vec3(1.0, 0.96, 0.86), flash * 0.22);

        // Subtle glossy sheen across the acrylic tile.
        float sheen = smoothstep(0.0, 0.6, local.x * 0.72 + (1.0 - local.y) * 0.52);
        tile *= 0.78 + 0.12 * sheen;

        // Dark purple seams + bright glassy bevel around each tile edge.
        vec2 edge = min(local, 1.0 - local);
        float borderDist = min(edge.x, edge.y);
        float inside = smoothstep(0.043, 0.064, borderDist);
        float bevel = 1.0 - smoothstep(0.043, 0.125, borderDist);
        vec3 seamColor = vec3(0.055, 0.016, 0.1);
        tile += vec3(0.14, 0.115, 0.19) * bevel * (0.8 + uHype * 0.28);
        tile *= 1.0 + uHype * 0.08;

        // Rotating ray sweeps catch tiles during a dance party.
        vec2 cellCenter = (cellId + 0.5) / 4.0 - 0.5;
        float sweep = pow(
          0.5 + 0.5 * sin(atan(cellCenter.y, cellCenter.x) * 3.0 - uTime * 3.6),
          2.0
        );
        tile *= 1.0 + uHype * sweep * 0.22;

        vec3 color = mix(seamColor, tile, inside);
        float pulse = 0.92 + 0.08 * sin(cellTime * 3.14159);
        float tileAlpha = (0.63 + 0.11 * uHype + uHype * sweep * 0.05) * pulse;
        float alpha = mix(0.86, tileAlpha, inside);
        gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.9));
      }
    `,
  });
  const danceTile = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    danceTileMaterial,
  );
  danceTile.rotation.x = -Math.PI / 2;
  danceTile.position.y = 0.034;
  danceTile.renderOrder = 2;
  danceTile.visible = false;
  scene.add(danceTile);
  let danceTileTime = 0;
  let danceTileHypeTarget = 0;

  // Mirror disco ball that lowers over the fixed dance floor during a party.
  const DISCO_BALL_LOW_Y = 4.4;
  const DISCO_BALL_HIGH_Y = 13.5;
  const discoLift = new THREE.Group();
  discoLift.position.set(DISCO_FLOOR.x, DISCO_BALL_HIGH_Y, DISCO_FLOOR.y);
  discoLift.visible = false;

  const discoBallMaterial = new THREE.MeshStandardMaterial({
    color: "#c6cfde",
    metalness: 0.72,
    roughness: 0.27,
    flatShading: true,
    emissive: "#20293a",
    emissiveIntensity: 0.4,
  });
  const discoBallMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.62, 2),
    discoBallMaterial,
  );
  discoBallMesh.castShadow = true;
  discoLift.add(discoBallMesh);

  const discoBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.632, 0.022, 6, 36),
    new THREE.MeshStandardMaterial({
      color: "#97a2b4",
      metalness: 0.85,
      roughness: 0.25,
    }),
  );
  discoBand.rotation.x = Math.PI / 2;
  discoLift.add(discoBand);

  // Tiny colored glints fixed around the ball like reflected dance lights.
  const glintColors = [
    "#ff4d6d",
    "#ffd166",
    "#5dff8a",
    "#4db8ff",
    "#ff6ee7",
    "#ffffff",
  ];
  const glintMaterials = glintColors.map(
    (color) =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.35,
        roughness: 0.3,
        metalness: 0.1,
        toneMapped: false,
      }),
  );
  const glintGeometry = new THREE.SphereGeometry(0.045, 8, 6);
  const GLINT_COUNT = 34;
  for (let i = 0; i < GLINT_COUNT; i += 1) {
    const y = 1 - (i / (GLINT_COUNT - 1)) * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * 2.399963;
    const glint = new THREE.Mesh(
      glintGeometry,
      glintMaterials[i % glintMaterials.length],
    );
    glint.position.set(
      Math.cos(theta) * ring * 0.635,
      y * 0.635,
      Math.sin(theta) * ring * 0.635,
    );
    glint.scale.setScalar(0.72 + (i % 3) * 0.16);
    discoLift.add(glint);
  }

  // Long thin suspension rod running upward out of the frame.
  const discoRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 14, 6),
    new THREE.MeshStandardMaterial({
      color: "#aeb7c4",
      metalness: 0.8,
      roughness: 0.3,
    }),
  );
  discoRod.position.y = 7.68;
  discoLift.add(discoRod);

  const discoBallLight = new THREE.PointLight("#b695ff", 0, 11, 2);
  discoBallLight.position.set(0, 0.15, 0.9);
  discoLift.add(discoBallLight);

  // Fake volumetric light rays fanning from the ball. These are soft additive
  // cones parented to the spinning rig, so they sweep the room for free —
  // no extra lights, shadow maps or render passes.
  const discoRays = new THREE.Group();
  const discoRayMaterials: THREE.ShaderMaterial[] = [];
  const DISCO_RAY_COLORS = [
    "#ff67dd",
    "#5cf4ff",
    "#ffe76a",
    "#72ff9e",
    "#b184ff",
    "#ff8266",
  ];
  const DISCO_RAY_COUNT = 12;
  const rayReduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (let i = 0; i < DISCO_RAY_COUNT; i += 1) {
    const azimuth =
      (i / DISCO_RAY_COUNT) * Math.PI * 2 + (i % 2 ? 0.16 : -0.1);
    // Tilt from straight down: some rays fall steeply, some graze outward.
    const tilt = 0.3 + ((i * 0.618) % 1) * 0.78;
    const verticalDrop = DISCO_BALL_LOW_Y - 0.18;
    const length = (verticalDrop / Math.cos(tilt)) * (0.9 + ((i * 0.37) % 1) * 0.1);
    const baseRadius = length * (0.17 + ((i * 0.53) % 1) * 0.08);
    const geometry = new THREE.ConeGeometry(baseRadius, length, 20, 1, true);
    // Move the apex (ball) to the cone's origin so beams pivot from the ball.
    geometry.translate(0, -length / 2, 0);
    const color = new THREE.Color(
      DISCO_RAY_COLORS[i % DISCO_RAY_COLORS.length],
    );
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      uniforms: {
        uColor: { value: color },
        uLength: { value: length },
        uSeed: { value: i * 1.37 },
        uTime: { value: 0 },
        uLevel: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uLength;
        varying float vAlong;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        void main() {
          vAlong = clamp(-position.y / uLength, 0.0, 1.0);
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDirW = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uSeed;
        uniform float uLevel;
        varying float vAlong;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        void main() {
          // Soft-facing falloff: brightest where the cone faces the camera,
          // disappearing at its silhouette so there are no hard edges.
          float facing = abs(dot(normalize(vNormalW), normalize(vViewDirW)));
          float soft = pow(facing, 1.7);
          float fadeNear = smoothstep(0.0, 0.08, vAlong);
          float fadeFar = 1.0 - smoothstep(0.58, 1.0, vAlong);
          float shimmer = 0.82 + 0.18 * sin(uTime * 2.1 + uSeed);
          float alpha = soft * fadeNear * fadeFar * shimmer * uLevel;
          gl_FragColor = vec4(uColor * (0.92 + soft * 0.5), alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.z = tilt;
    mesh.renderOrder = 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = azimuth;
    pivot.add(mesh);
    discoRays.add(pivot);
    discoRayMaterials.push(material);
  }
  discoRays.visible = false;
  discoLift.add(discoRays);

  scene.add(discoLift);

  let discoBallTargetY = DISCO_BALL_HIGH_Y;
  let discoBallSpin = 0;
  let discoRayTime = 0;

  // Soft blob shadow that grounds each character on the mirror floor.
  const blobGeometry = new THREE.CircleGeometry(0.4, 24);
  const blobMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });

  // Apply the palette to the floor shader and hover highlight.
  const floorUniforms = mirrorMaterial.uniforms;
  floorUniforms.color.value.set(LIGHT_PALETTE.mirror);
  floorUniforms.baseColor.value.set(LIGHT_PALETTE.floorBase);
  floorUniforms.gridColor.value.set(LIGHT_PALETTE.gridColor);
  floorUniforms.gridOpacity.value = LIGHT_PALETTE.gridOpacity;
  floorUniforms.reflectivity.value = LIGHT_PALETTE.reflectivity;
  floorUniforms.gridStart.value = LIGHT_PALETTE.gridStart;
  floorUniforms.gridEnd.value = LIGHT_PALETTE.gridEnd;
  floorUniforms.fadeStart.value = LIGHT_PALETTE.fadeStart;
  floorUniforms.fadeEnd.value = LIGHT_PALETTE.fadeEnd;

  // A retro espresso machine sits just outside the walking ring on the left.
  const coffeeMachine = buildCoffeeMachine();
  coffeeMachine.position.set(COFFEE_MACHINE.x, 0, COFFEE_MACHINE.y);
  coffeeMachine.rotation.y = COFFEE_MACHINE.rotation;
  scene.add(coffeeMachine);

  // Vending machine on the right and a row of potted plants along the back.
  const vendingMachine = buildVendingMachine();
  vendingMachine.position.set(VENDING_MACHINE.x, 0, VENDING_MACHINE.y);
  vendingMachine.rotation.y = VENDING_MACHINE.rotation;
  const vendingPickMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  const vendingHit = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 2.8, 1.55),
    vendingPickMaterial,
  );
  vendingHit.position.set(0, 1.4, 0.04);
  vendingHit.userData.vending = true;
  vendingMachine.add(vendingHit);
  scene.add(vendingMachine);
  const vendingPickTargets = [vendingHit];

  const plantRow = buildPlantRow();
  plantRow.group.position.set(PLANT_ROW.x, 0, PLANT_ROW.y);
  plantRow.group.rotation.y = PLANT_ROW.rotation;
  scene.add(plantRow.group);

  const christmasTree = buildChristmasTree();
  christmasTree.group.position.set(CHRISTMAS_TREE.x, 0, CHRISTMAS_TREE.y);
  christmasTree.group.rotation.y = CHRISTMAS_TREE.rotation;
  scene.add(christmasTree.group);

  const jukeboxTable = buildJukeboxTable();
  jukeboxTable.group.position.set(JUKEBOX_TABLE.x, 0, JUKEBOX_TABLE.y);
  jukeboxTable.group.rotation.y = JUKEBOX_TABLE.rotation;
  scene.add(jukeboxTable.group);

  // Distant winter train, tied to snow mode. It enters from beyond the frame
  // once Mainak has landed and loops continuously across the far background.
  const arctic = buildArcticTrain();
  scene.add(arctic.root);
  arctic.root.visible = false;
  let arcticTrainWanted = false;
  let arcticTrainOpacity = 0;
  let arcticTrainX: number | null = null;
  let arcticTrainParked = false;
  let arcticTrainTime = 0;
  /** Seconds still to wait before a freshly activated train starts its pass. */
  let arcticTrainDelay = 0;
  const trainViewDir = new THREE.Vector3();
  const trainViewPoint = new THREE.Vector3();

  const characters = new Map<string, CharacterRig>();
  const shadows = new Map<string, THREE.Mesh>();
  const characterGroups: THREE.Group[] = [];

  const vendingFront = {
    x: Math.sin(VENDING_MACHINE.rotation),
    y: Math.cos(VENDING_MACHINE.rotation),
  };
  const vendingRight = { x: vendingFront.y, y: -vendingFront.x };
  const activeCans = new Map<number, ActiveCan>();
  let nextCanId = 1;

  const world: World = {
    scene,
    camera,
    controls,
    raycaster: new THREE.Raycaster(),
    characterGroups,
    plantPickTargets: plantRow.targets,
    vendingPickTargets,
    christmasTreePickTargets: [christmasTree.hit],
    jukeboxPickTargets: [jukeboxTable.hit],
    width: 1,
    height: 1,
    autoFrame: true,

    addCharacter(id, look) {
      const rig = buildCharacter(look);
      rig.group.traverse((object) => {
        object.userData.agentId = id;
      });
      scene.add(rig.group);
      // Shadows live on the floor, not on the rig, so thrown characters can
      // tumble in the air while their shadow stays put underneath.
      const shadow = new THREE.Mesh(blobGeometry, blobMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0, 0.02, 0);
      scene.add(shadow);
      characters.set(id, rig);
      shadows.set(id, shadow);
      characterGroups.push(rig.group);
      return rig;
    },

    removeCharacter(id) {
      const rig = characters.get(id);
      if (rig) {
        scene.remove(rig.group);
        disposeRigGroup(rig.group);
        characters.delete(id);
        const index = characterGroups.indexOf(rig.group);
        if (index !== -1) characterGroups.splice(index, 1);
      }
      const shadow = shadows.get(id);
      if (shadow) {
        scene.remove(shadow);
        shadows.delete(id);
      }
    },

    placeHover(x, y, visible) {
      hoverDisc.visible = visible;
      if (visible) hoverDisc.position.set(x, 0.03, y);
    },

    placeShadow(id, x, z, height) {
      const shadow = shadows.get(id);
      if (!shadow) return;
      shadow.position.set(x, 0.02, z);
      shadow.scale.setScalar(1 / (1 + height * 0.55));
    },

    defaultView() {
      const distance = distanceForAspect(camera.aspect);
      return {
        position: BASE_TARGET.clone().addScaledVector(BASE_OFFSET_DIR, distance),
        target: BASE_TARGET.clone(),
      };
    },

    resize(width, height) {
      world.width = width;
      world.height = height;
      renderer.setSize(width, height, false);
      const aspect = width / Math.max(1, height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();

      // Portrait windows get a longer lens so the crowd still fits in frame.
      // Entrance animations drive the camera themselves and opt out of this.
      if (world.autoFrame) {
        const offset = camera.position.clone().sub(controls.target);
        const desired = distanceForAspect(aspect);
        if (Math.abs(offset.length() - desired) > 0.05) {
          offset.setLength(desired);
          camera.position.copy(controls.target).add(offset);
          controls.update();
        }
      }

      // Keep the reflection crisp without wasting fill rate.
      const size = Math.min(
        1024,
        Math.max(
          512,
          Math.round(
            Math.max(width, height) *
              Math.min(window.devicePixelRatio || 1, 1.5),
          ),
        ),
      );
      const target = mirror.getRenderTarget();
      if (target.width !== size) target.setSize(size, size);
    },

    dispenseCan() {
      const id = nextCanId++;
      const group = buildDrinkCan();
      const startX = VENDING_MACHINE.x + vendingFront.x * 0.82;
      const startZ = VENDING_MACHINE.y + vendingFront.y * 0.82;
      const jitter = (Math.random() - 0.5) * 0.46;
      const floorX =
        VENDING_MACHINE.x + vendingFront.x * 1.32 + vendingRight.x * jitter;
      const floorZ =
        VENDING_MACHINE.y + vendingFront.y * 1.32 + vendingRight.y * jitter;

      // Ballistic arc that leaves the slot and lands on the floor after
      // CAN_FLIGHT_TIME, then bounces a couple of times and settles.
      group.position.set(startX, CAN_START_HEIGHT, startZ);
      group.rotation.y = Math.random() * Math.PI * 2;
      scene.add(group);
      activeCans.set(id, {
        id,
        group,
        x: startX,
        y: CAN_START_HEIGHT,
        z: startZ,
        vx: (floorX - startX) / CAN_FLIGHT_TIME,
        vz: (floorZ - startZ) / CAN_FLIGHT_TIME,
        vy:
          (CAN_REST_Y -
            CAN_START_HEIGHT +
            0.5 * CAN_GRAVITY * CAN_FLIGHT_TIME * CAN_FLIGHT_TIME) /
          CAN_FLIGHT_TIME,
        spin: 5 + Math.random() * 4,
        floorX,
        floorY: floorZ,
        bounces: 0,
        resting: false,
      });
      return { id, floorX, floorY: floorZ };
    },

    collectCan(id) {
      const can = activeCans.get(id);
      if (!can) return;
      activeCans.delete(id);
      scene.remove(can.group);
      disposeObjectGroup(can.group);
    },

    showDanceTile(x, y, hype) {
      const moved =
        !danceTile.visible ||
        Math.hypot(danceTile.position.x - x, danceTile.position.z - y) >
          0.01;
      danceTile.position.set(x, 0.034, y);
      danceTile.visible = true;
      danceTileHypeTarget = hype ? 1 : 0;
      if (moved && !hype) {
        danceTileMaterial.uniforms.uHype.value = 0;
      }
    },

    hideDanceTile() {
      danceTile.visible = false;
      danceTileHypeTarget = 0;
      danceTileMaterial.uniforms.uHype.value = 0;
    },

    setDiscoBallLowered(lowered) {
      discoBallTargetY = lowered ? DISCO_BALL_LOW_Y : DISCO_BALL_HIGH_Y;
    },

    setChristmasLights(on) {
      for (const bulb of christmasTree.bulbs) {
        bulb.material.emissiveIntensity = on ? 2.25 : 0.03;
        bulb.material.color.copy(bulb.color);
        if (!on) bulb.material.color.multiplyScalar(0.42);
      }
      christmasTree.star.color.set(on ? "#ffe293" : "#b99745");
      christmasTree.star.emissiveIntensity = on ? 2.5 : 0.25;
      christmasTree.light.intensity = on ? 5.5 : 0;
    },

    setArcticTrainVisible(on) {
      arcticTrainWanted = on;
    },

    update(dt) {
      danceTileTime += dt;
      danceTileMaterial.uniforms.uTime.value = danceTileTime;
      const hype = danceTileMaterial.uniforms.uHype;
      hype.value +=
        (danceTileHypeTarget - hype.value) * Math.min(1, dt * 5);

      // Smoothly lower / raise the mirror ball and spin it while it hangs.
      const lift = Math.min(1, dt * 2.0);
      discoLift.position.y +=
        (discoBallTargetY - discoLift.position.y) * lift;
      const dropFactor = Math.max(
        0,
        Math.min(
          1,
          (DISCO_BALL_HIGH_Y - discoLift.position.y) /
            (DISCO_BALL_HIGH_Y - DISCO_BALL_LOW_Y),
        ),
      );
      discoLift.visible = dropFactor > 0.012;
      discoBallSpin += dt * (0.35 + dropFactor * 0.9);
      discoLift.rotation.y = discoBallSpin;
      discoBallLight.intensity = dropFactor * 2.4;

      // Rays fade in once the ball is nearly seated and fade out on the way up.
      const rayIn = Math.max(
        0,
        Math.min(1, (dropFactor - 0.8) / 0.18),
      );
      const rayLevel =
        rayIn * rayIn * (3 - 2 * rayIn) * (rayReduceMotion ? 0.6 : 1);
      discoRays.visible = rayLevel > 0.002;
      if (discoRays.visible) {
        discoRayTime += rayReduceMotion ? 0 : dt;
        for (const material of discoRayMaterials) {
          material.uniforms.uLevel.value = rayLevel * 0.2;
          material.uniforms.uTime.value = discoRayTime;
        }
      }

      const step = Math.min(dt, 0.05);
      for (const can of activeCans.values()) {
        if (can.resting) continue;
        can.vy -= CAN_GRAVITY * step;
        can.x += can.vx * step;
        can.y += can.vy * step;
        can.z += can.vz * step;
        can.group.rotation.y += can.spin * step;

        if (can.y <= CAN_REST_Y && can.vy < 0) {
          can.y = CAN_REST_Y;
          can.bounces += 1;
          if (can.bounces >= 3) {
            can.resting = true;
            can.x = can.floorX;
            can.z = can.floorY;
            can.vx = 0;
            can.vy = 0;
            can.vz = 0;
          } else {
            can.vy = -can.vy * 0.36;
            can.vx *= 0.55;
            can.vz *= 0.55;
            can.spin *= 0.7;
            if (can.vy < 0.35) {
              can.resting = true;
              can.x = can.floorX;
              can.z = can.floorY;
              can.vx = 0;
              can.vy = 0;
              can.vz = 0;
            }
          }
        }
        can.group.position.set(can.x, can.y, can.z);
      }

      // Distant winter train: waits a short beat after snow mode + landing,
      // starts well beyond the left edge, crosses the far background
      // left-to-right, then wraps while fully off-screen and keeps travelling
      // through the invisible gap so it always comes back around. Opacity
      // eases in after landing / snow-on, eases out when hidden, and fades
      // around both visible edges (sized from the live camera frustum so the
      // train never pops in, out, or wraps on screen). Motion freezes under
      // reduced-motion preferences, with the train parked mid-frame.
      camera.getWorldDirection(trainViewDir);
      const trainDepth = Math.max(
        20,
        trainViewPoint
          .set(0, 2.6, arctic.root.position.z)
          .sub(camera.position)
          .dot(trainViewDir),
      );
      const trainHalfWidth =
        Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) *
        trainDepth *
        camera.aspect;

      if (arcticTrainWanted && arcticTrainX === null) {
        if (rayReduceMotion) {
          // Park the whole train centred in the frame, held static.
          arcticTrainX = -(arctic.front + arctic.back) / 2;
          arcticTrainParked = true;
        } else {
          // Start well beyond the left frame edge for a long runway in.
          arcticTrainX =
            -trainHalfWidth - arctic.front - ARCTIC_TRAIN_START_LEAD;
          arcticTrainParked = false;
        }
        arcticTrainDelay = ARCTIC_TRAIN_START_DELAY;
        arcticTrainTime = 0;
        arctic.train.position.x = arcticTrainX;
      }
      if (arcticTrainWanted && arcticTrainDelay > 0) {
        arcticTrainDelay = Math.max(0, arcticTrainDelay - dt);
      }

      // The parked (reduced-motion) train waits out the delay before fading
      // in; the moving train's delay happens off-screen anyway.
      const arcticTrainFadeWanted =
        arcticTrainWanted && (!arcticTrainParked || arcticTrainDelay <= 0);
      arcticTrainOpacity = Math.max(
        0,
        Math.min(
          1,
          arcticTrainOpacity +
            (arcticTrainFadeWanted ? dt / 1.1 : -dt / 0.8),
        ),
      );

      if (!rayReduceMotion) {
        arcticTrainTime += dt;
        arctic.banner.rotation.x = Math.sin(arcticTrainTime * 1.7) * 0.045;
        arctic.banner.rotation.y =
          Math.sin(arcticTrainTime * 0.85 + 1.2) * 0.075;
        arctic.banner.position.y =
          arctic.bannerBaseY + Math.sin(arcticTrainTime * 1.25 + 0.4) * 0.07;
      }

      if (arcticTrainX !== null) {
        // Advance and wrap independently of visibility: while the train is in
        // the off-screen gap root.visible is false, and gating movement on it
        // used to freeze the train just past the right edge before the wrap.
        const trainPassActive =
          !arcticTrainParked &&
          arcticTrainDelay <= 0 &&
          (arcticTrainWanted || arcticTrainOpacity > 0.002);
        if (trainPassActive) {
          arcticTrainX += ARCTIC_TRAIN_SPEED * dt;
          if (
            arcticTrainX + arctic.back >
            trainHalfWidth + ARCTIC_TRAIN_WRAP_CLEARANCE
          ) {
            arcticTrainX =
              -trainHalfWidth - arctic.front - ARCTIC_TRAIN_START_LEAD;
          }
          arctic.train.position.x = arcticTrainX;
        }

        const trainFrontX = arcticTrainX + arctic.front;
        const trainBackX = arcticTrainX + arctic.back;
        const trainFadeIn = arcticTrainParked
          ? 1
          : smoothstep(-trainHalfWidth - 4, -trainHalfWidth + 20, trainFrontX);
        const trainFadeOut = arcticTrainParked
          ? 1
          : 1 - smoothstep(trainHalfWidth - 18, trainHalfWidth + 8, trainBackX);
        const arcticOpacity =
          arcticTrainOpacity * trainFadeIn * trainFadeOut;
        for (const material of arctic.materials) {
          material.opacity = arcticOpacity;
        }
        arctic.root.visible = arcticOpacity > 0.002;
      } else {
        arctic.root.visible = false;
      }

      // Fully hidden after being switched off: reset so the next activation
      // replays the delayed entry from the far-back starting point.
      if (!arcticTrainWanted && arcticTrainOpacity <= 0.002) {
        arcticTrainOpacity = 0;
        arcticTrainX = null;
        arcticTrainParked = false;
        arcticTrainDelay = 0;
        for (const material of arctic.materials) {
          material.opacity = 0;
        }
        arctic.root.visible = false;
      }
    },

    render() {
      // When controls are disabled the camera is being driven manually (an
      // entrance fly-through or a character drag), so leave it untouched.
      if (controls.enabled) controls.update();
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      renderReflection();
      renderer.render(scene, camera);
    },

    dispose() {
      controls.dispose();
      mirror.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          if (!SHARED_GEOMETRIES.has(object.geometry)) {
            geometries.add(object.geometry);
          }
          const material = object.material;
          if (Array.isArray(material)) {
            material.forEach((m) => {
              if (!SHARED_MATERIALS.has(m)) materials.add(m);
            });
          } else if (!SHARED_MATERIALS.has(material)) {
            materials.add(material);
          }
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      backdrop.dispose();
      renderer.dispose();
    },
  };

  // Christmas tree greets visitors with its lights already on.
  world.setChristmasLights(true);
  return world;
}

/* -------------------------------------------------------------------------- */
/* Small rotating portrait used by the full-screen profile                    */
/* -------------------------------------------------------------------------- */

export interface Portrait {
  resize(width: number, height: number): void;
  /** Swap the previewed character without recreating the WebGL context. */
  setLook(look: Look): void;
  render(dt: number): void;
  dispose(): void;
}

export function createPortrait(
  canvas: HTMLCanvasElement,
  look: Look,
): Portrait {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 1.6, 5.1);
  camera.lookAt(0, 0.98, 0);

  scene.add(
    new THREE.HemisphereLight("#ffffff", "#555555", 1.3),
  );

  const key = new THREE.DirectionalLight("#fff6e6", 2.3);
  key.position.set(2.6, 4.4, 3.4);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.camera.left = -3;
  key.shadow.camera.right = 3;
  key.shadow.camera.top = 3;
  key.shadow.camera.bottom = -3;
  scene.add(key);

  // The rim light picks up the character's outfit colour.
  const rim = new THREE.DirectionalLight(look.outfit, 1.2);
  rim.position.set(-3, 2.4, -3);
  scene.add(rim);

  const mountRig = (nextLook: Look): CharacterRig => {
    const next = buildCharacter(nextLook);
    next.leftArm.rotation.z = 0.16;
    next.rightArm.rotation.z = -0.16;
    scene.add(next.group);
    return next;
  };
  let currentLook = look;
  let rig = mountRig(look);

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 48),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.01;
  scene.add(disc);

  let angle = 0;

  return {
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    setLook(nextLook) {
      if (nextLook === currentLook) return;
      currentLook = nextLook;
      scene.remove(rig.group);
      disposeRigGroup(rig.group);
      rig = mountRig(nextLook);
      rim.color.set(nextLook.outfit);
    },
    render(dt) {
      angle += dt * 0.5;
      rig.group.rotation.y = Math.sin(angle) * 0.95;
      rig.group.position.y = Math.sin(angle * 2) * 0.014;
      rig.head.rotation.y = Math.sin(angle * 0.7) * 0.12;
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          if (!SHARED_GEOMETRIES.has(object.geometry)) {
            object.geometry.dispose();
          }
          const material = object.material;
          if (Array.isArray(material)) {
            material.forEach((m) => {
              if (!SHARED_MATERIALS.has(m)) m.dispose();
            });
          } else if (!SHARED_MATERIALS.has(material)) {
            material.dispose();
          }
        }
      });
      renderer.dispose();
    },
  };
}
