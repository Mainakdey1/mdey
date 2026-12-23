// Three.js world for the People space: a grey gradient backdrop and a glossy
// grey floor with a procedural grid that reflects the characters and melts
// into the backdrop at its edges.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import {
  buildCharacter,
  SHARED_GEOMETRIES,
  type CharacterRig,
} from "./character";
import type { Look } from "./look";
import {
  COFFEE_MACHINE,
  FLOOR_RADIUS,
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
  backdropTop: "#5a5f66",
  backdropMid: "#353940",
  backdropBottom: "#17191d",
  fog: "#353940",
  fogNear: 55,
  fogFar: 130,
  floorBase: "#3a3e45",
  mirror: "#ffffff",
  reflectivity: 0.46,
  gridColor: "#14171b",
  gridOpacity: 0.5,
  gridStart: 14,
  gridEnd: 30,
  fadeStart: 30,
  fadeEnd: 80,
  hemiSky: "#ffffff",
  hemiGround: "#4a4a4a",
  hemiIntensity: 1.15,
  sun: "#ffffff",
  sunIntensity: 2.2,
  fill: "#ffffff",
  fillIntensity: 0.3,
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

/** Dispose a character rig's own materials and non-shared geometries. */
function disposeRigGroup(group: THREE.Group) {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (!SHARED_GEOMETRIES.has(object.geometry)) object.geometry.dispose();
    const material = object.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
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

  return group;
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

  return group;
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
  return { group: row, targets };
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
  const BASE_DISTANCE = 33.5;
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

    update(dt) {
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
    },

    render() {
      // When controls are disabled the camera is being driven manually (an
      // entrance fly-through or a character drag), so leave it untouched.
      if (controls.enabled) controls.update();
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
          if (Array.isArray(material)) material.forEach((m) => materials.add(m));
          else materials.add(material);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      backdrop.dispose();
      renderer.dispose();
    },
  };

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
          if (Array.isArray(material)) material.forEach((m) => m.dispose());
          else material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
