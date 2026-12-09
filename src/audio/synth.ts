/**
 * Pure-TypeScript siren synthesizer. No React Native imports, so it runs the
 * same on the phone and in Node (tests and WAV previews).
 *
 * Each siren is rendered to ONE seamless loop of audio. The engine then just
 * loops that buffer natively, which gives:
 *  - instant response (no scheduler, nothing to compute on tap once cached),
 *  - sample-accurate timing (haptics can be synced to the exact loop),
 *  - richer sound than plain oscillators (band-limited waves, a speaker-style
 *    drive stage and EQ), all computed once and cached.
 */
import type { Pattern, SirenDef, Voicing, Wave } from './sirens';

export const SAMPLE_RATE = 44100;
const TWO_PI = Math.PI * 2;

export type HapticStyle = 'heavy' | 'medium' | 'light' | 'rigid';
export interface HapticEvent {
  /** Seconds from the start of the loop. */
  t: number;
  style: HapticStyle;
}

export interface Rendered {
  samples: Float32Array<ArrayBuffer>;
  sampleRate: number;
  /** Loop length in seconds. */
  duration: number;
  /** Haptic beats inside one loop, sorted by time. */
  haptics: HapticEvent[];
}

// ---------------------------------------------------------------------------
// Pattern math
// ---------------------------------------------------------------------------

export function patternDuration(p: Pattern, speed: number): number {
  switch (p.type) {
    case 'whoop':
      return (p.rise + p.hold + p.gap) / speed;
    case 'chord':
      return p.pulseRate ? 1 / p.pulseRate / speed : 1;
    default:
      return p.cycle / speed;
  }
}

/** Frequency and gate of a single-voice pattern at position x in [0, 1). */
function patternAt(p: Exclude<Pattern, { type: 'chord' }>, x: number): { f: number; g: number } {
  switch (p.type) {
    case 'sweep': {
      let u: number;
      if (p.shape === 'rise') u = x < 0.8 ? x / 0.8 : 1 - (x - 0.8) / 0.2;
      else u = x < 0.5 ? x / 0.5 : 1 - (x - 0.5) / 0.5;
      // Sweep in log-frequency: sounds like a real siren instead of a slide whistle.
      return { f: p.low * Math.pow(p.high / p.low, u), g: 1 };
    }
    case 'step': {
      const n = p.freqs.length;
      const idx = Math.min(n - 1, Math.floor(x * n));
      const f = p.freqs[idx];
      if (f > 0) return { f, g: 1 };
      // Hold the last audible pitch through a silent step so the glide is clean.
      for (let k = 1; k <= n; k++) {
        const prev = p.freqs[(idx - k + n) % n];
        if (prev > 0) return { f: prev, g: 0 };
      }
      return { f: 440, g: 0 };
    }
    case 'whoop': {
      const total = p.rise + p.hold + p.gap;
      const t = x * total;
      if (t < p.rise) return { f: p.low * Math.pow(p.high / p.low, t / p.rise), g: 1 };
      if (t < p.rise + p.hold) return { f: p.high, g: 1 };
      return { f: p.low, g: 0 };
    }
    case 'mech': {
      // Rotor spins up for 40% of the cycle, then coasts down.
      const up = 0.4;
      if (x < up) {
        const y = x / up;
        return { f: p.low + (p.high - p.low) * ((1 - Math.exp(-4 * y)) / (1 - Math.exp(-4))), g: 1 };
      }
      const y = (x - up) / (1 - up);
      return { f: p.high - (p.high - p.low) * ((1 - Math.exp(-3 * y)) / (1 - Math.exp(-3))), g: 1 };
    }
  }
}

