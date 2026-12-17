// Scores the understanding on the labelled notes in eval/notes.json.
//   node eval/score.ts guards [--unseen]        free: does code alone stop every decoy, and keep every real ask?
//   node --env-file=.env.local eval/score.ts run <id> [<id>...]   one real model call per id, saved in eval/runs/
//   node eval/score.ts score [--unseen]         free: rescores every saved run with today's code
// Unseen notes are left out unless --unseen is given. Real calls are capped at 16 in total (eval/runs/log.jsonl).
import fs from "node:fs";
import { check, isAsk } from "../lib/contract/check.ts";
import type { Piece, Word } from "../lib/contract/types.ts";
import { ask } from "../lib/server/write.ts";

const DIR = new URL(".", import.meta.url).pathname, RUNS = DIR + "runs/", LOG = RUNS + "log.jsonl", CAP = 16;
type Want = { type: string | string[]; words: string; alt?: string[]; names?: string[]; unit?: string; limits?: { side: string; at: string }[]; place?: string; branch?: boolean };
type Labelled = { id: string; set: string; kind?: string; text?: string; stt?: string; asks: Want[]; decoys: string[]; optional?: string[]; gap?: string[]; tags?: string[] };
const all = JSON.parse(fs.readFileSync(DIR + "notes.json", "utf8")) as { notes: Labelled[]; heard: Labelled[] };
const notes = [...all.notes, ...all.heard];
const unseen = process.argv.includes("--unseen");
const chosen = (n: Labelled) => unseen || n.set !== "unseen";

function wordsOf(n: Labelled): { words: Word[]; duration: number | null } {
  if (n.text) return { words: n.text.split(/\s+/).filter(Boolean).map((t) => ({ t, kind: /^\[/.test(t) ? "sound" : "word" }) as Word), duration: null };
  const raw = JSON.parse(fs.readFileSync(new URL(n.stt!, new URL("..", import.meta.url)), "utf8"));
  const o = raw.output ?? raw;
  const words = (o.words as { type: string; text: string; start: number; end: number }[]).filter((w) => w.type !== "spacing")
    .map((w) => ({ t: w.text, a: w.start, b: w.end, kind: w.type === "audio_event" ? "sound" : "word" }) as Word);
  return { words, duration: o.audio_duration_secs ?? null };
}
const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]/g, " ").replace(/\s+/g, " ").trim();
function find(words: Word[], phrase: string): [number, number] | null {
  const want = norm(phrase).split(" "), have = words.map((w) => norm(w.t));
  for (let i = 0; i + want.length <= have.length; i++) {
    let k = 0, j = i;
    for (; k < want.length && j < have.length; j++) { if (!have[j]) continue; if (have[j] !== want[k]) break; k++; }
    if (k === want.length) return [i, j - 1];
  }
  return null;
}
const overlaps = (p: { from: number; to: number }, s: [number, number] | null) => !!s && p.from <= s[1] && s[0] <= p.to;
const fork = (s: [number, number]) => `root = Note([x])\nx = Fork([${s[0]}, ${s[1]}], $x, "Yes.", "No.")\n$x = null`;

// ---- guards: the code alone, on every decoy and every real ask ----
function guards() {
  let stopped = 0, decoys = 0, kept = 0, asks = 0;
  for (const n of notes.filter(chosen)) {
    const { words, duration } = wordsOf(n);
    for (const [label, list, want] of [["decoy", [...n.decoys, ...(n.tags ?? [])], "stopped"], ["ask", n.asks.map((a) => a.words), "kept"]] as const) {
      for (const phrase of list) {
        const s = find(words, phrase);
        if (!s) { console.log(`  ${n.id}: cannot find "${phrase}"`); continue; }
        const c = check(fork(s), words, { duration });
        const isStopped = !c.ok || !c.pieces.some(isAsk);
        const why = c.ok ? c.dropped.map((d) => d.why).join(", ") : c.why.join("; ");
        if (label === "decoy" && !(n.tags ?? []).includes(phrase)) { decoys++; if (isStopped) stopped++; }
        if (label === "ask") { asks++; if (!isStopped) kept++; }
        const good = (want === "stopped") === isStopped;
        console.log(`${good ? "  ok " : "  -- "} ${n.id.padEnd(22)} ${label.padEnd(5)} ${isStopped ? "stopped" : "kept   "} "${phrase}"${why ? "  (" + why + ")" : ""}`);
      }
    }
  }
  console.log(`\ndecoys stopped by code alone: ${stopped}/${decoys} · real asks kept by code: ${kept}/${asks}`);
}

