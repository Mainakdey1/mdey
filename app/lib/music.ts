// Music for Tron mode.
//
// "The Grid" by Daft Punk is a commercial recording, so it is not bundled with
// this site. If you own a copy, drop it at `public/music/the-grid.mp3` and the
// player loops it automatically. When that file is missing, it falls back to
// "Grid Protocol" — an original ambient synth piece written here and generated
// live with the Web Audio API (no audio files, no copyright issues).
//
// The module is a tiny external store: call `startTronMusic()` / `stopTronMusic()`
// and subscribe with `subscribeTronMusic` to show the "now playing" state in UI.

export type MusicMode = "off" | "track" | "synth";

export interface MusicState {
  mode: MusicMode;
  title: string;
}

export const OFF_MUSIC: MusicState = { mode: "off", title: "" };

const TRACK_URL = "/music/the-grid.mp3";
const TRACK_TITLE = "The Grid — Daft Punk";
const SYNTH_TITLE = "Grid Protocol (synth homage)";

type Listener = (state: MusicState) => void;

let state: MusicState = OFF_MUSIC;
const listeners = new Set<Listener>();

function emit(next: MusicState) {
  state = next;
  listeners.forEach((listener) => listener(state));
}

export function getTronMusic(): MusicState {
  return state;
}

export function subscribeTronMusic(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/* -------------------------------------------------------------------------- */
/* Synth engine ("Grid Protocol")                                             */
/* -------------------------------------------------------------------------- */

const BPM = 96;
const STEP_DUR = 60 / BPM / 2; // one eighth note
const STEPS_PER_CHORD = 16; // two bars of 4/4
const LOOKAHEAD_SEC = 0.25;

interface Chord {
  bass: number;
  pad: number[];
  arp: number[];
}

// A moody i–VI–III–VII loop in D minor (MIDI note numbers).
const CHORDS: Chord[] = [
  {
    bass: 38, // D2
    pad: [50, 57, 62, 65], // D3 A3 D4 F4
    arp: [62, 65, 69, 74, 72, 69, 65, 69],
  },
  {
    bass: 34, // Bb1
    pad: [46, 53, 58, 62], // Bb2 F3 Bb3 D4
    arp: [58, 62, 65, 70, 69, 65, 62, 65],
  },
  {
    bass: 41, // F2
    pad: [53, 60, 65, 69], // F3 C4 F4 A4
    arp: [60, 65, 69, 72, 74, 72, 69, 65],
  },
  {
    bass: 36, // C2
    pad: [48, 55, 60, 64], // C3 G3 C4 E4
    arp: [60, 64, 67, 72, 74, 72, 67, 64],
  },
];

function midiToFreq(midi: number) {
  return 440 * 2 ** ((midi - 69) / 12);
}

let synthCtx: AudioContext | null = null;
let synthOut: GainNode | null = null;
let synthArpBus: GainNode | null = null;
let synthTimer: number | null = null;
let synthStep = 0;
let synthNextTime = 0;

function ensureAudioContext(): AudioContext | null {
  if (synthCtx) return synthCtx;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    synthCtx = new Ctor();
  } catch {
    return null;
  }
  if (synthCtx.state === "suspended") {
    void synthCtx.resume().catch(() => {});
  }
  return synthCtx;
}

function schedulePad(
  ac: AudioContext,
  out: GainNode,
  notes: number[],
  time: number,
  dur: number,
) {
  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 3;
  filter.frequency.setValueAtTime(340, time);
  filter.frequency.linearRampToValueAtTime(1150, time + dur * 0.5);
  filter.frequency.linearRampToValueAtTime(420, time + dur);

  const envelope = ac.createGain();
  envelope.gain.setValueAtTime(0.0001, time);
  envelope.gain.linearRampToValueAtTime(0.17, time + 1.4);
  envelope.gain.setValueAtTime(0.17, time + Math.max(1.5, dur - 0.9));
  envelope.gain.linearRampToValueAtTime(0.0001, time + dur + 0.7);

  filter.connect(envelope);
  envelope.connect(out);

  notes.forEach((midi, index) => {
    const osc = ac.createOscillator();
    osc.type = index === 0 ? "sawtooth" : "triangle";
    osc.frequency.value = midiToFreq(midi);
    osc.detune.value = (index - 1.5) * 7;

    const voice = ac.createGain();
    voice.gain.value = 0.25;
    osc.connect(voice);
    voice.connect(filter);

    osc.start(time);
    osc.stop(time + dur + 0.8);
  });
}

function scheduleBass(
  ac: AudioContext,
  out: GainNode,
  midi: number,
  time: number,
) {
  const osc = ac.createOscillator();
  osc.type = "triangle";
  osc.frequency.value = midiToFreq(midi);

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.2, time + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + STEP_DUR * 1.7);

  osc.connect(gain);
  gain.connect(out);
  osc.start(time);
  osc.stop(time + STEP_DUR * 1.8);
}

function schedulePluck(
  ac: AudioContext,
  bus: GainNode,
  midi: number,
  time: number,
  velocity: number,
) {
  const osc = ac.createOscillator();
  osc.type = "square";
  osc.frequency.value = midiToFreq(midi);

  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(3200, time);
  filter.frequency.exponentialRampToValueAtTime(650, time + 0.28);

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.15 * velocity, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + STEP_DUR * 0.92);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(bus);
  osc.start(time);
  osc.stop(time + STEP_DUR);
}

