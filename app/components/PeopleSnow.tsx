"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

const STORAGE_KEY = "mdey-snow-enabled";
const SYNC_EVENT = "mdey-snow-preference";
let memoryPreference = true;

function readSnowPreference() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "1") {
      memoryPreference = true;
      return true;
    }
    if (stored === "0") {
      memoryPreference = false;
      return false;
    }
  } catch {
    // localStorage can be unavailable in privacy-restricted contexts.
  }
  return memoryPreference;
}

function subscribeSnowPreference(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(SYNC_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(SYNC_EVENT, onStoreChange);
  };
}

/**
 * Shared holiday mode preference for snow and the Christmas tree lights.
 * Defaults on for the season; persisted across visits and synced across tabs.
 */
export function useSnowMode() {
  const enabled = useSyncExternalStore(
    subscribeSnowPreference,
    readSnowPreference,
    () => true,
  );
  const setEnabled = useCallback((next: boolean) => {
    memoryPreference = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Keep the in-memory preference for this tab.
    }
    window.dispatchEvent(new Event(SYNC_EVENT));
  }, []);
  return [enabled, setEnabled] as const;
}

interface SnowLayer {
  share: number;
  rMin: number;
  rMax: number;
  soft: number;
  alpha: number;
  speedMin: number;
  speedMax: number;
  sway: number;
  wind: number;
}

/**
 * Four depth layers modelled after LeetCode's seasonal snowfall: soft out-of-
 * focus bokeh, distant tiny flakes, medium flakes, and a few fast near ones.
 */
const LAYERS: SnowLayer[] = [
  {
    share: 0.04,
    rMin: 7.5,
    rMax: 12.5,
    soft: 0.95,
    alpha: 0.09,
    speedMin: 10,
    speedMax: 18,
    sway: 8,
    wind: 0.3,
  },
  {
    share: 0.46,
    rMin: 0.7,
    rMax: 1.15,
    soft: 0.55,
    alpha: 0.6,
    speedMin: 22,
    speedMax: 34,
    sway: 4,
    wind: 0.55,
  },
  {
    share: 0.34,
    rMin: 1.2,
    rMax: 1.95,
    soft: 0.45,
    alpha: 0.82,
    speedMin: 38,
    speedMax: 56,
    sway: 7,
    wind: 0.8,
  },
  {
    share: 0.16,
    rMin: 2.2,
    rMax: 3.2,
    soft: 0.45,
    alpha: 0.78,
    speedMin: 58,
    speedMax: 82,
    sway: 9,
    wind: 1,
  },
];
const LAYER_CUMULATIVE = LAYERS.reduce<number[]>((sums, layer) => {
  sums.push((sums.at(-1) ?? 0) + layer.share);
  return sums;
}, []);

const FLAKE_RGB = "238,244,255";
/** Flakes per 10,000 CSS px² before quality scaling. */
const DENSITY = 3.5;
const MAX_FLAKES = 600;
const MIN_FLAKES = 28;

interface QualityTier {
  share: number;
  dprCap: number;
  fps: number;
}

/** Drops flake count, pixel ratio, and frame rate when work gets expensive. */
const QUALITY_TIERS: QualityTier[] = [
  { share: 1, dprCap: 1.5, fps: 30 },
  { share: 0.65, dprCap: 1.25, fps: 24 },
  { share: 0.45, dprCap: 1, fps: 20 },
];

function pickLayer() {
  const roll = Math.random();
  for (let i = 0; i < LAYER_CUMULATIVE.length; i++) {
    if (roll <= LAYER_CUMULATIVE[i]) return i;
  }
  return LAYERS.length - 1;
}

