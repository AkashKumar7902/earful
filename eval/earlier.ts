// Free. Code alone on notes written by others before these rules (stress/p03, ear/t1, the v2 scripts), then every stored
// program from the earlier rounds replayed: the original check.mjs against today's check.  node eval/earlier.ts
import fs from "node:fs";
import { check, isAsk } from "../lib/contract/check.ts";
// @ts-ignore
import * as OLD from "../../burn-the-chat-2026-12-17/v2/design/contract/check.mjs";
const V2 = new URL("../../burn-the-chat-2026-12-17/v2/", import.meta.url).pathname;
const norm = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]/g, " ").replace(/\s+/g, " ").trim();
const find = (W: any[], q: string) => { const b = norm(q).split(" "), a = W.map((w) => norm(w.t)); for (let i = 0; i + b.length <= a.length; i++) { let k = 0, j = i; for (; k < b.length && j < a.length; j++) { if (!a[j]) continue; if (a[j] !== b[k]) break; k++; } if (k === b.length) return [i, j - 1]; } return null; };
const stt = (f: string) => { const o = JSON.parse(fs.readFileSync(f, "utf8")); const x = o.output ?? o; return { W: x.words.filter((w: any) => w.type !== "spacing").map((w: any) => ({ t: w.text, a: w.start, b: w.end, kind: w.type === "audio_event" ? "sound" : "word" })), duration: x.audio_duration_secs }; };
const txt = (t: string) => ({ W: t.replace(/\[([a-z ]+)\]/g, (m, a) => "[" + a.replace(/ /g, "_") + "]").split(/\s+/).filter(Boolean).map((t) => ({ t, kind: /^\[/.test(t) ? "sound" : "word" })), duration: null });
const p03 = JSON.parse(fs.readFileSync(V2 + "stress/p03/openui/notes.json", "utf8"));
const scripts = JSON.parse(fs.readFileSync(V2 + "design/scripts.json", "utf8")); const sn = Array.isArray(scripts) ? scripts : scripts.notes;
const sets: any[] = [];
for (const n of p03) sets.push({ id: "p03-" + n.id, ...(n.text.startsWith("@") ? { W: JSON.parse(fs.readFileSync(V2 + "stress/p03/openui/words.json", "utf8")).map((x: any) => ({ t: x.t, a: x.s, b: x.e, kind: "word" })), duration: null } : txt(n.text)), asks: n.asks, decoys: n.decoys });
const t1 = stt(V2 + "ear/t1.stt.json");
sets.push({ id: "t1", ...t1, asks: ["can you bring the big pot", "what time do you think youll be here", "is Sam still coming", "green or blue"], decoys: ["Should I have worn gloves", "what was I saying", "have we gone halves", "Can you hear the wind", "What else"] });
for (const n of sn.filter((x: any) => ["grandad", "story", "landlord", "mum"].includes(x.id))) sets.push({ id: "script-" + n.id, ...txt(n.text), asks: n.expected.map((e: any) => e.words), decoys: n.decoys.map((d: any) => d.words ?? d) });
let st = 0, dc = 0, kp = 0, ak = 0;
for (const s of sets) for (const [kind, list] of [["decoy", s.decoys], ["ask", s.asks]] as const) for (const q of list) {
  const sp = find(s.W, q); if (!sp) { console.log("  ?", s.id, q); continue; }
  const c = check(`root = Note([x])\nx = Fork([${sp[0]}, ${sp[1]}], $x, "Yes.", "No.")\n$x = null`, s.W, { duration: s.duration });
  const stopped = !c.ok || !c.pieces.some(isAsk), why = c.ok ? c.dropped.map((d) => d.why).join(",") : c.why.join(";");
  if (kind === "decoy") { dc++; if (stopped) st++; } else { ak++; if (!stopped) kp++; }
  if ((kind === "decoy") !== stopped) console.log(`  -- ${s.id} ${kind} ${stopped ? "stopped" : "kept"} "${q}" ${why}`);
}
console.log(`independent notes: decoys stopped by code ${st}/${dc}, real asks kept ${kp}/${ak}`);
// replay stored programs
const progs: any[] = [];
const C = V2 + "design/contract/";
for (const c of JSON.parse(fs.readFileSync(C + "calls.json", "utf8"))) { const s = sets.find((x) => x.id === (c.note === "t1" ? "t1" : "p03-" + c.note)); if (s && c.out) progs.push({ name: `calls#${c.n} ${c.note}`, out: c.out, ...s }); }
const mumH = stt(V2 + "notes/mum/stt.json"), llH = stt(V2 + "notes/landlord/stt.json"), grH = stt(V2 + "notes/grandad/stt.json");
for (const f of fs.readdirSync(C).filter((f) => /^t5-.*\.openui$/.test(f))) { const [, id, how] = /^t5-(\w+)-(\w+)-/.exec(f)!; const s = how === "heard" ? { mum: mumH, landlord: llH, grandad: grH }[id] : txt(sn.find((x: any) => x.id === id).text); progs.push({ name: f, out: fs.readFileSync(C + f, "utf8"), ...s }); }
for (const [id, s] of [["mum", mumH], ["landlord", llH], ["grandad", grH]] as const) progs.push({ name: `notes/${id}/program`, out: fs.readFileSync(V2 + `notes/${id}/program.openui`, "utf8"), ...s });
const show = (r: any) => r.ok ? r.pieces.filter((p: any) => ["Fork", "Slide", "Beads"].includes(p.type)).map((p: any) => `${p.type}:${p.text}`).join(" | ") : "REFUSED " + r.why.join("; ");
for (const p of progs) {
  const o: any = OLD.check(p.out, p.W, { duration: p.duration }), n = check(p.out, p.W, { duration: p.duration });
  const so = show(o), sn2 = show(n);
  console.log(`\n${p.name}\n  old: ${so}\n  new: ${so === sn2 ? "(same)" : sn2}`);
  if (n.ok) { const d = n.dropped.filter((x) => !o.dropped.some((y: any) => y.id === x.id && y.why === x.why)); if (d.length) console.log("  newly dropped:", JSON.stringify(d)); for (const q of n.pieces.filter((x: any) => x.type === "Fork")) { const a = (q as any).ends; const oq = o.pieces?.find((x: any) => x.id === q.id); if (oq && oq.ends && (oq.ends.a.says !== a.a.says || oq.ends.b.says !== a.b.says)) console.log(`  ends ${q.id}: ${a.a.says} / ${a.b.says}`); } }
}
