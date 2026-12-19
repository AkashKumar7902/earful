"use client";
// The page. The stage is drawn by lib/ui (canvases and her words, every frame); the notes live in the notebook; each ready
// note's screen is OpenUI's (lib/client/screen.tsx). This file only connects the three.
import "@/lib/client/quiet.ts";
import { useEffect, useRef, useState } from "react";
import * as book from "@/lib/client/notebook.ts";
import { useNotebook } from "@/lib/client/react.tsx";
import { Screen, type Bridge } from "@/lib/client/screen.tsx";
import type { Note, Source } from "@/lib/contract/types.ts";
import "./earful.css";

type Engine = {
  bridge: Bridge;
  sync(notes: Note[]): void;
  restore(w: Where): void;
  openNote(id: string, start?: boolean): void;
  on(type: string, fn: (...a: any[]) => void): () => void;
  notes: { note: Note; started: boolean; landed: boolean; gold: Record<string, unknown> }[];
  view: "note" | "shelf";
  note: Note | null;
  open: { id: string } | null;
  voice: { at: number };
};
type Where = { view?: "note" | "shelf"; id?: string; open?: string | null; second?: number; started?: string[]; landed?: string[]; foil?: string[] };

// ---- where you were: the view, the note, the open piece, which notes were heard and pulled, and whose laughs have turned
// to foil. Answers are the notebook's.
const WHERE = "earful.where";
const readWhere = (): Where => { try { return JSON.parse(localStorage.getItem(WHERE) ?? "{}"); } catch { return {}; } };
// /?fresh: where you were in the samples goes with their answers (notebook.ts), so the page opens on Mum, unheard.
// The link loses its ?fresh, so a reload keeps what you do next.
function freshWhere(): Where {
  const w = readWhere(), own = (ids?: string[]) => ids?.filter((id) => book.snapshot().notes.find((n) => n.id === id)?.source !== "sample");
  const out: Where = { started: own(w.started), landed: own(w.landed), foil: own(w.foil) };
  localStorage.setItem(WHERE, JSON.stringify(out));
  const u = new URL(location.href); u.searchParams.delete("fresh");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  return out;
}
function keepWhere(e: Engine) {
  let due = false;
  const write = () => {
    due = false;
    const w: Where = { view: e.view, id: e.note?.id, open: e.open?.id ?? null, second: e.voice.at, started: e.notes.filter((l) => l.started).map((l) => l.note.id), landed: e.notes.filter((l) => l.landed).map((l) => l.note.id), foil: e.notes.filter((l) => Object.keys(l.gold).length).map((l) => l.note.id) };
    localStorage.setItem(WHERE, JSON.stringify(w));
  };
  e.on("*", (type: string) => { if (type !== "tick" && type !== "shows" && type !== "thud" && !due) { due = true; queueMicrotask(write); } });
  addEventListener("pagehide", write);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && write());
}

// ---- once: the notebook loaded, the drawing started, the two joined
let begun: Promise<Engine> | null = null;
function begin(stage: HTMLElement) {
  return (begun ??= (async () => {
    const [{ start }] = await Promise.all([import("@/lib/ui/draw/draw.js"), book.load()]);
    const bring = (blob: Blob, source: Exclude<Source, "sample">) => book.bring(blob, source);
    const engine = (await start(stage, { bring })) as Engine;
    // the notebook's notes, as they change: the engine is told at once, not on React's next render
    const sync = () => engine.sync(book.snapshot().notes);
    book.subscribe(sync);
    sync();
    engine.restore(book.fresh ? freshWhere() : readWhere());
    // what you do to a note, kept. Answers are kept by OpenUI's onStateUpdate (screen.tsx)
    engine.on("back", ({ id, piece }) => void book.putBack(id, piece.id));
    engine.on("unback", ({ id, piece }) => void book.putBack(id, piece.id, false));
    engine.on("keep", ({ note, id }) => void book.keep(note, id));
    engine.on("unkeep", ({ note, id }) => void book.keep(note, id, false));
    engine.on("sent", ({ id }) => void book.sent(id));
    engine.on("gone", ({ id }) => void book.forget(id));
    engine.on("named", ({ id, name }) => {
      const n = book.snapshot().notes.find((x) => x.id === id);
      if (!n) return;
      const person = { id: n.person.id, name, field: null, place: book.snapshot().people.length };
      void book.nameSomeone(person).then(() => book.moveTo(id, person));
    });
    keepWhere(engine);
    // for a screen reader: her question when it opens, your sentence when it is chosen, the word Send becomes. Only words
    // that are on the screen
    const said = document.getElementById("said"), say = (t?: string | null) => { if (said && t) said.textContent = t; };
    engine.on("show", ({ piece }) => say(piece.text));
    engine.on("answer", ({ sentence }) => say(sentence));
    engine.on("sent", ({ how }) => say(how === "copied" ? "Copied" : "Sent"));
    // a note shared from the phone (the iPhone Shortcut opens /?shared=<id>)
    const shared = new URLSearchParams(location.search).get("shared");
    if (shared) {
      history.replaceState(null, "", location.pathname);
      void book.fromShare(shared).then((id) => id && engine.openNote(id, false));
    }
    if (process.env.NODE_ENV !== "production") Object.assign(globalThis, { earful: engine });
    return engine;
  })());
}

export function Earful() {
  const stage = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const { notes } = useNotebook();
  useEffect(() => {
    void begin(stage.current!).then(setEngine);
  }, []);
  return (
    <>
      <div id="stage" ref={stage} tabIndex={0} role="application" aria-label="Earful">
        <canvas id="under" />
        <div id="low" className="type" />
        <canvas id="over" />
        <div id="page" className="type" />
        <div id="high" className="type" />
        <div id="top" className="type" />
      </div>
      <div id="said" aria-live="polite" />
      {engine ? <div hidden>{notes.filter((n) => n.stage === "ready").map((n) => <Screen key={n.id} note={n} bridge={engine.bridge} />)}</div> : null}
    </>
  );
}