/** Haptic beats for one cycle of a pattern, as fractions of the cycle. */
function patternHaptics(p: Pattern, cycleSeconds: number): { x: number; style: HapticStyle }[] {
  switch (p.type) {
    case 'sweep':
      if (p.shape === 'rise') return [{ x: 0.8, style: 'heavy' }];
      return cycleSeconds < 0.3
        ? [{ x: 0.5, style: 'heavy' }]
        : [
            { x: 0, style: 'light' },
            { x: 0.5, style: 'heavy' },
          ];
    case 'step': {
      const out: { x: number; style: HapticStyle }[] = [];
      const n = p.freqs.length;
      const top = Math.max(...p.freqs);
      p.freqs.forEach((f, i) => {
        const prev = p.freqs[(i - 1 + n) % n];
        if (f > 0 && (f !== prev || n === 1)) out.push({ x: i / n, style: f === top ? 'heavy' : 'medium' });
      });
      return out;
    }
    case 'whoop':
      return [
        { x: 0, style: 'heavy' },
        { x: p.rise / (p.rise + p.hold + p.gap), style: 'light' },
      ];
    case 'chord':
      return p.pulseRate ? [{ x: 0, style: 'medium' }] : [];
    case 'mech':
      return [
        { x: 0, style: 'rigid' },
        { x: 0.4, style: 'heavy' },
      ];
  }
}

// ---------------------------------------------------------------------------
// DSP building blocks
// ---------------------------------------------------------------------------

/** PolyBLEP correction: removes the harsh aliasing of naive saw/square waves. */
function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

function waveSample(wave: Wave, phase: number, dt: number): number {
  switch (wave) {
    case 'sine':
      return Math.sin(TWO_PI * phase);
    case 'triangle':
      return phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase;
    case 'sawtooth':
      return 2 * phase - 1 - polyBlep(phase, dt);
    case 'square': {
      let v = phase < 0.5 ? 1 : -1;
      v += polyBlep(phase, dt);
      v -= polyBlep((phase + 0.5) % 1, dt);
      return v;
    }
  }
}

/** Rotor siren: a stack of harmonics, like air chopped by a spinning disc. */
function rotorSample(phase: number, f: number, sr: number): number {
  let v = 0;
  for (let h = 1; h <= 8; h++) {
    if (h * f > sr / 2.3) break;
    v += Math.sin(TWO_PI * ((phase * h) % 1)) / Math.pow(h, 0.9);
  }
  return v * 0.55;
}

/** RBJ biquad (band-pass, constant peak gain). */
class BandPass {
  private b0: number;
  private b2: number;
  private a1: number;
  private a2: number;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(freq: number, q: number, sr: number) {
    const w0 = (TWO_PI * freq) / sr;
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    this.b0 = alpha / a0;
    this.b2 = -alpha / a0;
    this.a1 = (-2 * Math.cos(w0)) / a0;
    this.a2 = (1 - alpha) / a0;
  }
  process(x: number): number {
    const y = this.b0 * x + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

class HighPass {
  private a: number;
  private x1 = 0;
  private y1 = 0;
  constructor(freq: number, sr: number) {
    this.a = Math.exp((-TWO_PI * freq) / sr);
  }
  process(x: number): number {
    const y = this.a * (this.y1 + x - this.x1);
    this.x1 = x;
    this.y1 = y;
    return y;
  }
}

class LowPass {
  private a: number;
  private y1 = 0;
  constructor(freq: number, sr: number) {
    this.a = Math.exp((-TWO_PI * freq) / sr);
  }
  process(x: number): number {
    this.y1 = (1 - this.a) * x + this.a * this.y1;
    return this.y1;
  }
}

/** Deterministic noise, so renders are identical every time. */
function makeNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

/** One-pole smoothing applied around the loop, so the seam is smooth too. */
function smoothCyclic(arr: Float32Array, tau: number, sr: number): void {
  const a = Math.exp(-1 / (tau * sr));
  let y = arr[arr.length - 1];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < arr.length; i++) {
      y = a * y + (1 - a) * arr[i];
      if (pass === 1) arr[i] = y;
    }
  }
}

function normalize(samples: Float32Array, peak = 0.89): void {
  let max = 0;
  for (let i = 0; i < samples.length; i++) max = Math.max(max, Math.abs(samples[i]));
  if (max < 1e-6) return;
  const g = peak / max;
  for (let i = 0; i < samples.length; i++) samples[i] *= g;
}

