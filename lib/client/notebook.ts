// Every note on this device, in memory and in IndexedDB, with one way to listen for changes.
// Samples come from /samples and are never sent to the server; only their answers are kept here.
import { railFor } from "../contract/check.ts";
import type { Answers, Note, Piece, Source } from "../contract/types.ts";
import { allNotes, allPeople, dropSound, forgetNote, saveNote, savePerson, soundsOf, withUrls, type Person } from "./store.ts";
import { apply, sendNote } from "./stream.ts";

export type State = { loaded: boolean; notes: Note[]; people: Person[] };
let state: State = { loaded: false, notes: [], people: [] };
const listeners = new Set<() => void>();
const urls = new Map<string, string[]>(); // blob urls made for a note, freed when it goes
const running = new Map<string, AbortController>();

export const subscribe = (f: () => void) => { listeners.add(f); return () => listeners.delete(f); };
export const snapshot = () => state;
const emit = () => listeners.forEach((f) => f());
const put = (n: Note) => {
  const i = state.notes.findIndex((x) => x.id === n.id);
  state = { ...state, notes: i < 0 ? [...state.notes, n] : state.notes.map((x) => (x.id === n.id ? n : x)) };
  emit();
};
const find = (id: string) => state.notes.find((n) => n.id === id);

// ---- loading ----
// /?fresh opens the samples as a first visit finds them: their answers, sends and throws are forgotten. Notes you
// brought keep theirs.
export const fresh = typeof location !== "undefined" && new URLSearchParams(location.search).has("fresh");
let opening: Promise<void> | null = null;
export const load = () => (opening ??= open());
async function open() {
  if (fresh) {
    localStorage.removeItem(THROWN);
    for (const n of await allNotes()) if (n.source === "sample") await forgetNote(n.id);
  }
  const [stored, people] = await Promise.all([allNotes(), allPeople()]);
  const samples = await loadSamples(stored);
  const brought: Note[] = [];
  for (const n of stored.filter((n) => n.source !== "sample")) {
    const sounds = await soundsOf(n.id), made: string[] = [];
    urls.set(n.id, made);
    const urlOf = (name: string) => { const b = sounds[name]; if (!b) return null; const u = URL.createObjectURL(b); made.push(u); return u; };
    let note = withUrls(n, urlOf);
    if (!sounds.note && sounds.original) note = { ...note, audio: { ...note.audio, url: urlOf("original") ?? "" } };
    brought.push(note);
  }
  state = { loaded: true, notes: [...samples, ...brought], people: mergePeople(people, samples) };
  emit();
  // A reload in the middle of hearing or writing starts again from the stored sound.
  for (const n of brought) if (!["ready", "plain"].includes(n.stage)) void resume(n.id);
}

type SampleEntry = { id: string; person: { id: string; name: string } };
// A sample thrown off the shelf stays thrown: samples come from /samples on every load, so the device remembers which went.
const THROWN = "earful.thrown";
const thrown = (): string[] => { try { return JSON.parse(localStorage.getItem(THROWN) ?? "[]"); } catch { return []; } };
async function loadSamples(stored: Note[]): Promise<Note[]> {
  const r = await fetch("/samples/index.json", { cache: "no-cache" }).catch(() => null);
  if (!r?.ok) return [];
  const gone = thrown(), list = ((await r.json()) as SampleEntry[]).filter((s) => !gone.includes(s.id));
  // a sample that does not arrive is left out; the notes on this device still open
  const loaded = await Promise.all(list.map(async ({ id }) => {
    const base = `/samples/${id}/`;
    const r = await fetch(base + "note.json", { cache: "no-cache" }).catch(() => null);
    if (!r?.ok) return null;
    const fresh = (await r.json()) as Note;
    const urlOf = (name: string) => base + (name === "note" ? "note.m4a" : name + ".wav");
    let note = withUrls(fresh, urlOf);
    // a day rail starts today, wherever the sample was made
    note = { ...note, pieces: note.pieces.map((p) => (p.type === "Slide" && p.unit === "day" ? { ...p, rail: railFor("day", p.walls) } : p)) as Piece[] };
    // your answers survive a reload, unless the sample itself has changed since
    const old = stored.find((s) => s.id === id);
    if (old && old.program === fresh.program && old.audio.bytes === fresh.audio.bytes)
      note = { ...note, answers: old.answers, back: old.back, kept: old.kept, sentAt: old.sentAt };
    return note;
  }));
  return loaded.filter((n): n is Note => !!n);
}
function mergePeople(stored: Person[], samples: Note[]): Person[] {
  const out = [...stored];
  for (const n of samples) if (!out.some((p) => p.id === n.person.id)) out.push({ id: n.person.id, name: n.person.name, field: null, place: out.length });
  return out.sort((a, b) => a.place - b.place);
}

