"use client";
// OpenUI does the work of a note's screen. Each ready note's program is parsed and rendered by OpenUI's Renderer with
// Earful's library. The library's components draw nothing: each one puts a holder for its piece in the engine's bridge, and
// the engine draws the piece and takes the touch (lib/ui). So:
//   - a piece stands only while the Renderer renders it. A branch (`key = $home == "b" ? Fork(...) : null`) appears and goes
//     by OpenUI's own evaluation of the program;
//   - an answer is OpenUI state: the component reads its $variable with useStateField, and the engine writes an answer back
//     through holder.set, which sets that field and lets the Renderer evaluate again before it returns;
//   - the sentence for an answer comes from the props the Renderer evaluated with it: @Say($bench), @Names($who);
//   - onStateUpdate keeps the answers in the notebook (IndexedDB), and they come back as initialState after a reload.
import "./quiet.ts";
import { createContext, useContext, useLayoutEffect, useMemo, useRef } from "react";
import { flushSync } from "react-dom";
import { Renderer, useRenderNode, useStateField } from "@openuidev/react-lang";
import { makeLibrary } from "../contract/library.ts";
import { isAnswered, isAsk, sentenceFrom } from "../contract/check.ts";
import type { Note, Piece } from "../contract/types.ts";
import * as book from "./notebook.ts";

// What the engine reads of one rendered piece. value is undefined until the Renderer has put its state in.
export type Holder = { var: string | null; value: unknown; sentence: string | null; set: (v: unknown) => void };
export type Bridge = { put(note: string, piece: string, h: Holder): void; drop(note: string, piece: string, h: Holder): void; touch(note: string): void };

type Ctx = { bridge: Bridge; note: string; byWords: Map<string, Piece> };
const NoteCtx = createContext<Ctx | null>(null);
// a piece is found by its words, exactly as the program wrote them
const keyOf = (words: unknown) => (Array.isArray(words) ? (words.length === 1 ? [words[0], words[0]] : words).join(",") : "");
type Props = { props: Record<string, unknown> };

function NoteView({ props }: Props) {
  const render = useRenderNode();
  return <>{render(props.pieces)}</>;
}

function PieceView({ props }: Props) {
  const c = useContext(NoteCtx)!;
  // the checked piece for these words (its cut, its clip, her words in print); null when the check dropped it
  const piece = c.byWords.get(keyOf(props.words)) ?? null;
  const field = useStateField(piece?.var ?? "", props.value);
  const h = useRef<Holder>({ var: null, value: undefined, sentence: null, set: () => {} }).current;
  useLayoutEffect(() => {
    const value = piece?.var ? field.value : null;
    h.var = piece?.var ?? null;
    h.value = value;
    h.sentence = piece && isAsk(piece) && value != null && isAnswered(piece, { [piece.var!]: value }) ? sentenceFrom(piece, props, value) : null;
    // flushSync: the Renderer evaluates the program again now, so the engine reads the new sentence and any grown piece next
    h.set = (v) => flushSync(() => field.setValue(v as never));
    c.bridge.touch(c.note);
  });
  useLayoutEffect(() => {
    if (!piece) return;
    c.bridge.put(c.note, piece.id, h);
    return () => c.bridge.drop(c.note, piece.id, h);
  }, [c, piece?.id, h]);
  return null;
}

const library = makeLibrary({ Note: NoteView, Fork: PieceView, Slide: PieceView, Beads: PieceView, Keep: PieceView, Gold: PieceView });
type RendererLibrary = Parameters<typeof Renderer>[0]["library"];

// One Renderer per ready note, so every note on the shelf has its pieces and answers from OpenUI, not only the open one.
export function Screen({ note, bridge }: { note: Note; bridge: Bridge }) {
  const initial = useMemo(() => note.answers, [note.id]); // read once: from then on the Renderer's state is the truth
  const byWords = useMemo(() => new Map(note.pieces.map((p) => [keyOf(p.words), p])), [note.pieces]);
  const ctx = useMemo(() => ({ bridge, note: note.id, byWords }), [bridge, note.id, byWords]);
  return (
    <NoteCtx.Provider value={ctx}>
      <Renderer library={library as RendererLibrary} response={note.program} initialState={initial} onStateUpdate={(s: Record<string, unknown>) => void book.answer(note.id, s)} />
    </NoteCtx.Provider>
  );
}
