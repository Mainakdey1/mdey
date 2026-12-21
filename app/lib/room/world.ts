// Three.js world for the People space: a grey gradient backdrop and a glossy
// grey floor with a procedural grid that reflects the characters and melts
// into the backdrop at its edges.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import {
  buildCharacter,
  rarityColor,
  SHARED_GEOMETRIES,
  type CharacterRig,
  type Look,
} from "./character";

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
  backdropTop: "#90959a",
  backdropMid: "#6b7076",
  backdropBottom: "#3d4145",
  fog: "#6b7076",
  fogNear: 55,
  fogFar: 130,
  floorBase: "#6d7278",
  mirror: "#ffffff",
  reflectivity: 0.5,
  gridColor: "#34383d",
  gridOpacity: 0.42,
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
  addCharacter(id: string, look: Look): CharacterRig;
  placeHover(x: number, y: number, visible: boolean): void;
  /** Keep a character's ground shadow under them (and smaller when airborne). */
  placeShadow(id: string, x: number, z: number, height: number): void;
  resize(width: number, height: number): void;
  render(): void;
  dispose(): void;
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
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 300);
  camera.position.set(0, 15, 30);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.9, 0);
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
  const FLOOR_RADIUS = 120;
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

    resize(width, height) {
      world.width = width;
      world.height = height;
      renderer.setSize(width, height, false);
      const aspect = width / Math.max(1, height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();

      // Portrait windows get a longer lens so the crowd still fits in frame.
      const offset = camera.position.clone().sub(controls.target);
      const desired = Math.min(
        MAX_DISTANCE,
        BASE_DISTANCE * Math.max(1, 0.95 / aspect),
      );
      if (Math.abs(offset.length() - desired) > 0.05) {
        offset.setLength(desired);
        camera.position.copy(controls.target).add(offset);
        controls.update();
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
      controls.update();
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

  const rarity = rarityColor(look.rarity);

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

  const rim = new THREE.DirectionalLight(rarity, 1.2);
  rim.position.set(-3, 2.4, -3);
  scene.add(rim);

  const rig = buildCharacter(look);
  rig.leftArm.rotation.z = 0.16;
  rig.rightArm.rotation.z = -0.16;
  scene.add(rig.group);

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
