// Builds the samples in public/samples: the exact Note objects the page loads, with their sounds.
//
//   npm run sample                              rebuild every sample listed in scripts/samples.json
//   npm run sample -- mum <folder or sound> [--name Mum] [--hours maps.json]
//                                               add or replace one, and list it
//
// A folder holds note.m4a, and may hold stt.json (the hearing) and program.openui (the screen), as in
// sources/<id>. A sound file is a real recording: it is converted, heard through Monid (paid, about
// 1.7 cents for 4:37) and written by the free model (one or two calls), and what came back is kept in
// recordings/<id>/ so a rebuild never pays twice. --hours takes a saved Google Maps answer for the Slide's place.
import fs from "node:fs";
import path from "node:path";
import { addHours, check, clock, dayOf, cut, type CheckedPiece } from "../lib/contract/check.ts";
import { clips, envelope, roomTone } from "../lib/contract/envelope.ts";
import type { Hours, Note, Piece, Word } from "../lib/contract/types.ts";
import { prepare } from "../lib/server/audio.ts";
import { hear } from "../lib/server/hear.ts";
import { pick, type Maps } from "../lib/server/hours.ts";
import { link, remove, slot, upload } from "../lib/server/monid.ts";
import { stamp } from "../lib/server/note.ts";
import { write } from "../lib/server/write.ts";

// program: a screen written later than the folder's own, used instead of it
type Entry = { id: string; name: string; from: string; hours?: string; program?: string };
const ROOT = path.resolve(import.meta.dirname, ".."), LIST = path.join(ROOT, "scripts/samples.json"), OUT = path.join(ROOT, "public/samples");
const list: Entry[] = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, "utf8")) : [];

const [id, from, ...rest] = process.argv.slice(2);
const flag = (k: string) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
if (id) {
  if (!from) throw Error("usage: make-sample <id> <folder or sound> [--name Name] [--hours maps.json]");
  const old = list.find((e) => e.id === id);
  const rel = (f: string) => path.relative(ROOT, path.resolve(f)); // kept relative to the repo
  const entry: Entry = { id, name: flag("--name") ?? old?.name ?? id, from: rel(from), ...(flag("--hours") ? { hours: rel(flag("--hours")!) } : old?.hours ? { hours: old.hours } : {}) };
  list.splice(old ? list.indexOf(old) : list.length, old ? 1 : 0, entry);
}
for (const e of id ? list.filter((x) => x.id === id) : list) await build(e);
fs.writeFileSync(LIST, JSON.stringify(list, null, 1) + "\n");
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(list.map((e) => ({ id: e.id, person: { id: e.id, name: e.name } })), null, 1) + "\n");

