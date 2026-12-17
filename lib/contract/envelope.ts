// Loudness and pitch of a whole note at 50 frames a second, and the small sound files cut from it. Server only.
// Ported from design/contract/envelope.mjs. Changes: it takes decoded samples instead of a file (the server decodes
// once, at the same time as the M4A), the pitch search gives the event loop a turn every few hundred frames so the
// stream keeps flowing while it runs, and window energy comes from running sums (same numbers, about half the work).
// The room tone tries two seconds first.
export const FPS = 50;
export type Envelope = { fps: 50; loud: number[]; pitch: number[]; voice: { low: number; mid: number; high: number }; duration: number };
const turn = () => new Promise<void>((r) => setImmediate(r));

// samples: mono 16-bit at `rate` (8000 Hz in the app)
export async function envelope(x: Int16Array, rate = 8000): Promise<Envelope> {
  const hop = rate / FPS, win = 400, n = Math.floor(x.length / hop), db = new Float32Array(n), pitch = new Array<number>(n).fill(0);
  for (let f = 0; f < n; f++) { let e = 0; for (let i = 0; i < hop; i++) { const s = x[f * hop + i] / 32768; e += s * s; } db[f] = 10 * Math.log10(e / hop + 1e-10); }
  const peak = [...db].sort((p, q) => p - q)[Math.floor(n * 0.98)];
  const loud = Array.from(db, (d) => Math.round(Math.min(1, Math.max(0, (d - peak + 45) / 45)) * 100)); // 100 = her loud, 0 = 45 dB under it
  // McLeod: the first peak of the normalised square difference that comes close to the highest one
  const lo = Math.floor(rate / 450), hi = Math.ceil(rate / 70);
  const sq = new Float64Array(x.length + 1); for (let i = 0; i < x.length; i++) sq[i + 1] = sq[i] + x[i] * x[i];
  const energy = (s: number) => sq[s + win] - sq[s];
  const d = new Float32Array(hi + 1);
  for (let f = 0; f < n; f++) {
    if (f % 400 === 399) await turn();
    const s = f * hop - (win - hop) / 2;
    if (loud[f] < 30 || s < 0 || s + win + hi >= x.length) continue;
    let top = 0; const e0 = energy(s);
    for (let t = lo; t <= hi; t++) { let ac = 0; for (let i = 0; i < win; i++) ac += x[s + i] * x[s + i + t]; const m = e0 + energy(s + t); d[t] = (2 * ac) / (m || 1); if (d[t] > top) top = d[t]; }
    if (top < 0.6) continue;
    for (let t = lo + 1; t < hi; t++) if (d[t] >= 0.9 * top && d[t] >= d[t - 1] && d[t] >= d[t + 1]) { pitch[f] = Math.round(rate / t); break; }
  }
  // a median of five removes single-frame jumps to the octave
  const smooth = pitch.map((v, i) => { if (!v) return 0; const near = pitch.slice(Math.max(0, i - 2), i + 3).filter(Boolean).sort((p, q) => p - q); return near.length < 3 ? 0 : near[near.length >> 1]; });
  const said = smooth.filter(Boolean).sort((p, q) => p - q), at = (q: number) => said[Math.floor((said.length - 1) * q)] ?? 0;
  return { fps: FPS, loud, pitch: smooth, voice: { low: at(0.05), mid: at(0.5), high: at(0.95) }, duration: +(x.length / rate).toFixed(3) };
}

export function wav(samples: Int16Array, rate: number) {
  const h = Buffer.alloc(44); h.write("RIFF", 0); h.writeUInt32LE(36 + samples.length * 2, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(samples.length * 2, 40);
  return Buffer.concat([h, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)]);
}
// One decode, many cuts. 12 ms fades, so no cut can click. x: mono 16-bit at `rate` (24000 Hz in the app)
export function clips(x: Int16Array, cuts: { a: number; b: number }[], rate = 24000) {
  const fade = Math.round(rate * 0.012);
  return cuts.map(({ a, b }) => { const s = Int16Array.from(x.subarray(Math.floor(a * rate), Math.ceil(b * rate))); for (let i = 0; i < fade && i < s.length; i++) { s[i] *= i / fade; s[s.length - 1 - i] *= i / fade; } return wav(s, rate); });
}
// The quietest stretch of the note, to loop under her pieces. Two seconds when she leaves a gap that long
// that is still quiet, else the quietest 0.4 s.
export function roomTone({ loud }: { loud: number[] }) {
  const find = (len: number) => { const n = Math.round(len * FPS); let best = 1e9, at = 0, run = 0; for (let i = 0; i < loud.length; i++) { run += loud[i] - (i >= n ? loud[i - n] : 0); if (i >= n - 1 && run < best) { best = run; at = i - n + 1; } } return { a: at / FPS, b: at / FPS + len, mean: best / n, n }; };
  const long = find(2);
  if (long.n <= loud.length && Math.max(...loud.slice(Math.round(long.a * FPS), Math.round(long.b * FPS))) < 25) return { a: long.a, b: long.b };
  const short = find(0.4);
  return { a: short.a, b: +(short.a + 0.4).toFixed(3) };
}
