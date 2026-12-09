/** Share a tone as a real audio file through the iOS share sheet (WhatsApp, Messages, AirDrop...). */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SirenDef } from './audio/sirens';
import { renderClip, SAMPLE_RATE } from './audio/synth';
import { encodeWav } from './audio/wav';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tone';

export async function shareSiren(def: SirenDef): Promise<void> {
  const wav = encodeWav(renderClip(def, 6), SAMPLE_RATE);
  const file = new File(Paths.cache, `${slug(def.name)}.wav`);
  if (file.exists) file.delete();
  await file.write(wav);
  await Sharing.shareAsync(file.uri, { mimeType: 'audio/wav', UTI: 'com.microsoft.waveform-audio', dialogTitle: def.name });
}

export async function shareFile(uri: string, name: string): Promise<void> {
  await Sharing.shareAsync(uri, { dialogTitle: name });
}