async function build(e: Entry) {
  e = { ...e, from: path.resolve(ROOT, e.from), ...(e.hours ? { hours: path.resolve(ROOT, e.hours) } : {}) };
  const t0 = Date.now(), isFolder = fs.statSync(e.from).isDirectory();
  const src = isFolder ? e.from : path.join(ROOT, "recordings", e.id);
  const sound = isFolder ? path.join(src, "note.m4a") : e.from;
  fs.mkdirSync(src, { recursive: true });
  const prep = await prepare(fs.readFileSync(sound));
  if (prep.long) throw Error(`${e.id}: longer than 5:00`);
  const env = await envelope(prep.pcm8);

  // the hearing, paid once and kept
  const sttFile = path.join(src, "stt.json"), sizeFile = path.join(src, "heard-size");
  if (!isFolder && fs.existsSync(sttFile) && fs.readFileSync(sizeFile, "utf8") !== String(fs.statSync(sound).size)) fs.rmSync(sttFile); // a new recording
  if (!fs.existsSync(sttFile)) {
    const file = `notes/${stamp()}.m4a`;
    try {
      await upload(await slot(file, 4_000_000), prep.m4a, "audio/mp4");
      const h = await hear(await link(file), prep.duration);
      fs.writeFileSync(sttFile, JSON.stringify({ words: h.words, cost: h.cost }));
      fs.writeFileSync(sizeFile, String(fs.statSync(sound).size));
      console.log(`${e.id}: heard in ${h.ms} ms for $${h.cost}`);
    } finally { await remove(file); }
  }
  const stt = JSON.parse(fs.readFileSync(sttFile, "utf8"));
  // sources/<id>/stt.json keeps Monid's raw shape; recordings/<id>/stt.json is already words
  const words: Word[] = stt.words ?? stt.output.words.filter((w: { type: string }) => w.type !== "spacing")
    .map((w: { text: string; start: number; end: number; type: string }) => ({ t: w.text, a: w.start, b: w.end, kind: w.type === "audio_event" ? "sound" : "word" }));
  const hearing = stt.cost ?? (stt.billing?.reportedCost?.value ?? 0) / 1e6;

  // the screen, written once and kept
  const programFile = e.program ? path.resolve(ROOT, e.program) : path.join(src, "program.openui"), date = new Date();
  if (!fs.existsSync(programFile)) {
    const w = await write(words, { loud: env.loud, duration: prep.duration, date, signal: new AbortController().signal });
    if (!w.ok) throw Error(`${e.id}: not written (${w.why}): ${w.reasons.join(" | ")}`);
    fs.writeFileSync(programFile, w.program);
    console.log(`${e.id}: written in ${w.ms.join(", ")} ms, ${w.tries} tries`);
  }
  const program = fs.readFileSync(programFile, "utf8");
  const r = check(program, words, { loud: env.loud, duration: prep.duration, date });
  if (!r.ok) throw Error(`${e.id}: the check refused the screen: ${r.why.join("; ")}`);

  // the sounds: one per piece and per wall of hers, and her room tone
  const dir = path.join(OUT, e.id);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "note.m4a"), prep.m4a);
  const pieces = r.pieces as CheckedPiece[], jobs: { name: string; at: { a: number; b: number }; set: (c: { url: string; a: number; b: number }) => void }[] = [];
  for (const p of pieces) {
    jobs.push({ name: p.id, at: p.cut!, set: (c) => { p.clip = c; delete p.cut; } });
    if (p.type === "Slide") p.walls.forEach((w, i) => {
      const ww = w as typeof w & { cut?: { a: number; b: number } };
      jobs.push({ name: `${p.id}-wall${i}`, at: ww.cut ?? cut(words, [w.from!, w.to!], env.loud, prep.duration), set: (c) => { w.clip = c; delete ww.cut; } });
    });
  }
  const tone = roomTone(env);
  const wavs = clips(prep.pcm24, [...jobs.map((j) => j.at), tone]);
  jobs.forEach((j, i) => { fs.writeFileSync(path.join(dir, j.name + ".wav"), wavs[i]); j.set({ url: j.name + ".wav", a: j.at.a, b: j.at.b }); });
  fs.writeFileSync(path.join(dir, "tone.wav"), wavs.at(-1)!);

  // the place's hours, from a saved answer
  let hours: Hours | null = null;
  const slide = pieces.find((p) => p.type === "Slide" && p.unit === "time" && p.place);
  if (e.hours && slide?.type === "Slide") {
    const raw = JSON.parse(fs.readFileSync(e.hours, "utf8")) as { output: Maps };
    hours = pick(raw.output, slide.id, slide.place!.text, dayOf(words, slide.from, date), null).hours;
    if (!hours) console.log(`${e.id}: the saved place answer does not match "${slide.place!.text}", no hours`);
    // the hours stand on the rail as the place's walls, as they do when they arrive live
    else { const i = pieces.indexOf(slide); pieces[i] = addHours(slide as Parameters<typeof addHours>[0], hours) as typeof slide; }
  }

  const note: Note = {
    v: 1, id: e.id, person: { id: e.id, name: e.name }, source: "sample", receivedAt: date.toISOString(), stage: "ready",
    audio: { url: "note.m4a", type: "audio/mp4", bytes: prep.m4a.byteLength }, duration: prep.duration, words,
    fps: 50, loud: env.loud, pitch: env.pitch, voice: env.voice, tone: { url: "tone.wav", a: tone.a, b: tone.b },
    program, pieces: pieces as Piece[], holds: !!r.holds, seconds: r.seconds ?? 0, hours,
    cost: { hearing, hours: 0 }, answers: {}, back: [], kept: [], sentAt: null,
  };
  fs.writeFileSync(path.join(dir, "note.json"), JSON.stringify(note));
  console.log(`${e.id}: ${clock(note.duration)} -> ${clock(note.seconds)} (${note.seconds} s), ${pieces.map((p) => p.type + ":" + p.id).join(" ")}, ${fs.statSync(path.join(dir, "note.json")).size} bytes, ${Date.now() - t0} ms`);
}