// ---- run: one real call per id ----
async function run(ids: string[]) {
  const used = fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).length : 0;
  if (used + ids.length > CAP) throw Error(`only ${CAP - used} real calls left`);
  fs.mkdirSync(RUNS, { recursive: true });
  await Promise.all(ids.map(async (id) => {
    const n = notes.find((x) => x.id === id);
    if (!n) throw Error("no note " + id);
    const { words } = wordsOf(n);
    const a = await ask(words, null, AbortSignal.timeout(60_000));
    const at = new Date().toISOString();
    fs.appendFileSync(LOG, JSON.stringify({ id, at, ...("out" in a ? { ms: a.ms } : a) }) + "\n");
    if ("out" in a) fs.writeFileSync(`${RUNS}${id}.${at.replace(/[:.]/g, "-")}.openui`, a.out);
    console.log(id, "out" in a ? `${a.ms} ms` : JSON.stringify(a));
  }));
}

// ---- score: every saved run, today's code ----
function score() {
  const log = fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  const t = { runs: 0, ok: 0, asks: 0, found: 0, exact: 0, type: 0, decoys: 0, lifted: 0, extra: 0, ms: [] as number[] };
  for (const f of fs.readdirSync(RUNS).filter((f) => f.endsWith(".openui")).sort()) {
    const id = f.split(".")[0], n = notes.find((x) => x.id === id);
    if (!n || !chosen(n)) continue;
    const at = f.slice(id.length + 1, -7), meta = log.find((l) => l.id === id && l.at.replace(/[:.]/g, "-") === at);
    const { words, duration } = wordsOf(n), program = fs.readFileSync(RUNS + f, "utf8");
    const c = check(program, words, { duration, date: new Date("2026-12-18T12:00:00Z") });
    t.runs++; if (c.ok) t.ok++; if (meta?.ms) t.ms.push(meta.ms);
    const asks = c.pieces.filter(isAsk), used = new Set<Piece>(), lines: string[] = [];
    for (const w of n.asks) {
      t.asks++;
      const s = find(words, w.words), p = asks.find((q) => !used.has(q) && overlaps(q, s));
      if (!p) { lines.push(`    MISSED ${w.type} "${w.words}"`); continue; }
      used.add(p); t.found++;
      const typeOk = (Array.isArray(w.type) ? w.type : [w.type]).includes(p.type); if (typeOk) t.type++;
      const exact = [w.words, ...(w.alt ?? [])].some((x) => norm(x) === norm(p.text)); if (exact) t.exact++;
      const notes: string[] = [];
      if (!typeOk) notes.push(`type ${p.type}`);
      if (!exact) notes.push(`print "${p.text}"`);
      if (p.type === "Slide" && w.limits) { const got = p.walls.filter((x) => x.by === "her").map((x) => x.side + " " + x.at).join(", "), want = w.limits.map((x) => x.side + " " + x.at).join(", "); if (got !== want) notes.push(`walls [${got}] want [${want}]`); }
      if (p.type === "Slide" && w.unit && p.unit !== w.unit) notes.push(`unit ${p.unit}`);
      if (p.type === "Slide" && w.place && p.place?.text !== w.place) notes.push(`place ${p.place?.text ?? "none"}`);
      if (p.type === "Beads" && w.names && p.names.map((x) => x.text).join(",") !== w.names.join(",")) notes.push(`names ${p.names.map((x) => x.text).join(",")}`);
      lines.push(`    ${notes.length ? "~" : "ok"} ${p.type} "${p.text}"${notes.length ? "  [" + notes.join("; ") + "]" : ""}`);
    }
    for (const d of n.decoys) { t.decoys++; const s = find(words, d); if (asks.some((q) => overlaps(q, s))) { t.lifted++; lines.push(`    DECOY LIFTED "${d}"`); } }
    for (const q of asks.filter((q) => !used.has(q))) {
      const ok = [...(n.optional ?? [])].some((o) => overlaps(q, find(words, o)));
      const gap = (n.gap ?? []).some((o) => overlaps(q, find(words, o)));
      if (!ok) { t.extra++; lines.push(`    EXTRA ${q.type} "${q.text}"${gap ? " (three choices on two ends)" : ""}`); }
    }
    for (const q of c.pieces.filter((q) => !isAsk(q))) lines.push(`    ${q.type} "${q.text}"`);
    for (const q of asks) lines.push(`      says: ${Object.values(q.sentences ?? {}).slice(0, 3).join(" | ")}`);
    for (const d of c.dropped) lines.push(`    dropped ${d.id}: ${d.why}${d.text ? ` "${d.text}"` : ""}`);
    console.log(`\n${id} ${meta?.ms ?? "?"} ms  check ${c.ok ? "passed" : "REFUSED: " + c.why.join("; ")}`);
    console.log(lines.join("\n"));
  }
  const ms = t.ms.sort((a, b) => a - b);
  console.log(`\nruns ${t.runs} · passed the check ${t.ok}/${t.runs} · asks found ${t.found}/${t.asks} · right piece ${t.type}/${t.found} · exact words ${t.exact}/${t.found} · decoys lifted ${t.lifted}/${t.decoys} · extra asks ${t.extra} · ms ${ms.join(", ")}`);
}

const [cmd, ...rest] = process.argv.slice(2).filter((a) => a !== "--unseen");
if (cmd === "guards") guards();
else if (cmd === "run") await run(rest);
else if (cmd === "score") score();
else console.log("guards | run <id>... | score");
