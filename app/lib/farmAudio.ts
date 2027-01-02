// Client-only audio engine for the Stardew-style portfolio page.
//
// - Music: "Spring Morning" by Spaceyyy (Cozy Music Lite), an exact-bar
//   seamless loop. It is the only mutable part: auto-started on a fresh visit
//   and played/paused only through its own nav Music button.
// - SFX: short "Cozy Farm SFX" clips (Bramble & Byte) played on clicks and
//   hovered controls, plus the People-door sound from Kenney's "RPG Audio"
//   (CC0). They are constant while the portfolio page is mounted —
//   independent of the music toggle and the site-wide mute.
//
// Lives outside React so short click sounds can finish even after a link has
// navigated to another route. Nothing here runs on any other page, and
// nothing autoplays (SFX only fire from real user input).

export type FarmSfxName =
  | "ui-click"
  | "ui-hover"
  | "ui-confirm"
  | "ui-back"
  | "dialogue-blip"
  | "menu-open"
  | "people-open"
  | "shop-bell"
  | "sell-coins";

const SFX_FILES: Record<FarmSfxName, string> = {
  "ui-click": "ui-click.wav",
  "ui-hover": "ui-hover.wav",
  "ui-confirm": "ui-confirm.wav",
  "ui-back": "ui-back.wav",
  "dialogue-blip": "dialogue-blip.wav",
  "menu-open": "menu-open.wav",
  "people-open": "people-open.wav",
  "shop-bell": "shop-bell.wav",
  "sell-coins": "sell-coins.wav",
};

const SFX_VOLUME: Record<FarmSfxName, number> = {
  "ui-click": 0.22,
  "ui-hover": 0.055,
  "ui-confirm": 0.26,
  "ui-back": 0.24,
  "dialogue-blip": 0.26,
  "menu-open": 0.24,
  "people-open": 0.3,
  "shop-bell": 0.26,
  "sell-coins": 0.26,
};

/** Optional `data-sfx="…"` attribute values on links/buttons. */
const DATA_SFX_MAP: Record<string, FarmSfxName> = {
  click: "ui-click",
  hover: "ui-hover",
  confirm: "ui-confirm",
  back: "ui-back",
  dialogue: "dialogue-blip",
  menu: "menu-open",
  people: "people-open",
  door: "people-open",
  bell: "shop-bell",
  coins: "sell-coins",
};

const MUSIC_OGG = "/music/spring-morning.ogg";
const MUSIC_M4A = "/music/spring-morning.m4a";
const SFX_BASE = "/sfx";
const MUSIC_VOLUME = 0.35;
const MUSIC_FADE_IN_MS = 900;
const MUSIC_FADE_OUT_MS = 350;
const HOVER_COOLDOWN_MS = 90;

let enabled = false;
let generation = 0;
let sfxActive = false;
let music: HTMLAudioElement | null = null;
let fadeTimer: number | null = null;
let sfxListenersAttached = false;
let musicVisibilityAttached = false;
let preloadPrimed = false;
let lastHoverEl: Element | null = null;
let lastHoverAt = 0;

function clearFadeTimer(): void {
  if (fadeTimer !== null) {
    window.clearInterval(fadeTimer);
    fadeTimer = null;
  }
}

/** Fade the current music element to `target`, cancelling any previous fade. */
function fadeMusicTo(
  audio: HTMLAudioElement,
  target: number,
  ms: number,
  onDone?: () => void,
): void {
  clearFadeTimer();
  const from = audio.volume;
  if (ms <= 0) {
    try {
      audio.volume = target;
    } catch {
      // Ignore volume errors on detached elements.
    }
    onDone?.();
    return;
  }
  const startedAt = performance.now();
  const timer = window.setInterval(() => {
    if (music !== audio) {
      // A newer enable/disable took over; drop this element quietly.
      window.clearInterval(timer);
      if (fadeTimer === timer) fadeTimer = null;
      try {
        audio.pause();
      } catch {
        // Ignore.
      }
      return;
    }
    const progress = Math.min(1, (performance.now() - startedAt) / ms);
    const value = from + (target - from) * progress;
    try {
      audio.volume = Math.min(1, Math.max(0, value));
    } catch {
      // Ignore.
    }
    if (progress >= 1) {
      window.clearInterval(timer);
      if (fadeTimer === timer) fadeTimer = null;
      onDone?.();
    }
  }, 30);
  fadeTimer = timer;
}

