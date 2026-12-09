/**
 * The playback engine: native audio (react-native-audio-api) playing the
 * loops that synth.ts renders. Rules carried over from the website:
 *  - up to 3 tones at once; starting a 4th stops the oldest,
 *  - tapping a playing tone restarts it from the top,
 *  - a dispatcher tone is a single alert: starting anything else cuts it off,
 *  - the dispatch voice loop and the Disco/Emergency soundtracks are separate
 *    layers, not affected by the 3-tone limit or Stop All.
 */
import {
  AudioBuffer,
  AudioBufferSourceNode,
  AudioContext,
  AudioManager,
  AudioRecorder,
  GainNode,
} from 'react-native-audio-api';
import { getSettings, subscribeSettings } from '../settings';
import { findSiren, type SirenDef } from './sirens';
import { renderSiren, type HapticEvent, type Rendered } from './synth';

const VOICE_LOOP_BOOST = 2.2;

type Category = 'regular' | 'dispatcher' | 'custom';

interface Voice {
  id: string;
  category: Category;
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** Context time at which loop position 0 played. */
  startedAt: number;
  duration: number;
  haptics: HapticEvent[];
}

export interface HapticTrack {
  startedAt: number;
  duration: number;
  haptics: HapticEvent[];
}

type Listener = () => void;

class SirenEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private speed = 1;
  private volume = 0.9;
  private voices = new Map<string, Voice>();
  private order: string[] = [];
  private rendered = new Map<string, { buffer: AudioBuffer; info: Rendered }>();
  private customBuffers = new Map<string, AudioBuffer>();
  private mode: Voice | null = null;
  private voiceLoop: { source: AudioBufferSourceNode; gain: GainNode; buffer: AudioBuffer; paused: boolean } | null = null;
  private recorder: AudioRecorder | null = null;
  private recordChunks: Float32Array[] = [];
  private listeners = new Set<Listener>();

  // ---- setup ------------------------------------------------------------

  private context(): AudioContext {
    if (this.ctx) return this.ctx;
    // 'playAndRecord' + speaker: plays even with the silent switch on, keeps
    // playing when locked (background audio is enabled in app.json), and lets
    // the dispatch loop record from the mic without switching sessions.
    try {
      AudioManager.setSystemOptions({
        ios: {
          category: 'playAndRecord',
          mode: 'default',
          options: ['defaultToSpeaker', 'allowBluetoothA2DP', 'allowAirPlay'],
          allowHaptics: true,
        },
      });
    } catch {
      // not available on this platform (e.g. the web preview)
    }
    this.ctx = new AudioContext();
    // voices -> bus -> soft limiter -> master volume -> speaker.
    // The limiter keeps 3 stacked sirens loud without harsh digital clipping.
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(2.5 * x) / Math.tanh(2.5);
    }
    shaper.curve = curve;
    this.bus = this.ctx.createGain();
    this.bus.gain.value = 0.4;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.bus.connect(shaper);
    shaper.connect(this.master);
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  /** Call once at startup: wakes the audio session and pre-renders sounds. */
  async warmUp(ids: string[]): Promise<void> {
    const ctx = this.context();
    await AudioManager.setAudioSessionActivity(true).catch(() => {});
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    // Render a few at a time so the UI stays responsive.
    for (const id of ids) {
      const def = findSiren(id);
      if (def) this.getRendered(def, 1);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  get currentTime(): number {
    return this.ctx?.currentTime ?? 0;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private getRendered(def: SirenDef, speed: number) {
    const key = `${def.id}@${speed}`;
    let hit = this.rendered.get(key);
    if (!hit) {
      const ctx = this.context();
      const info = renderSiren(def, speed, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, info.samples.length, ctx.sampleRate);
      buffer.copyToChannel(info.samples, 0);
      hit = { buffer, info };
      this.rendered.set(key, hit);
    }
    return hit;
  }

  // ---- low-level voice helpers -----------------------------------------

  private startSource(buffer: AudioBuffer, offset: number, rate = 1, level = 1): { source: AudioBufferSourceNode; gain: GainNode } {
    const ctx = this.context();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + 0.006);
    gain.connect(this.bus!);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    source.connect(gain);
    source.start(now, offset);
    return { source, gain };
  }

  private fadeOut(v: { source: AudioBufferSourceNode; gain: GainNode }, time = 0.012) {
    const ctx = this.context();
    const now = ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, time);
    try {
      v.source.stop(now + time * 6);
    } catch {
      // already stopped
    }
  }

  // ---- public API: built-in tones ---------------------------------------

  isActive(id: string): boolean {
    return this.order.includes(id);
  }

  activeIds(): string[] {
    return [...this.order];
  }

  /** Tap: start the tone, or restart it from the top if it's already playing. */
  trigger(def: SirenDef): void {
    const ctx = this.context();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const existing = this.voices.get(def.id);
    if (existing) this.fadeOut(existing, 0.004);
    else this.makeRoom(def.id);

    const { buffer, info } = this.getRendered(def, this.speed);
    const { source, gain } = this.startSource(buffer, 0);
    this.voices.set(def.id, {
      id: def.id,
      category: def.category,
      source,
      gain,
      startedAt: ctx.currentTime,
      duration: info.duration,
      haptics: info.haptics,
    });
    if (!existing) this.order.push(def.id);
    this.emit();
  }

  // ---- public API: custom uploads ---------------------------------------

  async loadCustom(id: string, fileUri: string): Promise<number> {
    const ctx = this.context();
    const buffer = await ctx.decodeAudioData(fileUri);
    this.customBuffers.set(id, buffer);
    return buffer.duration;
  }

  customDuration(id: string): number | undefined {
    return this.customBuffers.get(id)?.duration;
  }

  forgetCustom(id: string) {
    this.stop(id);
    this.customBuffers.delete(id);
  }

  async triggerCustom(id: string, fileUri: string): Promise<void> {
    let buffer = this.customBuffers.get(id);
    if (!buffer) {
      await this.loadCustom(id, fileUri);
      buffer = this.customBuffers.get(id)!;
    }
    const ctx = this.context();
    const existing = this.voices.get(id);
    if (existing) this.fadeOut(existing, 0.004);
    else this.makeRoom(id);
    const { source, gain } = this.startSource(buffer, 0, this.speed);
    this.voices.set(id, {
      id,
      category: 'custom',
      source,
      gain,
      startedAt: ctx.currentTime,
      duration: buffer.duration / this.speed,
      haptics: [{ t: 0, style: 'heavy' }],
    });
    if (!existing) this.order.push(id);
    this.emit();
  }

  // ---- public API: stopping, speed, volume -------------------------------

  stop(id: string): void {
    const v = this.voices.get(id);
    if (!v) return;
    this.fadeOut(v);
    this.voices.delete(id);
    this.order = this.order.filter((x) => x !== id);
    this.emit();
  }

  stopAll(): void {
    for (const id of [...this.order]) this.stop(id);
  }

  private makeRoom(incomingId: string) {
    for (const id of [...this.order]) {
      if (id !== incomingId && this.voices.get(id)?.category === 'dispatcher') this.stop(id);
    }
    while (this.order.length >= getSettings().maxAtOnce) this.stop(this.order[0]);
  }

  getSpeed() {
    return this.speed;
  }

  /** 2X toggle. Switches every playing tone instantly, keeping its place in the cycle. */
  setSpeed(speed: number): void {
    if (speed === this.speed) return;
    this.speed = speed;
    const ctx = this.context();
    const now = ctx.currentTime;
    for (const v of this.voices.values()) {
      if (v.category === 'custom') {
        v.source.playbackRate.setValueAtTime(speed, now);
        continue;
      }
      const def = findSiren(v.id);
      if (!def) continue;
      const frac = (((now - v.startedAt) % v.duration) + v.duration) % v.duration / v.duration;
      const { buffer, info } = this.getRendered(def, speed);
      const offset = frac * info.duration;
      this.fadeOut(v, 0.004);
      const { source, gain } = this.startSource(buffer, offset);
      Object.assign(v, { source, gain, startedAt: now - offset, duration: info.duration, haptics: info.haptics });
    }
    this.emit();
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  // ---- haptics ----------------------------------------------------------

  /** The newest playing tone's rhythm, for syncing haptics. */
  hapticTrack(): HapticTrack | null {
    if (this.mode) return this.mode;
    const id = this.order[this.order.length - 1];
    const v = id ? this.voices.get(id) : undefined;
    return v ?? null;
  }

  // ---- Disco / Emergency soundtrack -------------------------------------

  /** Plays a full-screen mode's soundtrack on its own layer. */
  startMode(key: string, info: Rendered, level = 1): HapticTrack {
    this.stopMode();
    const ctx = this.context();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    let entry = this.rendered.get(key);
    if (!entry) {
      const buffer = ctx.createBuffer(1, info.samples.length, info.sampleRate);
      buffer.copyToChannel(info.samples, 0);
      entry = { buffer, info };
      this.rendered.set(key, entry);
    }
    const { source, gain } = this.startSource(entry.buffer, 0, 1, level);
    this.mode = {
      id: key,
      category: 'regular',
      source,
      gain,
      startedAt: ctx.currentTime,
      duration: info.duration,
      haptics: info.haptics,
    };
    return this.mode;
  }

  stopMode(): void {
    if (this.mode) this.fadeOut(this.mode, 0.03);
    this.mode = null;
  }

  // ---- Dispatch voice loop ------------------------------------------------

  async startRecording(): Promise<boolean> {
    const status = await AudioManager.requestRecordingPermissions();
    if (status !== 'Granted') return false;
    const ctx = this.context();
    this.discardVoiceLoop();
    this.recordChunks = [];
    this.recorder = new AudioRecorder();
    this.recorder.onAudioReady({ sampleRate: ctx.sampleRate, bufferLength: 2048, channelCount: 1 }, (e) => {
      const chunk = e.buffer.getChannelData(0).slice();
      this.recordChunks.push(chunk);
      let sum = 0;
      for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
      this.recordLevel = Math.min(1, Math.sqrt(sum / Math.max(1, chunk.length)) * 4);
    });
    const res = await this.recorder.start();
    return res.status === 'success';
  }

  /** Stops recording and immediately starts looping the clip. */
  async stopRecordingAndLoop(): Promise<number> {
    const rec = this.recorder;
    this.recorder = null;
    this.recordLevel = 0;
    if (!rec) return 0;
    await rec.stop();
    rec.clearOnAudioReady();
    const total = this.recordChunks.reduce((a, c) => a + c.length, 0);
    if (total < 2000) return 0; // a stray tap, not a recording
    const ctx = this.context();
    const all = new Float32Array(total);
    let off = 0;
    for (const c of this.recordChunks) {
      all.set(c, off);
      off += c.length;
    }
    this.recordChunks = [];
    // Short fades so the loop point doesn't pop.
    const f = Math.min(Math.round(ctx.sampleRate * 0.015), total / 4);
    for (let i = 0; i < f; i++) {
      all[i] *= i / f;
      all[total - 1 - i] *= i / f;
    }
    const buffer = ctx.createBuffer(1, total, ctx.sampleRate);
    buffer.copyToChannel(all, 0);
    const { source, gain } = this.startSource(buffer, 0, 1, VOICE_LOOP_BOOST);
    this.voiceLoop = { source, gain, buffer, paused: false };
    this.emit();
    return total / ctx.sampleRate;
  }

  toggleVoiceLoop(): void {
    const vl = this.voiceLoop;
    if (!vl) return;
    if (vl.paused) {
      const { source, gain } = this.startSource(vl.buffer, 0, 1, VOICE_LOOP_BOOST);
      this.voiceLoop = { ...vl, source, gain, paused: false };
    } else {
      this.fadeOut(vl);
      this.voiceLoop = { ...vl, paused: true };
    }
    this.emit();
  }

  discardVoiceLoop(): void {
    if (this.voiceLoop && !this.voiceLoop.paused) this.fadeOut(this.voiceLoop);
    this.voiceLoop = null;
    this.emit();
  }

  /** Mic loudness 0..1 while recording, for the live waveform. */
  recordLevel = 0;

  /** The recorded voice, for saving to Custom Tones. */
  voiceLoopSamples(): { samples: Float32Array; sampleRate: number } | null {
    if (!this.voiceLoop) return null;
    return { samples: this.voiceLoop.buffer.getChannelData(0).slice(), sampleRate: this.voiceLoop.buffer.sampleRate };
  }

  voiceLoopDuration(): number {
    return this.voiceLoop?.buffer.duration ?? 0;
  }

  voiceLoopState(): 'none' | 'playing' | 'paused' {
    if (!this.voiceLoop) return 'none';
    return this.voiceLoop.paused ? 'paused' : 'playing';
  }

  /** Applies a lowered "max at once" setting right away. */
  enforceLimit(): void {
    while (this.order.length > getSettings().maxAtOnce) this.stop(this.order[0]);
  }
}

export const engine = new SirenEngine();
subscribeSettings(() => engine.enforceLimit());