/**
 * Runs a stateful effect chain over the loop twice and keeps the second pass,
 * so filters are already "warmed up" at the start and the loop seam is clean.
 */
function processCyclic(input: Float32Array, makeChain: () => (x: number) => number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(input.length);
  const chain = makeChain();
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < input.length; i++) {
      const y = chain(input[i]);
      if (pass === 1) out[i] = y;
    }
  }
  return out;
}

function voicingChain(voicing: Voicing, sr: number): () => (x: number) => number {
  switch (voicing) {
    case 'horn':
      return () => {
        // Siren speakers are horn-loaded compression drivers: heavily driven,
        // no deep bass, a strong presence peak. That's what makes them cut.
        const hp = new HighPass(160, sr);
        const presence = new BandPass(1600, 0.9, sr);
        const drive = 2.6;
        const norm = Math.tanh(drive);
        return (x) => {
          const d = Math.tanh(drive * x) / norm;
          const h = hp.process(d);
          return h + 0.45 * presence.process(h);
        };
      };
    case 'mech':
      return () => {
        const hp = new HighPass(70, sr);
        const drive = 1.8;
        const norm = Math.tanh(drive);
        return (x) => hp.process(Math.tanh(drive * x) / norm);
      };
    case 'clean':
      return () => {
        const hp = new HighPass(60, sr);
        return (x) => hp.process(x);
      };
  }
}

// ---------------------------------------------------------------------------
// Siren rendering
// ---------------------------------------------------------------------------

/** Renders one seamless loop of a siren at the given speed multiplier. */
export function renderSiren(def: SirenDef, speed = 1, sr = SAMPLE_RATE): Rendered {
  const segments: { pattern: Pattern; times: number }[] =
    def.type === 'seq' ? def.parts : [{ pattern: def as unknown as Pattern, times: 1 }];

  let total = 0;
  for (const s of segments) total += patternDuration(s.pattern, speed) * s.times;
  const n = Math.max(64, Math.round(total * sr));

  const voices = def.type === 'chord' ? def.freqs.length : 1;
  const freq = Array.from({ length: voices }, () => new Float32Array(n));
  const gate = new Float32Array(n);
  const haptics: HapticEvent[] = [];

  let elapsed = 0;
  for (const { pattern, times } of segments) {
    const len = patternDuration(pattern, speed);
    const marks = patternHaptics(pattern, len);
    for (let r = 0; r < times; r++) {
      const start = Math.round((elapsed / total) * n);
      elapsed += len;
      const end = Math.round((elapsed / total) * n);
      const span = Math.max(1, end - start);
      for (let i = start; i < end; i++) {
        const x = (i - start) / span;
        if (pattern.type === 'chord') {
          for (let v = 0; v < voices; v++) freq[v][i] = pattern.freqs[v] ?? pattern.freqs[0];
          gate[i] = pattern.pulseRate ? (x < 0.5 ? 1 : 0.04) : 1;
        } else {
          const { f, g } = patternAt(pattern, x);
          freq[0][i] = f;
          gate[i] = g;
        }
      }
      for (const m of marks) haptics.push({ t: (start + m.x * span) / sr, style: m.style });
    }
  }

  // Glide between steps and soften gate edges (no clicks), around the seam too.
  for (const f of freq) smoothCyclic(f, 0.003, sr);
  smoothCyclic(gate, 0.0025, sr);

  // Oscillators. Each one's total phase is nudged to a whole number of cycles
  // (a pitch change well under 0.1%), so the loop point is perfectly seamless.
  const raw = new Float32Array(n);
  for (let v = 0; v < voices; v++) {
    const fArr = freq[v];
    let cycles = 0;
    for (let i = 0; i < n; i++) cycles += fArr[i] / sr;
    const scale = Math.max(1, Math.round(cycles)) / cycles;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const f = fArr[i] * scale;
      const dt = f / sr;
      const s = def.voicing === 'mech' ? rotorSample(phase, f, sr) : waveSample(def.wave, phase, dt);
      raw[i] += s / voices;
      phase += dt;
      if (phase >= 1) phase -= 1;
    }
  }

  if (def.voicing === 'mech') {
    // A little air rushing through the rotor, louder as it spins faster.
    const noise = makeNoise(7);
    const lp = new LowPass(2500, sr);
    let maxF = 1;
    for (let i = 0; i < n; i++) if (freq[0][i] > maxF) maxF = freq[0][i];
    for (let i = 0; i < n; i++) raw[i] += 0.12 * lp.process(noise()) * (freq[0][i] / maxF);
  }

  for (let i = 0; i < n; i++) raw[i] *= gate[i];

  const samples = processCyclic(raw, voicingChain(def.voicing, sr));
  normalize(samples);

  return { samples, sampleRate: sr, duration: n / sr, haptics: spaceHaptics(haptics, n / sr) };
}