function playSfx(name: FarmSfxName): void {
  // SFX are constant on the portfolio page: neither the music toggle nor the
  // site-wide mute affects them.
  if (!sfxActive || typeof Audio === "undefined") return;
  try {
    const audio = new Audio(`${SFX_BASE}/${SFX_FILES[name]}`);
    audio.preload = "auto";
    audio.volume = SFX_VOLUME[name];
    void audio.play().catch(() => {});
  } catch {
    // Audio can be unavailable in restricted contexts; stay silent.
  }
}

/** Play a named SFX (used by the Sound toggle for its own confirm/back blips). */
export function playFarmSfx(name: FarmSfxName): void {
  playSfx(name);
}

function controlForTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>("[data-sfx], a[href], button");
  if (!el) return null;
  if (!el.closest(".sd-page")) return null;
  if (el.hasAttribute("data-farm-toggle")) return null;
  if (
    (el instanceof HTMLButtonElement && el.disabled) ||
    el.getAttribute("aria-disabled") === "true"
  ) {
    return null;
  }
  return el;
}

function sfxForElement(el: HTMLElement): FarmSfxName | null {
  const key = el.dataset.sfx;
  if (key === "none") return null;
  if (key && key in DATA_SFX_MAP) return DATA_SFX_MAP[key];
  return el.tagName === "A" || el.tagName === "BUTTON" ? "ui-click" : null;
}

function onDocumentClick(event: MouseEvent): void {
  if (event.button !== 0) return;
  const el = controlForTarget(event.target);
  if (!el) return;
  const name = sfxForElement(el);
  if (name) playSfx(name);
}

function onDocumentPointerOver(event: PointerEvent): void {
  // Touch/pen "hover" is just a tap preview; keep hover blips mouse-only.
  if (event.pointerType !== "mouse") return;
  const el = controlForTarget(event.target);
  if (!el) {
    lastHoverEl = null;
    return;
  }
  if (el === lastHoverEl) return;
  lastHoverEl = el;
  const now = performance.now();
  if (now - lastHoverAt < HOVER_COOLDOWN_MS) return;
  lastHoverAt = now;
  playSfx("ui-hover");
}

function onDocumentPointerOut(event: PointerEvent): void {
  if (!lastHoverEl) return;
  const next = event.relatedTarget;
  if (next instanceof Node && lastHoverEl.contains(next)) return;
  const el = controlForTarget(event.target);
  if (el === lastHoverEl) lastHoverEl = null;
}

function onVisibilityChange(): void {
  if (!enabled || !music) return;
  try {
    if (document.visibilityState === "hidden") music.pause();
    else void music.play().catch(() => {});
  } catch {
    // Ignore media errors.
  }
}

function onFirstInteraction(): void {
  if (preloadPrimed) return;
  preloadPrimed = true;
  window.removeEventListener("pointerdown", onFirstInteraction, true);
  window.removeEventListener("keydown", onFirstInteraction, true);
  preloadSfx();
}

type FarmSfxWindow = Window & { __sdFarmSfxCleanup?: () => void };

/**
 * Constant UI SFX for the portfolio page: attach click/hover listeners as soon
 * as the page mounts (independent of the music toggle). Audio files warm up on
 * the first pointer/key input so the initial page load stays light.
 */
export function startFarmSfx(): void {
  if (typeof window === "undefined" || sfxActive) return;
  const w = window as FarmSfxWindow;
  // A hot-reloaded copy of this module replaces the file without unmounting
  // the page, so drop listeners left by the previous copy before attaching
  // new ones. Otherwise stale copies keep playing their old sound mapping.
  w.__sdFarmSfxCleanup?.();
  w.__sdFarmSfxCleanup = stopFarmSfx;
  sfxActive = true;
  if (!sfxListenersAttached) {
    sfxListenersAttached = true;
    document.addEventListener("click", onDocumentClick);
    document.addEventListener("pointerover", onDocumentPointerOver);
    document.addEventListener("pointerout", onDocumentPointerOut);
  }
  preloadPrimed = false;
  window.addEventListener("pointerdown", onFirstInteraction, true);
  window.addEventListener("keydown", onFirstInteraction, true);
}

