// What stays on the device (CONTRACT section 6). IndexedDB "earful", version 1:
//   notes   key id            the Note without urls
//   sounds  key noteId/name   Blobs: note, one per clip, tone, and original until ready
//   people  key id            name, field (colour), place in the shelf order
// Sound names: "note" (her whole line), "tone", a piece's id for its clip, "<piece id>-wall<n>" for her nth wall,
// "original" for what was brought, until the screen is ready.
import type { Note, Piece } from "../contract/types.ts";

export type Person = { id: string; name: string | null; field: string | null; place: number };

let db: Promise<IDBDatabase> | null = null;
function open() {
  return (db ??= new Promise((ok, no) => {
    const r = indexedDB.open("earful", 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore("notes", { keyPath: "id" });
      d.createObjectStore("sounds");
      d.createObjectStore("people", { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
}
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

// ---- urls are never stored: they are made from blobs on load ----
export const wallSound = (piece: Piece, i: number) => `${piece.id}-wall${i}`;
function withoutUrls(n: Note): Note {
  const strip = <T extends { url: string } | null | undefined>(c: T): T => (c ? { ...c, url: "" } : c);
  return {
    ...n, audio: strip(n.audio), tone: strip(n.tone),
    pieces: n.pieces.map((p) => ({ ...p, clip: strip(p.clip), ...(p.type === "Slide" ? { walls: p.walls.map((w) => ({ ...w, clip: strip(w.clip) })) } : {}) })) as Piece[],
  };
}
// Gives every sound in a note its url, from `urlOf(name)`.
export function withUrls(n: Note, urlOf: (name: string) => string | null): Note {
  const give = <T extends { url: string } | null | undefined>(c: T, name: string): T => (c ? { ...c, url: urlOf(name) ?? "" } : c);
  return {
    ...n, audio: give(n.audio, "note"), tone: give(n.tone, "tone"),
    pieces: n.pieces.map((p) => ({ ...p, clip: give(p.clip, p.id), ...(p.type === "Slide" ? { walls: p.walls.map((w, i) => ({ ...w, clip: give(w.clip, wallSound(p, i)) })) } : {}) })) as Piece[],
  };
}

export async function saveNote(n: Note, sounds: Record<string, Blob> = {}) {
  const d = await open(), t = d.transaction(["notes", "sounds"], "readwrite");
  t.objectStore("notes").put(withoutUrls(n));
  for (const [name, blob] of Object.entries(sounds)) t.objectStore("sounds").put(blob, `${n.id}/${name}`);
  await done(t);
}
export async function dropSound(noteId: string, name: string) {
  const d = await open(), t = d.transaction("sounds", "readwrite");
  t.objectStore("sounds").delete(`${noteId}/${name}`);
  await done(t);
}
export async function allNotes(): Promise<Note[]> {
  const d = await open();
  return ask(d.transaction("notes").objectStore("notes").getAll());
}
// Every sound of one note, by name.
export async function soundsOf(noteId: string): Promise<Record<string, Blob>> {
  const d = await open(), s = d.transaction("sounds").objectStore("sounds"), range = IDBKeyRange.bound(noteId + "/", noteId + "/\uffff");
  const [keys, blobs] = await Promise.all([ask(s.getAllKeys(range)), ask(s.getAll(range))]);
  return Object.fromEntries(keys.map((k, i) => [String(k).slice(noteId.length + 1), blobs[i] as Blob]));
}
export async function forgetNote(id: string) {
  const d = await open(), t = d.transaction(["notes", "sounds"], "readwrite");
  t.objectStore("notes").delete(id);
  t.objectStore("sounds").delete(IDBKeyRange.bound(id + "/", id + "/\uffff"));
  await done(t);
}
export async function allPeople(): Promise<Person[]> {
  const d = await open();
  return ask(d.transaction("people").objectStore("people").getAll());
}
export async function savePerson(p: Person) {
  const d = await open(), t = d.transaction("people", "readwrite");
  t.objectStore("people").put(p);
  await done(t);
}