/** iPhone's haptic engine can't usefully fire faster than ~every 60ms. */
function spaceHaptics(events: HapticEvent[], loop: number, minGap = 0.06): HapticEvent[] {
  const rank: Record<HapticStyle, number> = { heavy: 3, rigid: 2, medium: 1, light: 0 };
  const sorted = [...events].sort((a, b) => a.t - b.t);
  const out: HapticEvent[] = [];
  for (const e of sorted) {
    const last = out[out.length - 1];
    if (last && e.t - last.t < minGap) {
      if (rank[e.style] > rank[last.style]) out[out.length - 1] = e;
      continue;
    }
    out.push(e);
  }
  // Wrap-around: don't fire the last beat right before the first one.
  if (out.length > 1 && loop - out[out.length - 1].t + out[0].t < minGap) out.pop();
  return out;
}

/** A shareable clip: the loop repeated to `seconds`, with gentle fades. */
export function renderClip(def: SirenDef, seconds = 6, sr = SAMPLE_RATE): Float32Array {
  const loop = renderSiren(def, 1, sr).samples;
  const n = Math.round(seconds * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = loop[i % loop.length];
  applyFades(out, sr);
  return out;
}

export function applyFades(out: Float32Array, sr: number, fadeIn = 0.02, fadeOut = 0.25): void {
  const fi = Math.round(fadeIn * sr);
  const fo = Math.round(fadeOut * sr);
  for (let i = 0; i < fi && i < out.length; i++) out[i] *= i / fi;
  for (let i = 0; i < fo && i < out.length; i++) out[out.length - 1 - i] *= i / fo;
}

// ---------------------------------------------------------------------------
// Disco mode: a four-on-the-floor loop with a siren hook
// ---------------------------------------------------------------------------

export interface DiscoLoop extends Rendered {
  /** Beat times (seconds) inside the loop, for screen flashes. */
  beats: number[];
}

export function renderDiscoLoop(bpm = 124, sr = SAMPLE_RATE): DiscoLoop {
  const beat = 60 / bpm;
  const bars = 2;
  const n = Math.round(bars * 4 * beat * sr);
  const out = new Float32Array(n);
  const noise = makeNoise(42);
  const beats: number[] = [];
  const haptics: HapticEvent[] = [];

  const addAt = (startSec: number, len: number, fn: (t: number) => number) => {
    const s0 = Math.round(startSec * sr);
    const count = Math.round(len * sr);
    for (let i = 0; i < count; i++) out[(s0 + i) % n] += fn(i / sr);
  };

  // Bass notes for the offbeat octave line (A, A, F, G).
  const roots = [55, 55, 43.65, 49];

  for (let b = 0; b < bars * 4; b++) {
    const t0 = b * beat;
    beats.push(t0);
    haptics.push({ t: t0, style: b % 4 === 0 ? 'heavy' : 'medium' });

    // Kick: a pitch-dropping sine thump with a click on top.
    let kp = 0;
    addAt(t0, 0.35, (t) => {
      const f = 48 + 120 * Math.exp(-t * 32);
      kp += f / sr;
      return Math.sin(TWO_PI * kp) * Math.exp(-t * 7.5) * 0.95 + (t < 0.003 ? 0.3 * noise() : 0);
    });

    // Clap on 2 and 4.
    if (b % 2 === 1) {
      const bp = new BandPass(1300, 1.2, sr);
      addAt(t0, 0.2, (t) => {
        const burst = t < 0.03 ? Math.exp(-((t % 0.01) * 300)) : Math.exp(-(t - 0.03) * 22);
        return bp.process(noise()) * burst * 1.6;
      });
    }

    // Open hat on the offbeat, closed hats on 16ths.
    const hp = new HighPass(7000, sr);
    addAt(t0 + beat / 2, 0.12, (t) => hp.process(noise()) * Math.exp(-t * 28) * 0.35);
    for (const q of [0.25, 0.75]) {
      const hp2 = new HighPass(8000, sr);
      addAt(t0 + beat * q, 0.03, (t) => hp2.process(noise()) * Math.exp(-t * 120) * 0.18);
    }

    // Octave-jumping disco bass on 8ths.
    const root = roots[Math.floor(b / 2) % roots.length];
    for (let e = 0; e < 2; e++) {
      const f = e === 0 ? root : root * 2;
      let bpPhase = 0;
      const lp = new LowPass(900, sr);
      addAt(t0 + (e * beat) / 2, beat / 2, (t) => {
        bpPhase = (bpPhase + f / sr) % 1;
        const saw = 2 * bpPhase - 1 - polyBlep(bpPhase, f / sr);
        return lp.process(saw) * Math.exp(-t * 5) * 0.45;
      });
    }
  }

  // Siren hook rising over the last beat of each bar.
  for (let bar = 0; bar < bars; bar++) {
    const start = (bar * 4 + 3) * beat;
    let ph = 0;
    addAt(start, beat, (t) => {
      const u = t / beat;
      const f = 600 * Math.pow(1300 / 600, u);
      ph = (ph + f / sr) % 1;
      const env = Math.min(1, t * 40) * (1 - u) ** 0.5;
      return Math.tanh(2.2 * Math.sin(TWO_PI * ph)) * env * 0.28;
    });
  }

  // Glue: gentle saturation, then normalize.
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.2);
  normalize(out);
  return { samples: out, sampleRate: sr, duration: n / sr, haptics, beats };
}

