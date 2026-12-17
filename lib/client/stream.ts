// The stream from POST /api/note, read line by line, and each line turned into a Note update.
// Chunks do not end on line ends, so an unfinished line waits for the next chunk.
// A reader, not `for await` over the stream: Safari on the iPhone cannot iterate a ReadableStream.
import { addHours } from "../contract/check.ts";
import type { Clip, Note, NoteEvent, Piece, Stage, WireClip } from "../contract/types.ts";
import { wallSound } from "./store.ts";

export async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<NoteEvent> {
  const reader = body.getReader(), dec = new TextDecoder();
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      rest += done ? dec.decode() : dec.decode(value, { stream: true });
      let i: number;
      while ((i = rest.indexOf("\n")) >= 0) {
        const line = rest.slice(0, i).trim(); rest = rest.slice(i + 1);
        if (line) yield JSON.parse(line) as NoteEvent;
      }
      if (done) break;
    }
    if (rest.trim()) yield JSON.parse(rest) as NoteEvent;
  } finally {
    reader.cancel().catch(() => {}); // a caller that stops early lets go of the connection
  }
}

// Sends one sound and yields what comes back. The visitor's time zone goes along, so "Saturday" is theirs.
export async function* sendNote(sound: Blob, signal?: AbortSignal): AsyncGenerator<NoteEvent> {
  const r = await fetch("/api/note", {
    method: "POST", body: sound, signal,
    headers: { "content-type": sound.type || "application/octet-stream", "x-earful-zone": Intl.DateTimeFormat().resolvedOptions().timeZone },
  });
  if (!r.ok || !r.body) { yield { e: "plain", why: r.status === 413 ? "long" : "unheard" }; return; }
  yield* readLines(r.body);
}

const ORDER: Stage[] = ["arriving", "sounding", "hearing", "writing", "ready"];
const after = (now: Stage, next: Stage): Stage => (now === "plain" || ORDER.indexOf(next) <= ORDER.indexOf(now) ? now : next);

export const wavBlob = (b64: string, type = "audio/wav") => {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return new Blob([out], { type });
};

// One line applied to a note. Pure apart from making blob urls: returns the new note and the sounds to store.
export function apply(note: Note, e: NoteEvent): { note: Note; sounds: Record<string, Blob> } {
  const sounds: Record<string, Blob> = {};
  const clip = (c: WireClip, name: string): Clip => { const b = wavBlob(c.wav); sounds[name] = b; return { url: URL.createObjectURL(b), a: c.a, b: c.b }; };
  switch (e.e) {
    case "sound": {
      const b = wavBlob(e.audio, e.type); sounds.note = b;
      return { note: { ...note, stage: after(note.stage, "sounding"), audio: { url: URL.createObjectURL(b), type: e.type, bytes: e.bytes }, duration: e.duration }, sounds };
    }
    case "line":
      return { note: { ...note, stage: after(note.stage, "hearing"), fps: e.fps, loud: e.loud, pitch: e.pitch, voice: e.voice, tone: e.tone ? clip(e.tone, "tone") : null }, sounds };
    case "heard":
      return { note: { ...note, stage: after(note.stage, "writing"), words: e.words, cost: { ...note.cost, hearing: e.cost.hearing } }, sounds };
    case "screen": {
      const pieces = e.pieces.map((w) => {
        const p = { ...w, clip: clip(w.clip, w.id) } as Record<string, unknown>;
        if (w.walls) p.walls = w.walls.map((wall, i) => (wall.clip ? { ...wall, clip: clip(wall.clip, wallSound(w as unknown as Piece, i)) } : wall));
        return p as unknown as Piece;
      });
      return { note: { ...note, stage: after(note.stage, "ready"), program: e.program, pieces, holds: e.holds, seconds: e.seconds }, sounds };
    }
    case "hours":
      return {
        note: { ...note, hours: e.hours, cost: { ...note.cost, hours: e.cost.hours }, pieces: note.pieces.map((p) => (p.id === e.hours.piece && p.type === "Slide" ? addHours(p, e.hours) : p)) },
        sounds,
      };
    case "plain":
      return { note: note.stage === "ready" ? note : { ...note, stage: "plain", why: e.why }, sounds };
    case "end":
      return { note, sounds };
  }
}
