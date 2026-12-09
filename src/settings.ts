/** App settings: saved on the phone, readable from anywhere, with change notifications. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

export interface Settings {
  maxAtOnce: number; // 1..6 sirens playing together
  tapPlaying: 'restart' | 'stop'; // what tapping a playing sound does
  rapidMs: number; // hold-to-rapid-fire interval
  haptics: boolean;
  hapticStrength: 'soft' | 'medium' | 'strong';
  emergencyLights: EmergencyLights; // Emergency flash pattern
  discoLights: DiscoLights; // Disco flash pattern
  flashlight: boolean; // strobe the flashlight in Disco/Emergency
  emergencyBrightness: boolean; // max brightness in Emergency
  keepAwake: boolean; // keep the screen on while on the board
  hidden: string[]; // sound ids hidden from the board
}

export type EmergencyLights = 'police' | 'hyper' | 'strobe' | 'wigwag' | 'pulse';
export type DiscoLights = 'beat' | 'strobe' | 'rainbow';

export const EMERGENCY_LIGHTS: { key: EmergencyLights; label: string; note: string }[] = [
  { key: 'police', label: 'Police', note: 'Quad flash left and right' },
  { key: 'hyper', label: 'Hyper', note: 'Extra fast' },
  { key: 'strobe', label: 'Strobe', note: 'Whole screen, red then blue' },
  { key: 'wigwag', label: 'Wig-wag', note: 'Slow side to side' },
  { key: 'pulse', label: 'Pulse', note: 'Smooth fade, easiest on the eyes' },
];

export const DISCO_LIGHTS: { key: DiscoLights; label: string }[] = [
  { key: 'beat', label: 'Beat' },
  { key: 'strobe', label: 'Strobe' },
  { key: 'rainbow', label: 'Rainbow' },
];

export const DEFAULTS: Settings = {
  maxAtOnce: 3,
  tapPlaying: 'restart',
  rapidMs: 150,
  haptics: true,
  hapticStrength: 'strong',
  emergencyLights: 'police',
  discoLights: 'beat',
  flashlight: true,
  emergencyBrightness: true,
  keepAwake: false,
  hidden: [],
};

const KEY = 'settings:v1';
let current: Settings = { ...DEFAULTS };
const listeners = new Set<(s: Settings) => void>();

export function getSettings(): Settings {
  return current;
}

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) current = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    // keep defaults
  }
  listeners.forEach((fn) => fn(current));
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => {});
  listeners.forEach((fn) => fn(current));
}

export function subscribeSettings(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useSettings(): Settings {
  const [s, setS] = useState(current);
  useEffect(() => subscribeSettings(setS), []);
  return s;
}