// ---------------------------------------------------------------------------
// Sound shape for UI glyphs
// ---------------------------------------------------------------------------

export interface ShapePoint {
  x: number; // 0..1
  y: number; // 0..1, 1 = highest pitch
  on: boolean; // false = silent
}

/** The siren's real pitch curve, sampled for drawing a small glyph on its button. */
export function shapeOf(def: SirenDef, n = 48): ShapePoint[] {
  const segs: { pattern: Pattern; times: number }[] =
    def.type === 'seq'
      ? def.parts
      : // Same time window for every sound, so a fast yelp shows many waves and a slow wail one.
        [{ pattern: def as unknown as Pattern, times: Math.max(0.85, Math.min(6, 3.2 / patternDuration(def as unknown as Pattern, 1))) }];
  const durs = segs.map((s) => patternDuration(s.pattern, 1) * s.times);
  const total = durs.reduce((a, b) => a + b, 0);
  const raw: { f: number; on: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    let t = (i / (n - 1)) * total * 0.9999;
    let k = 0;
    while (k < segs.length - 1 && t >= durs[k]) t -= durs[k++];
    const p = segs[k].pattern;
    const cyc = patternDuration(p, 1);
    const x = (t % cyc) / cyc;
    if (p.type === 'chord') raw.push({ f: Math.max(40, p.freqs[0]), on: p.pulseRate ? x < 0.5 : true });
    else {
      const { f, g } = patternAt(p, x);
      raw.push({ f: Math.max(40, f), on: g > 0.5 });
    }
  }
  const logs = raw.map((r) => Math.log(r.f));
  const lo = Math.min(...logs);
  const hi = Math.max(...logs);
  return raw.map((r, i) => ({ x: i / (n - 1), y: hi - lo < 1e-6 ? 0.5 : (logs[i] - lo) / (hi - lo), on: r.on }));
}