/** Remove the portfolio SFX listeners when the page unmounts. */
export function stopFarmSfx(): void {
  if (typeof window === "undefined") return;
  sfxActive = false;
  preloadPrimed = true;
  window.removeEventListener("pointerdown", onFirstInteraction, true);
  window.removeEventListener("keydown", onFirstInteraction, true);
  if (sfxListenersAttached) {
    sfxListenersAttached = false;
    document.removeEventListener("click", onDocumentClick);
    document.removeEventListener("pointerover", onDocumentPointerOver);
    document.removeEventListener("pointerout", onDocumentPointerOut);
  }
  lastHoverEl = null;
  const w = window as FarmSfxWindow;
  if (w.__sdFarmSfxCleanup === stopFarmSfx) {
    delete w.__sdFarmSfxCleanup;
  }
}

function attachMusicVisibility(): void {
  if (musicVisibilityAttached) return;
  musicVisibilityAttached = true;
  document.addEventListener("visibilitychange", onVisibilityChange);
}

function detachMusicVisibility(): void {
  if (!musicVisibilityAttached) return;
  musicVisibilityAttached = false;
  document.removeEventListener("visibilitychange", onVisibilityChange);
}

function preloadSfx(): void {
  if (typeof Audio === "undefined") return;
  for (const file of Object.values(SFX_FILES)) {
    try {
      const audio = new Audio(`${SFX_BASE}/${file}`);
      audio.preload = "auto";
      audio.load();
    } catch {
      // Ignore preload failures; individual plays still try.
    }
  }
}

/**
 * Source order for the loop: Ogg Vorbis where the browser can decode it,
 * otherwise the AAC/M4A fallback (older Safari, iOS < 18.4). The other file is
 * always kept as a retry in case a browser advertises Ogg but fails to decode.
 */
function musicCandidates(): string[] {
  let oggFirst = true;
  try {
    const probe = new Audio();
    const ogg = probe.canPlayType('audio/ogg; codecs="vorbis"');
    const m4a = probe.canPlayType('audio/mp4; codecs="mp4a.40.2"');
    if (!ogg && m4a) oggFirst = false;
  } catch {
    oggFirst = true;
  }
  return oggFirst ? [MUSIC_OGG, MUSIC_M4A] : [MUSIC_M4A, MUSIC_OGG];
}

function isUnsupportedSourceError(error: unknown, audio: HTMLAudioElement): boolean {
  if (audio.error?.code === 4) return true; // MEDIA_ERR_SRC_NOT_SUPPORTED
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";
  return name === "NotSupportedError";
}

/** How long a started element gets to prove that playback really began. */
const START_CONFIRM_TIMEOUT_MS = 1200;

function isActuallyPlaying(audio: HTMLAudioElement): boolean {
  try {
    return !audio.paused && !audio.ended && audio.currentTime > 0.02;
  } catch {
    return false;
  }
}

/**
 * Resolve true once `audio.currentTime` is really advancing (playback truly
 * started); resolve false if the play attempt failed or the element sat at 0
 * for the whole timeout (some Safari versions resolve play() without actually
 * starting when autoplay is blocked).
 */
function waitForPlaybackStart(
  audio: HTMLAudioElement,
  timeoutMs: number,
  hasFailed: () => boolean,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearInterval(poll);
      window.clearTimeout(timeout);
      audio.removeEventListener("playing", onProgress);
      audio.removeEventListener("timeupdate", onProgress);
      audio.removeEventListener("error", onError);
      resolve(ok);
    };
    const checkProgress = () => {
      if (hasFailed()) {
        finish(false);
        return;
      }
      try {
        if (!audio.paused && !audio.ended && audio.currentTime > 0.02) {
          finish(true);
        }
      } catch {
        finish(false);
      }
    };
    const onProgress = () => checkProgress();
    const onError = () => finish(false);
    const poll = window.setInterval(checkProgress, 40);
    const timeout = window.setTimeout(() => finish(false), timeoutMs);
    audio.addEventListener("playing", onProgress);
    audio.addEventListener("timeupdate", onProgress);
    audio.addEventListener("error", onError);
    checkProgress();
  });
}

