/**
 * Haptics that follow the sound. Every rendered siren carries a list of beats
 * (the top of a wail, each hi-lo step, each whoop...). This driver watches the
 * audio clock and fires the matching iPhone haptic as each beat plays.
 */
import * as Haptics from 'expo-haptics';
import { engine } from './audio/engine';
import type { HapticStyle } from './audio/synth';

let enabled = true;
let timer: ReturnType<typeof setInterval> | null = null;
let lastTrackStart = -1;
let lastPos = 0;

const STYLE: Record<HapticStyle, Haptics.ImpactFeedbackStyle> = {
  heavy: Haptics.ImpactFeedbackStyle.Heavy,
  medium: Haptics.ImpactFeedbackStyle.Medium,
  light: Haptics.ImpactFeedbackStyle.Light,
  rigid: Haptics.ImpactFeedbackStyle.Rigid,
};

export function buzz(style: HapticStyle = 'medium'): void {
  if (enabled) Haptics.impactAsync(STYLE[style]).catch(() => {});
}

export function setHapticsEnabled(on: boolean): void {
  enabled = on;
}

export function hapticsEnabled(): boolean {
  return enabled;
}

function tick() {
  if (!enabled) return;
  const track = engine.hapticTrack();
  if (!track || track.haptics.length === 0) {
    lastTrackStart = -1;
    return;
  }
  const now = engine.currentTime;
  const pos = (((now - track.startedAt) % track.duration) + track.duration) % track.duration;
  if (track.startedAt !== lastTrackStart) {
    // New tone (or a retrigger / speed change): start fresh, no catch-up burst.
    lastTrackStart = track.startedAt;
    lastPos = pos;
    return;
  }
  const wrapped = pos < lastPos;
  for (const e of track.haptics) {
    const crossed = wrapped ? e.t > lastPos || e.t <= pos : e.t > lastPos && e.t <= pos;
    if (crossed) {
      buzz(e.style);
      break; // one haptic per tick is plenty
    }
  }
  lastPos = pos;
}

export function startHapticSync(): void {
  if (!timer) timer = setInterval(tick, 16);
}

export function stopHapticSync(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