function synthTick() {
  const ac = synthCtx;
  const out = synthOut;
  const arpBus = synthArpBus;
  if (!ac || !out || !arpBus || ac.state === "closed") return;

  while (synthNextTime < ac.currentTime + LOOKAHEAD_SEC) {
    const chord =
      CHORDS[Math.floor(synthStep / STEPS_PER_CHORD) % CHORDS.length];
    const within = synthStep % STEPS_PER_CHORD;
    const accent = within % 4 === 0 ? 1 : within % 2 === 0 ? 0.8 : 0.62;

    if (within === 0) {
      schedulePad(
        ac,
        out,
        chord.pad,
        synthNextTime,
        STEP_DUR * STEPS_PER_CHORD,
      );
    }
    if (within % 2 === 0) {
      scheduleBass(ac, out, chord.bass, synthNextTime);
    }
    schedulePluck(
      ac,
      arpBus,
      chord.arp[within % chord.arp.length],
      synthNextTime,
      accent,
    );

    synthStep += 1;
    synthNextTime += STEP_DUR;
  }
}

function startSynth(ac: AudioContext) {
  const out = ac.createGain();
  out.gain.setValueAtTime(0.0001, ac.currentTime);
  out.gain.exponentialRampToValueAtTime(0.5, ac.currentTime + 1.4);
  out.connect(ac.destination);

  // Dotted-eighth echo for the arpeggio.
  const delay = ac.createDelay(1.5);
  delay.delayTime.value = STEP_DUR * 3;
  const feedback = ac.createGain();
  feedback.gain.value = 0.3;
  const wet = ac.createGain();
  wet.gain.value = 0.38;

  const arpBus = ac.createGain();
  arpBus.gain.value = 0.55;
  arpBus.connect(out);
  arpBus.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(out);

  synthOut = out;
  synthArpBus = arpBus;
  synthStep = 0;
  synthNextTime = ac.currentTime + 0.08;

  synthTick();
  synthTimer = window.setInterval(synthTick, 90);
}

/** Stop the synth (fades out, then closes its AudioContext). */
function stopSynth(fadeSeconds = 0.35) {
  if (synthTimer !== null) {
    window.clearInterval(synthTimer);
    synthTimer = null;
  }
  const ac = synthCtx;
  const out = synthOut;
  synthCtx = null;
  synthOut = null;
  synthArpBus = null;

  if (!ac) return;
  if (out && fadeSeconds > 0 && ac.state === "running") {
    try {
      const now = ac.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), now);
      out.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
    } catch {
      // Ignore automation errors and just close below.
    }
    window.setTimeout(
      () => {
        void ac.close().catch(() => {});
      },
      fadeSeconds * 1000 + 60,
    );
  } else {
    void ac.close().catch(() => {});
  }
}

/* -------------------------------------------------------------------------- */
/* Real track ("The Grid") if the user supplied the file                      */
/* -------------------------------------------------------------------------- */

let trackAudio: HTMLAudioElement | null = null;

async function trackFileExists() {
  try {
    const response = await fetch(TRACK_URL, {
      method: "HEAD",
      cache: "no-store",
    });
    if (!response.ok) return false;
    const type = (response.headers.get("content-type") ?? "").toLowerCase();
    // Missing files may be answered with an HTML fallback page.
    return !type.includes("text/html");
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Public controls                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Start Tron music. Call this synchronously from a user gesture (the `tron`
 * chat command does) so the browser allows audio playback.
 */
export async function startTronMusic(): Promise<MusicState> {
  if (state.mode === "track" && trackAudio) {
    try {
      await trackAudio.play();
    } catch {
      /* already playing */
    }
    return state;
  }
  if (state.mode === "synth" && synthCtx) return state;

  // Create/resume the audio context while we still have the user gesture.
  // If the real track turns out to be available, this context is closed again.
  const ac = ensureAudioContext();

  if (await trackFileExists()) {
    try {
      if (!trackAudio) {
        trackAudio = new Audio(TRACK_URL);
        trackAudio.loop = true;
        trackAudio.preload = "auto";
        trackAudio.volume = 0.7;
      }
      trackAudio.currentTime = 0;
      await trackAudio.play();
      if (ac) {
        synthCtx = null;
        void ac.close().catch(() => {});
      }
      emit({ mode: "track", title: TRACK_TITLE });
      return state;
    } catch {
      // Fall back to the synth below.
    }
  }

  if (!ac) {
    emit(OFF_MUSIC);
    return state;
  }
  if (ac.state === "suspended") {
    void ac.resume().catch(() => {});
  }
  startSynth(ac);
  emit({ mode: "synth", title: SYNTH_TITLE });
  return state;
}

export function stopTronMusic() {
  if (trackAudio && !trackAudio.paused) {
    trackAudio.pause();
  }
  if (trackAudio) {
    try {
      trackAudio.currentTime = 0;
    } catch {
      /* ignore */
    }
  }
  stopSynth();
  if (state.mode !== "off") emit(OFF_MUSIC);
}
