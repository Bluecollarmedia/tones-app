/** On-device storage: tile order, settings, and custom tones. Nothing leaves the phone. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

export interface CustomTone {
  id: string;
  name: string;
  /** File name inside the app's private tones folder. */
  file: string;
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
export const saveOrder = (cat: string, ids: string[]) => setJSON(K.order(cat), ids);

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
  return tone;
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
}

export async function resetOrders(): Promise<void> {
  await AsyncStorage.multiRemove(['regular', 'dispatcher', 'custom'].map(K.order)).catch(() => {});
}

export async function resetFlashWarning(): Promise<void> {
  await AsyncStorage.removeItem(K.flashOk).catch(() => {});
}