// ---- a note nobody has heard ----
// Resolves to its id as soon as it is on the list (and every listener has seen it); hearing and writing go on after.
export async function bring(sound: Blob, source: Exclude<Source, "sample">) {
  await load(); // loading replaces the list, so a note brought before it ends would vanish and its answer be lost
  const id = "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const original = URL.createObjectURL(sound);
  urls.set(id, [original]);
  const note: Note = {
    v: 1, id, person: { id, name: null }, source, receivedAt: new Date().toISOString(), stage: "arriving",
    audio: { url: original, type: sound.type, bytes: sound.size }, duration: 0, words: [], fps: 50, loud: [], pitch: [], voice: { low: 0, mid: 0, high: 0 }, tone: null,
    program: "", pieces: [], holds: false, seconds: 0, hours: null, cost: { hearing: 0, hours: 0 }, answers: {}, back: [], kept: [], sentAt: null,
  };
  put(note);
  void saveNote(note, { original: sound }).catch((e) => console.error(e)).then(() => {
    if (state.notes.filter((n) => n.source !== "sample").length === 1) void navigator.storage?.persist?.();
    return run(id, sound);
  });
  return id;
}
async function resume(id: string) {
  const { original } = await soundsOf(id);
  if (original) await run(id, original);
  else await update(id, (n) => ({ ...n, stage: "plain", why: "unheard" }));
}
async function run(id: string, sound: Blob) {
  running.get(id)?.abort();
  const stop = new AbortController(); running.set(id, stop);
  try {
    for await (const e of sendNote(sound, stop.signal)) {
      const n = find(id); if (!n) return;
      const r = apply(n, e);
      urls.get(id)?.push(...newUrls(n, r.note));
      put(r.note);
      await saveNote(r.note, r.sounds);
      if (e.e === "screen") await dropSound(id, "original");
    }
  } catch (e) {
    if (stop.signal.aborted) return;
    console.error(e);
  } finally {
    if (running.get(id) === stop) running.delete(id);
  }
  // a stream that ends without a screen leaves a plain bubble
  const n = find(id);
  if (n && n.stage !== "ready" && n.stage !== "plain") await update(id, (x) => ({ ...x, stage: "plain", why: "unheard" }));
}
// blob urls that appeared in a note, so they can be freed with it
function newUrls(before: Note, after: Note) {
  const all = (n: Note) => [n.audio.url, n.tone?.url, ...n.pieces.flatMap((p) => [p.clip?.url, ...(p.type === "Slide" ? p.walls.map((w) => w.clip?.url) : [])])].filter((u): u is string => !!u?.startsWith("blob:"));
  const had = new Set(all(before));
  return all(after).filter((u) => !had.has(u));
}

// A note shared from the iPhone Shortcut waits at /api/share/:id, once.
const fetching = new Map<string, Promise<string | null>>();
export function fromShare(shareId: string) {
  if (!fetching.has(shareId)) fetching.set(shareId, (async () => {
    const r = await fetch(`/api/share/${encodeURIComponent(shareId)}`);
    if (!r.ok) return null;
    return bring(await r.blob(), "share");
  })());
  return fetching.get(shareId)!;
}

// ---- what you do to a note ----
async function update(id: string, f: (n: Note) => Note) {
  const n = find(id); if (!n) return;
  const next = f(n);
  put(next);
  await saveNote(next);
}
// The Renderer's state, as onStateUpdate gives it: only the $variables are answers.
export const answer = (id: string, s: Answers) =>
  update(id, (n) => ({ ...n, answers: Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith("$"))) }));
export const putBack = (id: string, piece: string, back = true) =>
  update(id, (n) => ({ ...n, back: back ? [...new Set([...n.back, piece])] : n.back.filter((p) => p !== piece) }));
export const keep = (id: string, piece: string, kept = true) =>
  update(id, (n) => ({ ...n, kept: kept ? [...new Set([...n.kept, piece])] : n.kept.filter((p) => p !== piece) }));
export const sent = (id: string) => update(id, (n) => ({ ...n, sentAt: new Date().toISOString() }));
export const moveTo = (id: string, person: Person) => update(id, (n) => ({ ...n, person: { id: person.id, name: person.name } }));
export async function nameSomeone(p: Person) {
  await savePerson(p);
  state = { ...state, people: [...state.people.filter((x) => x.id !== p.id), p].sort((a, b) => a.place - b.place) };
  emit();
}
export async function forget(id: string) {
  if (find(id)?.source === "sample") localStorage.setItem(THROWN, JSON.stringify([...new Set([...thrown(), id])]));
  running.get(id)?.abort();
  urls.get(id)?.forEach((u) => URL.revokeObjectURL(u)); urls.delete(id);
  state = { ...state, notes: state.notes.filter((n) => n.id !== id) };
  emit();
  await forgetNote(id);
}
