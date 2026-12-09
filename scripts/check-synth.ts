/// <reference types="node" />
/**
 * Renders every built-in sound in Node and checks it, then writes WAV
 * previews so the sirens can be listened to without a phone.
 *
 *   npm run check-synth            # checks only
 *   npm run check-synth -- out/    # checks + writes previews into out/
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_SIRENS, EMERGENCY_SIREN } from '../src/audio/sirens';
import { renderDiscoLoop, renderSiren, applyFades, SAMPLE_RATE, type Rendered } from '../src/audio/synth';
import { encodeWav } from '../src/audio/wav';

const outDir = process.argv[2];
let failures = 0;

function check(name: string, r: Rendered, ms: number) {
  const s = r.samples;
  let peak = 0;
  let bad = false;
  let maxJump = 0;
  for (let i = 0; i < s.length; i++) {
    if (!Number.isFinite(s[i])) bad = true;
    peak = Math.max(peak, Math.abs(s[i]));
    if (i > 0) maxJump = Math.max(maxJump, Math.abs(s[i] - s[i - 1]));
  }
  // The loop seam should be no rougher than the sound itself.
  const seam = Math.abs(s[0] - s[s.length - 1]);
  const problems: string[] = [];
  if (bad) problems.push('NaN/Infinity');
  if (peak > 0.9 || peak < 0.5) problems.push(`peak ${peak.toFixed(2)}`);
  if (seam > maxJump * 1.5 + 1e-3) problems.push(`seam click ${seam.toFixed(3)} > ${maxJump.toFixed(3)}`);
  if (r.duration <= 0) problems.push('empty');
  const status = problems.length ? `FAIL ${problems.join(', ')}` : 'ok';
  if (problems.length) failures++;
  console.log(
    `${status.padEnd(6)} ${name.padEnd(18)} ${r.duration.toFixed(2).padStart(6)}s  ${String(r.haptics.length).padStart(3)} haptics  ${ms.toFixed(0).padStart(4)}ms`,
  );
}

function loopTo(r: Rendered, seconds: number): Float32Array {
  const n = Math.round(seconds * r.sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = r.samples[i % r.samples.length];
  applyFades(out, r.sampleRate);
  return out;
}

const previews: { name: string; audio: Float32Array }[] = [];

for (const def of [...ALL_SIRENS, EMERGENCY_SIREN]) {
  for (const speed of [1, 2]) {
    const t0 = performance.now();
    const r = renderSiren(def, speed);
    check(`${def.id}${speed === 2 ? ' 2x' : ''}`, r, performance.now() - t0);
    if (speed === 1) previews.push({ name: def.id, audio: loopTo(r, Math.max(4, Math.min(12, r.duration * 2))) });
  }
}

const t0 = performance.now();
const disco = renderDiscoLoop();
check('disco', disco, performance.now() - t0);
previews.push({ name: 'disco', audio: loopTo(disco, disco.duration * 3) });

if (outDir) {
  mkdirSync(outDir, { recursive: true });
  for (const p of previews) writeFileSync(join(outDir, `${p.name}.wav`), encodeWav(p.audio, SAMPLE_RATE));
  // One "demo reel" file with a selection back to back.
  const reelIds = ['wail', 'yelp', 'hi-lo', 'mech-q', 'air-raid', 'euro-2tone', 'hyper-yelp', 'truck-horn', 'wail-yelp', 'emergency', 'disco'];
  const gap = new Float32Array(Math.round(0.4 * SAMPLE_RATE));
  const parts = reelIds.flatMap((id) => {
    const p = previews.find((x) => x.name === id)!;
    return [p.audio.subarray(0, Math.round(Math.min(p.audio.length, 5 * SAMPLE_RATE))), gap];
  });
  const total = parts.reduce((a, p) => a + p.length, 0);
  const reel = new Float32Array(total);
  let off = 0;
  for (const p of parts) {
    reel.set(p, off);
    off += p.length;
  }
  applyFades(reel, SAMPLE_RATE);
  writeFileSync(join(outDir, '_demo-reel.wav'), encodeWav(reel, SAMPLE_RATE));
  console.log(`\nWrote ${previews.length + 1} previews to ${outDir}`);
}

if (failures) {
  console.error(`\n${failures} sound(s) failed checks`);
  process.exit(1);
}
console.log('\nAll sounds passed.');
