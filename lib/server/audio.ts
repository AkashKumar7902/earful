// One ffmpeg run turns whatever was sent (WhatsApp's Ogg Opus, Safari's MP4, a WAV...) into the M4A the page plays
// and the two decoded copies the server measures and cuts. Files in the temp folder: an M4A cannot be written to a pipe.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

export const LONGEST = 300; // seconds: 5:00
export type Prepared = { m4a: Buffer; pcm8: Int16Array; pcm24: Int16Array; duration: number; long: boolean };

// The demuxers a voice note can come in. Nothing that can point at other files (playlists, concat) is allowed.
const FORMATS = "ogg,mov,matroska,webm,wav,mp3,aac,flac,caf,amr,w64";

export async function prepare(input: Uint8Array, signal?: AbortSignal): Promise<Prepared> {
  const dir = os.tmpdir(), id = randomUUID(), f = (ext: string) => path.join(dir, `earful-${id}.${ext}`);
  try {
    await fs.writeFile(f("in"), input);
    await ffmpeg([
      "-nostdin", "-v", "error", "-protocol_whitelist", "file", "-format_whitelist", FORMATS,
      "-t", String(LONGEST + 0.5), "-i", f("in"),
      "-map", "0:a:0", "-map_metadata", "-1", "-ac", "1", "-c:a", "aac", "-aac_coder", "fast", "-b:a", "64k", "-movflags", "+faststart", f("m4a"),
      "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "s16le", f("p8"),
      "-map", "0:a:0", "-ac", "1", "-ar", "24000", "-f", "s16le", f("p24"),
    ], signal);
    const [m4a, p8, p24] = await Promise.all([fs.readFile(f("m4a")), fs.readFile(f("p8")), fs.readFile(f("p24"))]);
    const pcm = (b: Buffer) => new Int16Array(b.buffer, b.byteOffset, b.byteLength >> 1);
    const duration = +(p8.byteLength / 2 / 8000).toFixed(3);
    return { m4a, pcm8: pcm(p8), pcm24: pcm(p24), duration, long: duration > LONGEST };
  } finally {
    await Promise.all(["in", "m4a", "p8", "p24"].map((e) => fs.rm(f(e), { force: true })));
  }
}

function ffmpeg(args: string[], signal?: AbortSignal) {
  return new Promise<void>((ok, no) => {
    if (!ffmpegPath) return no(new Error("no ffmpeg"));
    const p = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"], signal });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
    p.on("error", no); // a wrong path would otherwise hang the stream for ever
    p.on("close", (code) => (code === 0 ? ok() : no(new Error(`ffmpeg ${code}: ${err.trim()}`))));
  });
}

// Loudest point of the whole note in dB under full scale, from the 8 kHz copy: a note that never rises above
// a whisper of the noise floor is not sent to be heard.
export function peakDb(x: Int16Array) {
  let peak = 0; const win = 400;
  for (let s = 0; s + win <= x.length; s += win) { let e = 0; for (let i = s; i < s + win; i++) e += x[i] * x[i]; peak = Math.max(peak, e / win); }
  return 10 * Math.log10(peak / 32768 ** 2 + 1e-12);
}
