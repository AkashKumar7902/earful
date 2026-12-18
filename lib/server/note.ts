// POST /api/note, step by step. Everything that can overlap does:
//   the upload slot is asked for as the request starts, the line is measured while Monid hears,
//   a second writing attempt starts beside the first after 8 s, the sound is removed at Monid as soon as it has been
//   heard (and on any failure), and everything stops when the visitor leaves.
import { randomBytes } from "node:crypto";
import { dayOf, type CheckedPiece } from "../contract/check.ts";
import { clips, envelope, roomTone, type Envelope } from "../contract/envelope.ts";
import type { NoteEvent, Plain, SlidePiece, WireClip, WirePiece } from "../contract/types.ts";
import { peakDb, prepare } from "./audio.ts";
import { within } from "./budget.ts";
import { capFor, hear } from "./hear.ts";
import { areaOf, hoursFor, kindNear } from "./hours.ts";
import { link, refused, remove, slot, upload } from "./monid.ts";
import { allow } from "./visitors.ts";
import { write } from "./write.ts";

export const BIGGEST = 4_000_000; // bytes, the most a note may weigh when it arrives
const SENT_DAILY = 30; // notes a visitor may send to be converted in a day, heard or not: ffmpeg is the server's own time
const M4A_CAP = 4_000_000; // 5:00 at 64 kb/s is about 2.4 MB
const QUIET_DB = -50;

export const stamp = () => Date.now().toString(36) + "-" + randomBytes(12).toString("base64url");

// The visitor's own day, so "Saturday" and the seven days on a rail are theirs, not the server's.
export function localDate(headers: Headers) {
  const zone = headers.get("x-earful-zone") ?? headers.get("x-vercel-ip-timezone");
  if (!zone) return new Date();
  try { return new Date(new Date().toLocaleString("en-US", { timeZone: zone })); } catch { return new Date(); }
}

type Job = { read: () => Promise<Uint8Array>; headers: Headers; visitor: string; signal: AbortSignal; send: (e: NoteEvent) => void };

export async function makeNote({ read, headers, visitor, signal, send }: Job) {
  const t0 = Date.now(), marks: string[] = [], mark = (s: string) => marks.push(`${s} ${((Date.now() - t0) / 1000).toFixed(2)}`);
  const file = `notes/${stamp()}.m4a`;
  if (!allow(visitor, "sent", SENT_DAILY)) { send({ e: "plain", why: "spent" }); send({ e: "end" }); return; }
  signal.addEventListener("abort", () => mark("gone"), { once: true });
  // asked for before the body is even read: it takes a few seconds and needs no bytes
  const slotP = slot(file, M4A_CAP, signal).finally(() => mark("slot"));
  slotP.catch(() => {});
  let parked: Promise<unknown> | null = null; // the bytes went to Monid: they must be removed
  const plain = (why: Plain) => { mark("plain " + why); send({ e: "plain", why }); };
  try {
    const bytes = await read(); mark("body");
    const prep = await prepare(bytes, signal); mark("convert");
    if (prep.long) return plain("long"); // the page keeps playing what was brought, whole
    send({ e: "sound", audio: prep.m4a.toString("base64"), type: "audio/mp4", bytes: prep.m4a.byteLength, duration: prep.duration }); mark("sound");

    // the line: drawn while the note is heard
    const lineP: Promise<Envelope> = envelope(prep.pcm8).then((env) => {
      const t = roomTone(env), [wav] = clips(prep.pcm24, [t]);
      send({ e: "line", fps: 50, loud: env.loud, pitch: env.pitch, voice: env.voice, tone: { wav: wav.toString("base64"), a: t.a, b: t.b } }); mark("line");
      return env;
    });
    lineP.catch(() => {}); // awaited below on every path but a visitor leaving mid-hearing, where it must not crash the process
    if (peakDb(prep.pcm8) < QUIET_DB) { await lineP; return plain("quiet"); }
    if (!allow(visitor, "note")) { await lineP; return plain("spent"); }
    if (!(await within(capFor(prep.duration), signal))) { await lineP; return plain("spent"); } // the day's budget, in Monid

    // hearing: slot, upload, link, Scribe
    let heard;
    try {
      const url = await slotP;
      parked = upload(url, prep.m4a, "audio/mp4", signal);
      await parked; mark("upload");
      const audioUrl = await link(file, signal); mark("link");
      heard = await hear(audioUrl, prep.duration, signal); mark("heard");
    } catch (e) {
      if (signal.aborted) return;
      console.error("[note] hearing", (e as Error).message); await lineP; return plain(refused(e) ? "spent" : "unheard");
    } finally {
      if (parked) parked = remove(file).then(() => mark("removed")); // as soon as it has been heard, or failed to be
    }
    send({ e: "heard", words: heard.words, cost: { hearing: heard.cost } });
    const env = await lineP;
    if (!heard.words.some((w) => w.kind === "word")) return plain("quiet");

    // writing, checked
    const date = localDate(headers);
    const w = await write(heard.words, { loud: env.loud, duration: prep.duration, date, signal }); mark(`written(${w.tries})`);
    if (signal.aborted) return;
    if (!w.ok) { console.error("[note] writing", w.reasons.join(" | ")); return plain(w.why); }
    const pieces = w.checked.pieces as CheckedPiece[];
    send({ e: "screen", program: w.program, pieces: wire(pieces, prep.pcm24), holds: w.checked.holds, seconds: w.checked.seconds ?? 0 }); mark("screen");

    // the place's hours, when a time question names one
    const slide = pieces.find((p): p is SlidePiece => p.type === "Slide" && p.unit === "time" && !!p.place);
    const area = areaOf(headers);
    if (slide && area) {
      try {
        const kind = kindNear(heard.words, slide.place!);
        const h = await hoursFor(slide.id, slide.place!.text, kind, dayOf(heard.words, slide.from, date), area, signal); mark(`hours(${h?.found ?? 0})`);
        if (h?.hours) send({ e: "hours", hours: h.hours, cost: { hours: h.cost } });
      } catch (e) { console.error("[note] hours", (e as Error).message); }
    }
  } catch (e) {
    if (!signal.aborted) { console.error("[note]", (e as Error).message); plain("unheard"); }
  } finally {
    send({ e: "end" }); mark("end");
    if (parked) await parked; // a slot that never got its bytes holds nothing
    console.log(`[note] ${signal.aborted ? "gone " : ""}${marks.join(" · ")}`);
  }
}

// Pieces on the wire carry their sounds as base64 WAV.
function wire(pieces: CheckedPiece[], pcm24: Int16Array): WirePiece[] {
  const cuts: { a: number; b: number }[] = [];
  for (const p of pieces) { cuts.push(p.cut!); for (const w of (p.type === "Slide" ? p.walls : []) as CheckedPiece["walls"] & {}) if (w.cut) cuts.push(w.cut); }
  const wavs = clips(pcm24, cuts).map((b) => b.toString("base64"));
  let i = 0;
  const clip = (c: { a: number; b: number }): WireClip => ({ wav: wavs[i++], a: c.a, b: c.b });
  return pieces.map(({ cut, ...p }) => {
    const out = { ...p, clip: clip(cut!) } as Record<string, unknown>;
    if (p.type === "Slide") out.walls = (p.walls as CheckedPiece["walls"] & {}).map(({ cut: c, ...w }) => (c ? { ...w, clip: clip(c) } : w));
    return out as unknown as WirePiece;
  });
}