function lerp(min: number, max: number, t: number) {
  return min + (max - min) * t;
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function initialTier() {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowMemory = (nav.deviceMemory ?? 8) <= 4;
  const fewCores = (nav.hardwareConcurrency ?? 8) <= 4;
  return coarse || lowMemory || fewCores ? 1 : 0;
}

/**
 * Full-viewport Canvas 2D snowfall over the People room. One canvas, four
 * pre-rendered flake sprites, typed-array particles, a 30 FPS ceiling, and
 * automatic quality reduction keep it inexpensive next to the 3D scene.
 * It sits above the scene but below the glass UI controls.
 */
interface PeopleSnowProps {
  enabled: boolean;
  /** Freeze flakes in place (e.g. while a full-screen app covers the room). */
  paused?: boolean;
}

interface SnowControls {
  pause(): void;
  resume(): void;
}

export default function PeopleSnow({
  enabled,
  paused = false,
}: PeopleSnowProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const teardownTimerRef = useRef<number | null>(null);
  const snowControlsRef = useRef<SnowControls | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) return;
    if (teardownTimerRef.current !== null) {
      window.clearTimeout(teardownTimerRef.current);
      teardownTimerRef.current = null;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Typed-array particle state (index order is stable across quality steps).
    const xs = new Float32Array(MAX_FLAKES);
    const ys = new Float32Array(MAX_FLAKES);
    const radii = new Float32Array(MAX_FLAKES);
    const speeds = new Float32Array(MAX_FLAKES);
    const phases = new Float32Array(MAX_FLAKES);
    const phaseSpeeds = new Float32Array(MAX_FLAKES);
    const layers = new Uint8Array(MAX_FLAKES);
    const sprites: HTMLCanvasElement[] = [];

    let width = 0;
    let height = 0;
    let dpr = 1;
    let left = 0;
    let top = 0;
    let tier = initialTier();
    let activeCount = 0;
    let initialized = false;
    let raf = 0;
    let lastDrawAt = 0;
    let elapsed = 0;
    let slowSamples = 0;
    let goodSamples = 0;
    let lastTierChangeAt = 0;
    let pausedByApp = false;

    const pointer = { x: -9999, y: -9999, at: -1e9 };
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const buildSprites = () => {
      for (let index = 0; index < LAYERS.length; index++) {
        const layer = LAYERS[index];
        const sprite = document.createElement("canvas");
        const size = Math.ceil(layer.rMax * dpr * 2) + 4;
        sprite.width = size;
        sprite.height = size;
        const spriteCtx = sprite.getContext("2d");
        if (spriteCtx) {
          const center = size / 2;
          const radius = layer.rMax * dpr;
          const gradient = spriteCtx.createRadialGradient(
            center,
            center,
            0,
            center,
            center,
            radius,
          );
          gradient.addColorStop(0, `rgba(${FLAKE_RGB},${layer.alpha})`);
          gradient.addColorStop(
            Math.max(0, 1 - layer.soft),
            `rgba(${FLAKE_RGB},${layer.alpha})`,
          );
          gradient.addColorStop(1, `rgba(${FLAKE_RGB},0)`);
          spriteCtx.fillStyle = gradient;
          spriteCtx.fillRect(0, 0, size, size);
        }
        sprites[index] = sprite;
      }
    };

    const seedFlake = (index: number, spreadVertically: boolean) => {
      const layerIndex = pickLayer();
      const layer = LAYERS[layerIndex];
      layers[index] = layerIndex;
      radii[index] = lerp(layer.rMin, layer.rMax, Math.random());
      speeds[index] = lerp(layer.speedMin, layer.speedMax, Math.random());
      phases[index] = Math.random() * Math.PI * 2;
      phaseSpeeds[index] = 0.6 + Math.random() * 0.8;
      xs[index] = Math.random() * width;
      ys[index] = spreadVertically
        ? Math.random() * height
        : -radii[index] * 2 - Math.random() * 60;
    };

    const seedAll = (spreadVertically: boolean) => {
      for (let i = 0; i < MAX_FLAKES; i++) seedFlake(i, spreadVertically);
      initialized = true;
    };

    const updateActiveCount = () => {
      const quality = QUALITY_TIERS[tier];
      activeCount = Math.max(
        MIN_FLAKES,
        Math.min(
          MAX_FLAKES,
          Math.round((DENSITY * width * height * quality.share) / 10000),
        ),
      );
    };

    const resize = (force = false) => {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width));
      const nextHeight = Math.max(1, Math.round(rect.height));
      const nextDpr = Math.min(
        window.devicePixelRatio || 1,
        QUALITY_TIERS[tier].dprCap,
      );
      left = rect.left;
      top = rect.top;
      if (
        !force &&
        nextWidth === width &&
        nextHeight === height &&
        nextDpr === dpr
      ) {
        return;
      }

      if (initialized && width > 0 && height > 0) {
        const scaleX = nextWidth / width;
        const scaleY = nextHeight / height;
        for (let i = 0; i < MAX_FLAKES; i++) {
          xs[i] *= scaleX;
          ys[i] *= scaleY;
        }
      }
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildSprites();
      updateActiveCount();
      if (!initialized) seedAll(true);
    };

    const step = (dt: number) => {
      elapsed += dt;
      const wind =
        22 *
        (0.6 * Math.sin(elapsed * 0.13) +
          0.4 * Math.sin(elapsed * 0.37 + 1.3) +
          0.25);
      const pointerActive =
        pointer.at > 0 && performance.now() - pointer.at < 140;

      for (let i = 0; i < activeCount; i++) {
        const layer = LAYERS[layers[i]];
        const sway =
          layer.sway * Math.cos(elapsed * phaseSpeeds[i] + phases[i]);
        let dx = (wind * layer.wind + sway) * dt;

        if (pointerActive) {
          const px = xs[i] - pointer.x;
          const py = ys[i] - pointer.y;
          const distanceSq = px * px + py * py;
          if (distanceSq < 10000) {
            const force = 1 - Math.sqrt(distanceSq) / 100;
            dx += (px >= 0 ? 1 : -1) * force * force * 140 * dt;
            ys[i] -= force * force * 65 * dt;
          }
        }

        xs[i] += dx;
        ys[i] += speeds[i] * dt;

        const radius = radii[i];
        if (xs[i] < -radius * 2) xs[i] += width + radius * 4;
        else if (xs[i] > width + radius * 2) xs[i] -= width + radius * 4;

        if (ys[i] > height + radius * 2) {
          xs[i] = Math.random() * width;
          ys[i] = -radius * 2 - Math.random() * 48;
        }
      }
    };

    const draw = (count = activeCount) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const fadeHeight = Math.max(1, height * 0.1);
      const fadeStart = height - fadeHeight;
      for (let i = 0; i < count; i++) {
        const y = ys[i];
        const radius = radii[i];
        let alpha = 1;
        if (y > fadeStart) {
          alpha = Math.max(0, (height + radius - y) / (fadeHeight + radius));
        }
        if (alpha <= 0.01) continue;
        ctx.globalAlpha = alpha;
        const sprite = sprites[layers[i]];
        if (sprite) {
          ctx.drawImage(
            sprite,
            xs[i] - radius,
            y - radius,
            radius * 2,
            radius * 2,
          );
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawStatic = () => {
      const count = Math.max(MIN_FLAKES, Math.round(activeCount * 0.72));
      draw(count);
    };

    const applyTier = (nextTier: number) => {
      tier = Math.max(0, Math.min(QUALITY_TIERS.length - 1, nextTier));
      slowSamples = 0;
      goodSamples = 0;
      lastTierChangeAt = performance.now();
      resize(true);
      if (prefersReducedMotion()) drawStatic();
    };

    const tick = (now: number) => {
      if (motionQuery.matches || pausedByApp) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
      const quality = QUALITY_TIERS[tier];
      const interval = 1000 / quality.fps;
      if (lastDrawAt > 0 && now - lastDrawAt < interval - 2) return;

      const dt =
        lastDrawAt > 0
          ? Math.min(0.1, (now - lastDrawAt) / 1000)
          : 1 / quality.fps;
      lastDrawAt = now;
      const workStart = performance.now();
      step(dt);
      draw();
      const workMs = performance.now() - workStart;

      if (now - lastTierChangeAt > 3000) {
        if (workMs > Math.max(3.5, interval * 0.3)) {
          slowSamples += 1;
          goodSamples = 0;
        } else if (workMs < interval * 0.12) {
          goodSamples += 1;
          slowSamples = 0;
        } else {
          slowSamples = 0;
        }

        if (slowSamples >= 12 && tier < QUALITY_TIERS.length - 1) {
          applyTier(tier + 1);
        } else if (
          goodSamples >= quality.fps * 5 &&
          tier > 0 &&
          now - lastTierChangeAt > 8000
        ) {
          applyTier(tier - 1);
        }
      }
    };

    const startLoop = () => {
      if (motionQuery.matches) {
        if (!pausedByApp) drawStatic();
        return;
      }
      if (pausedByApp) return;
      cancelAnimationFrame(raf);
      lastDrawAt = 0;
      raf = requestAnimationFrame(tick);
    };

    const pause = () => {
      pausedByApp = true;
      cancelAnimationFrame(raf);
      raf = 0;
      lastDrawAt = 0;
    };

    const resume = () => {
      pausedByApp = false;
      if (motionQuery.matches) {
        drawStatic();
        return;
      }
      if (!raf) {
        lastDrawAt = 0;
        raf = requestAnimationFrame(tick);
      }
    };

    const handleMotionChange = () => {
      if (motionQuery.matches) {
        cancelAnimationFrame(raf);
        raf = 0;
        drawStatic();
      } else {
        startLoop();
      }
    };

    const handleVisibility = () => {
      if (!document.hidden) lastDrawAt = 0;
    };

    const handleResize = () => {
      resize();
      if (motionQuery.matches && !pausedByApp) drawStatic();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || motionQuery.matches) return;
      pointer.x = event.clientX - left;
      pointer.y = event.clientY - top;
      pointer.at = performance.now();
    };

    const handlePointerLeave = () => {
      pointer.at = -1e9;
    };

    resize(true);
    drawStatic();

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(canvas);
    window.addEventListener("resize", handleResize);
    motionQuery.addEventListener("change", handleMotionChange);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.documentElement.addEventListener(
      "pointerleave",
      handlePointerLeave,
    );
    startLoop();
    const controls: SnowControls = { pause, resume };
    snowControlsRef.current = controls;

    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (snowControlsRef.current === controls) snowControlsRef.current = null;
      resizeObserver.disconnect();
      window.removeEventListener("resize", handleResize);
      motionQuery.removeEventListener("change", handleMotionChange);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        handlePointerLeave,
      );
      // Let the canvas fade out via CSS, then release its backing store.
      teardownTimerRef.current = window.setTimeout(() => {
        canvas.width = 0;
        canvas.height = 0;
        teardownTimerRef.current = null;
      }, 750);
    };
  }, [enabled]);

  // Freeze/resume without clearing the canvas when an in-room app covers it.
  useEffect(() => {
    if (!enabled) return;
    if (paused) snowControlsRef.current?.pause();
    else snowControlsRef.current?.resume();
  }, [enabled, paused]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="people-snow-canvas"
      data-enabled={enabled}
      data-paused={paused}
      className={`pointer-events-none absolute inset-0 z-10 h-full w-full transition-opacity duration-700 ease-out ${
        enabled ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}
