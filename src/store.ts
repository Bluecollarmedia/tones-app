/** On-device storage: tile order, settings, and custom tones. Nothing leaves the phone. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { encodeWav } from './audio/wav';

// Screens listen here so a change made in Settings or the recorder shows up on the board.
const listeners = new Set<() => void>();
export function subscribeLibrary(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

export interface CustomTone {
  id: string;
  name: string;
  /** File name inside the app's private tones folder. */
  file: string;
  /** Length in seconds, when known. */
  duration?: number;
}

const K = {
  order: (cat: string) => `order:${cat}`,
  custom: 'customTones',
  flashOk: 'flashWarningAccepted',
};

async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const setJSON = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});

export const loadOrder = (cat: string) => getJSON<string[]>(K.order(cat), []);
export async function saveOrder(cat: string, ids: string[]): Promise<void> {
  await setJSON(K.order(cat), ids);
  changed();
}

/** Applies a saved order; new items (not in the saved order) keep their default spot at the end. */
export function applyOrder<T extends { id: string }>(items: T[], order: string[]): T[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...items].sort((a, b) => (rank.get(a.id) ?? 1e6 + items.indexOf(a)) - (rank.get(b.id) ?? 1e6 + items.indexOf(b)));
}

export const loadFlashOk = () => getJSON<boolean>(K.flashOk, false);
export const saveFlashOk = () => setJSON(K.flashOk, true);

// ---- custom tones -------------------------------------------------------

function tonesDir(): Directory {
  const dir = new Directory(Paths.document, 'tones');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

export function customToneUri(t: CustomTone): string {
  return new File(tonesDir(), t.file).uri;
}

export const loadCustomTones = () => getJSON<CustomTone[]>(K.custom, []);

/** Copies a picked audio file into app storage. New tones go to the top. */
export async function addCustomTone(pickedUri: string, pickedName: string, name: string): Promise<CustomTone> {
  const id = `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const ext = (pickedName.split('.').pop() || 'audio').toLowerCase().replace(/[^a-z0-9]/g, '');
  const dest = new File(tonesDir(), `${id}.${ext}`);
  await new File(pickedUri).copy(dest);
  const tone: CustomTone = { id, name, file: `${id}.${ext}` };
  const list = await loadCustomTones();
  await setJSON(K.custom, [tone, ...list]);
  changed();
  return tone;
}

/** Saves a voice recording as a WAV in Custom Tones. It's normalized so it's as loud as the sirens. */
export async function addRecordedTone(samples: Float32Array, sampleRate: number, name: string): Promise<CustomTone> {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const gain = peak > 0 ? 0.89 / peak : 1;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain;
  const id = `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const file = new File(tonesDir(), `${id}.wav`);
  await file.write(encodeWav(out, sampleRate));
  const tone: CustomTone = { id, name, file: `${id}.wav`, duration: samples.length / sampleRate };
  const list = await loadCustomTones();
  await setJSON(K.custom, [tone, ...list]);
  changed();
  return tone;
}

export async function updateCustomTone(id: string, patch: Partial<Pick<CustomTone, 'name' | 'duration'>>): Promise<void> {
  const list = await loadCustomTones();
  await setJSON(K.custom, list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  changed();
}

export async function deleteCustomTone(t: CustomTone): Promise<void> {
  try {
    const f = new File(tonesDir(), t.file);
    if (f.exists) f.delete();
  } catch {
    // file already gone
  }
  const list = await loadCustomTones();
  await setJSON(K.custom, list.filter((x) => x.id !== t.id));
  changed();
}

export async function resetOrders(): Promise<void> {
  await AsyncStorage.multiRemove(['regular', 'dispatcher', 'custom'].map(K.order)).catch(() => {});
  changed();
}

export async function resetFlashWarning(): Promise<void> {
  await AsyncStorage.removeItem(K.flashOk).catch(() => {});
}
