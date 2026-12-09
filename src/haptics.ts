/**
 * Haptics that follow the sound. Every rendered siren carries a list of beats
 * (the top of a wail, each hi-lo step, each whoop...). This driver watches the
 * audio clock and fires the matching iPhone haptic as each beat plays.
 */
import * as Haptics from 'expo-haptics';
import { engine } from './audio/engine';
import type { HapticStyle } from './audio/synth';
import { getSettings } from './settings';

let timer: ReturnType<typeof setInterval> | null = null;
let lastTrackStart = -1;
let lastPos = 0;

const STYLE: Record<HapticStyle, Haptics.ImpactFeedbackStyle> = {
  heavy: Haptics.ImpactFeedbackStyle.Heavy,
  medium: Haptics.ImpactFeedbackStyle.Medium,
  light: Haptics.ImpactFeedbackStyle.Light,
  rigid: Haptics.ImpactFeedbackStyle.Rigid,
};

const SOFT: Record<HapticStyle, HapticStyle> = { heavy: 'light', rigid: 'light', medium: 'light', light: 'light' };
const MEDIUM: Record<HapticStyle, HapticStyle> = { heavy: 'medium', rigid: 'light', medium: 'light', light: 'light' };

export function buzz(style: HapticStyle = 'medium'): void {
  const s = getSettings();
  if (!s.haptics) return;
  const mapped = s.hapticStrength === 'soft' ? SOFT[style] : s.hapticStrength === 'medium' ? MEDIUM[style] : style;
  Haptics.impactAsync(STYLE[mapped]).catch(() => {});
}

function tick() {
  if (!getSettings().haptics) return;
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
