// Tiny synthesized chatter: a soft two-note chirp whenever two chibis strike
// up a conversation. Web Audio only: no assets, no dependencies, always on.

/** Pentatonic-ish notes (Hz) used to give each chibi a recognizable voice. */
const NOTES = [
  523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51,
];
/** Minimum gap between chirps so simultaneous chats don't pile up. */
const MIN_GAP_MS = 160;
/** Overall loudness of the chirps (kept low so it sits under everything). */
const MASTER_VOLUME = 0.06;

type WindowWithAudio = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

/** Deterministic note for a chibi seed. */
export function chatNote(seed: number) {
  const index = Math.abs(Math.floor(seed)) % NOTES.length;
  return NOTES[index];
}

/**
 * Lazily creates an AudioContext, unlocks it on user gestures, and plays
 * short synthesized chirps. A single instance lives for the People space.
 */
export class ChimePlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private detach: (() => void) | null = null;
  private lastPlay = 0;
  private muted = false;

  /**
   * Site-wide mute: silence existing chimes immediately and skip scheduling
   * new ones. The flag survives dispose() so a later attach starts muted.
   */
  setMuted(muted: boolean) {
    this.muted = muted;
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    try {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.value = muted ? 0 : MASTER_VOLUME;
    } catch {
      // The context may already be closed during route transitions.
    }
  }

  /** Start listening for a gesture that lets the browser play audio. */
  attach() {
    if (typeof window === "undefined" || this.detach) return;

    const unlock = () => this.resume();
    const onVisibility = () => {
      const ctx = this.ctx;
      if (!ctx) return;
      if (document.hidden) void ctx.suspend().catch(() => {});
      else this.resume();
    };

    window.addEventListener("pointerdown", unlock, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", unlock, { capture: true });
    window.addEventListener("touchstart", unlock, {
      capture: true,
      passive: true,
    });
    document.addEventListener("visibilitychange", onVisibility);

    this.detach = () => {
      window.removeEventListener("pointerdown", unlock, { capture: true });
      window.removeEventListener("keydown", unlock, { capture: true });
      window.removeEventListener("touchstart", unlock, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
    };

    // People is opened with a click, so audio can usually start right away;
    // otherwise the gesture listeners above unlock it at the first touch.
    this.resume();
  }

  /** Two quick notes, one per chibi, whenever a conversation begins. */
  playChat(seedA: number, seedB: number) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || ctx.state !== "running") return;

    const now = performance.now();
    if (now - this.lastPlay < MIN_GAP_MS) return;
    this.lastPlay = now;

    const first = chatNote(seedA);
    let second = chatNote(seedB);
    if (second === first) second = chatNote(seedB + 2);

    const start = ctx.currentTime + 0.01;
    this.blip(first, start, 0.11, -0.18);
    this.blip(second, start + 0.13, 0.14, 0.18);
  }

  /** Short UI click for hovering any dock or header icon. */
  playHover() {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || ctx.state !== "running") return;
    const master = this.master;
    if (!master) return;
    const start = ctx.currentTime + 0.005;
    for (const note of HOVER_CLICK) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.from, start + note.delay);
      if (note.to !== note.from) {
        osc.frequency.exponentialRampToValueAtTime(
          note.to,
          start + note.delay + note.duration,
        );
      }
      gain.gain.setValueAtTime(0.0001, start + note.delay);
      gain.gain.exponentialRampToValueAtTime(
        note.gain ?? 0.8,
        start + note.delay + 0.006,
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        start + note.delay + note.duration,
      );
      osc.connect(gain);
      gain.connect(master);
      osc.start(start + note.delay);
      osc.stop(start + note.delay + note.duration + 0.02);
    }
  }

  /** Close the audio context and release gesture listeners. */
  dispose() {
    this.detach?.();
    this.detach = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    if (ctx) void ctx.close().catch(() => {});
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;

    const w = window as WindowWithAudio;
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }

  private resume() {
    const ctx = this.ensure();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  }

  private blip(freq: number, at: number, duration: number, pan: number) {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, at);
    // A tiny upward chirp gives the blip a playful, chibi-like voice.
    osc.frequency.exponentialRampToValueAtTime(freq * 1.07, at + 0.045);

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.9, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);

    osc.connect(gain);
    if (typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(master);
    } else {
      gain.connect(master);
    }

    osc.start(at);
    osc.stop(at + duration + 0.02);
  }
}

/* -------------------------------------------------------------------------- */
/* Per-icon hover clicks                                                      */
/* -------------------------------------------------------------------------- */

interface HoverNote {
  type: OscillatorType;
  from: number;
  to: number;
  delay: number;
  duration: number;
  gain?: number;
}

/** The home tile's warm rising tick — reused by every icon hover. */
const HOVER_CLICK: HoverNote[] = [
  { type: "triangle", from: 392, to: 523.25, delay: 0, duration: 0.075 },
];

/** Shared player for the People space. */
export const chime = new ChimePlayer();