/**
 * Start (or verify) the looping music. Tries Ogg first and falls back to M4A
 * when a source is unsupported. Resolves true only when playback is actually
 * progressing; resolves false when the browser blocked it (typically unmuted
 * autoplay before the first user gesture) or no source could play.
 *
 * Must be called synchronously inside a user gesture for the gesture to count;
 * audio.play() is invoked before the first await.
 */
export async function enableFarmAudio(): Promise<boolean> {
  if (typeof window === "undefined" || typeof Audio === "undefined") return false;

  if (enabled && music) {
    if (isActuallyPlaying(music)) return true;
    // Paused or stalled without real progress: discard it and rebuild fresh
    // below (a new element started inside the gesture is the most reliable).
    const stale = music;
    music = null;
    enabled = false;
    detachMusicVisibility();
    clearFadeTimer();
    try {
      stale.pause();
    } catch {
      // Ignore.
    }
  } else if (music) {
    try {
      music.pause();
    } catch {
      // Ignore.
    }
    music = null;
  }
  clearFadeTimer();

  // Any disable()/newer enable() while play() is pending supersedes this call.
  const request = ++generation;

  for (const source of musicCandidates()) {
    if (request !== generation) return false;

    let audio: HTMLAudioElement | null = null;
    let playError: unknown = null;
    let playFailed = false;
    try {
      audio = new Audio(source);
      audio.loop = true;
      audio.preload = "auto";
      audio.volume = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise.catch((error: unknown) => {
          playError = error;
          playFailed = true;
        });
      }
    } catch (error) {
      playError = error;
      playFailed = true;
    }
    if (!audio) continue;

    const started = await waitForPlaybackStart(
      audio,
      START_CONFIRM_TIMEOUT_MS,
      () => playFailed,
    );

    if (request !== generation) {
      try {
        audio.pause();
      } catch {
        // Ignore.
      }
      return false;
    }
    if (!started) {
      const unsupported =
        audio.error?.code === 4 ||
        (playError !== null && isUnsupportedSourceError(playError, audio));
      try {
        audio.pause();
      } catch {
        // Ignore.
      }
      if (unsupported) continue;
      return false;
    }

    music = audio;
    enabled = true;
    fadeMusicTo(audio, MUSIC_VOLUME, MUSIC_FADE_IN_MS);
    attachMusicVisibility();
    return true;
  }

  return false;
}

/**
 * True only while the loop element is genuinely progressing. Browsers that
 * claim to play (paused=false) while stuck at t=0 are treated as not playing
 * so gesture retries keep trying.
 */
export function isFarmAudioPlaying(): boolean {
  if (!enabled || !music) return false;
  return isActuallyPlaying(music);
}

/** Fade out and stop the music. UI SFX are untouched (they are constant). */
export function disableFarmAudio(): void {
  generation += 1;
  enabled = false;
  detachMusicVisibility();
  const audio = music;
  if (!audio) return;
  fadeMusicTo(audio, 0, MUSIC_FADE_OUT_MS, () => {
    if (music !== audio) return;
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // Ignore.
    }
    music = null;
  });
}

/** Whether the looping track / SFX are currently switched on (tests/debug). */
export function isFarmAudioEnabled(): boolean {
  return enabled;
}

// Dev-only: tear down document listeners when Turbopack swaps in a new copy of
// this module during Fast Refresh, so older SFX maps cannot keep firing.
const hot = (import.meta as ImportMeta & { hot?: { dispose?: (cb: () => void) => void } })
  .hot;
hot?.dispose?.(() => {
  stopFarmSfx();
});
