"use client";
// The React side: one OpenUI Renderer per open note, with the custom library, and the hooks a piece's view uses.
//
//   const library = makeLibrary({ Note, Fork, Slide, Beads, Keep, Gold });   // once, at module level
//   <OpenNote note={note} library={library}>{...rows, the number, Send}</OpenNote>
//
//   function Fork({ props }) {
//     const piece = usePiece(props.words);          // the checked piece, with text, clip, sentences, walls
//     const answer = useAnswer(piece, props.value);  // answer.value, answer.set("a")
//     if (!piece) return null;                       // the check dropped it, or you put it back
//   }
//   const { reply, seconds, number } = useReply();   // anywhere inside OpenNote
import "./quiet.ts";
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { Renderer, useStateField } from "@openuidev/react-lang";
import type { makeLibrary } from "../contract/library.ts";
import { clock, isAsk, isOpen, lineFor, reply as replyOf, seconds as secondsOf } from "../contract/check.ts";
import type { Answers, Note, Piece } from "../contract/types.ts";
import * as book from "./notebook.ts";

const EMPTY: book.State = { loaded: false, notes: [], people: [] };
const server = () => EMPTY;
// Every note and person on this device. Starts loading on first use.
export function useNotebook() {
  const s = useSyncExternalStore(book.subscribe, book.snapshot, server);
  if (typeof window !== "undefined" && !s.loaded) void book.load();
  return s;
}
export const useNote = (id: string | null) => useNotebook().notes.find((n) => n.id === id) ?? null;

type Open = { note: Note; byWords: Map<string, Piece>; answers: Answers; shown: Piece[] };
const NoteContext = createContext<Open | null>(null);
const keyOf = (words: unknown) => (Array.isArray(words) ? (words.length === 1 ? [words[0], words[0]] : words).join(",") : "");

// Mount only for a note whose screen is ready. The Renderer is keyed by the note, given the answers read at load
// once, and every change of an answer goes to the notebook (and so to IndexedDB).
type RendererLibrary = Parameters<typeof Renderer>[0]["library"];
export function OpenNote({ note, library, children }: { note: Note; library: ReturnType<typeof makeLibrary>; children?: ReactNode }) {
  const initial = useMemo(() => note.answers, [note.id]); // read once, when the note opens
  const value = useMemo<Open>(() => {
    // a piece you put back rejoins her line, and so does anything that grew from it
    const back = new Set(note.back);
    const shown = note.pieces.filter((p) => !back.has(p.id) && !(p.when && note.pieces.some((q) => q.var === p.when!.var && back.has(q.id))));
    return { note, answers: note.answers, shown, byWords: new Map(shown.map((p) => [keyOf(p.words), p])) };
  }, [note]);
  if (note.stage !== "ready") return null;
  return (
    <NoteContext.Provider value={value}>
      <Renderer key={note.id} library={library as RendererLibrary} response={note.program} initialState={initial} onStateUpdate={(s: Answers) => void book.answer(note.id, s)} />
      {children}
    </NoteContext.Provider>
  );
}

const useOpen = () => {
  const c = useContext(NoteContext);
  if (!c) throw Error("inside <OpenNote> only");
  return c;
};
// The checked piece whose words are these, or null when the check dropped it or it was put back.
export function usePiece(words: unknown): Piece | null {
  return useOpen().byWords.get(keyOf(words)) ?? null;
}
// A piece's answer, bound to its $variable through the Renderer.
export function useAnswer<T = unknown>(piece: Piece | null, binding: unknown) {
  const f = useStateField(piece?.var ?? "", binding as never);
  return { value: (f.value ?? null) as T | null, set: (v: T) => f.setValue(v as never) };
}
// The reply so far, the number, and the open pieces in her order. Computed by code from the cuts and the answers.
export function useReply() {
  const { note, shown, answers } = useOpen();
  return useMemo(() => {
    const open = shown.filter((p) => isOpen(p, answers));
    const s = secondsOf(shown, answers);
    return {
      note, answers, open,
      asks: open.filter(isAsk),
      lines: open.filter(isAsk).map((p) => ({ piece: p, line: lineFor(p, answers) })),
      reply: replyOf(shown, answers),
      seconds: s,
      number: clock(s),
    };
  }, [note, shown, answers]);
}
