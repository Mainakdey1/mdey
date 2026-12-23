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
import { COFFEE_MACHINE, FLOOR_RADIUS } from "./scene";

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
  render(): void;
  dispose(): void;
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

  const characters = new Map<string, CharacterRig>();
  const shadows = new Map<string, THREE.Mesh>();
  const characterGroups: THREE.Group[] = [];

  const world: World = {
    scene,
    camera,
    controls,
    raycaster: new THREE.Raycaster(),
    characterGroups,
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
