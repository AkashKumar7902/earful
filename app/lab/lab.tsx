"use client";
// A bare page that proves the data layer: the three samples, a picked file or a held recording, each note's stages
// as they arrive, one Renderer per open note with the custom library, answers that survive a reload, the reply.
// No design here: the finished interface replaces this page.
import { useEffect, useRef, useState } from "react";
import { useRenderNode } from "@openuidev/react-lang";
import { makeLibrary } from "@/lib/contract/library.ts";
import { allowed, clock } from "@/lib/contract/check.ts";
import type { Note, Piece } from "@/lib/contract/types.ts";
import * as book from "@/lib/client/notebook.ts";
import { OpenNote, useAnswer, useNotebook, usePiece, useReply } from "@/lib/client/react.tsx";

type P = { props: Record<string, unknown> };

// ---- sound: pieces through Web Audio, her whole line in an <audio> tag ----
let ctx: AudioContext | null = null;
async function play(url: string) {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) nav.audioSession.type = "playback";
  ctx ??= new AudioContext();
  await ctx.resume();
  const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
}

function Shell({ piece, children }: { piece: Piece | null; children?: React.ReactNode }) {
  if (!piece) return null;
  return (
    <fieldset>
      <legend>{piece.type} {piece.id}{piece.when ? ` (grew from ${piece.when.var} = ${piece.when.is})` : ""}</legend>
      <p>“{piece.text}” <button onClick={() => play(piece.clip.url)}>play</button> <BackButton piece={piece} /></p>
      {children}
    </fieldset>
  );
}
function BackButton({ piece }: { piece: Piece }) {
  const { note } = useReply();
  return <button onClick={() => book.putBack(note.id, piece.id)}>put back</button>;
}

const library = makeLibrary({
  Note: ({ props }: P) => { const render = useRenderNode(); return <div>{render(props.pieces)}</div>; },
  Fork: ({ props }: P) => {
    const piece = usePiece(props.words), answer = useAnswer<string>(piece, props.value);
    if (piece?.type !== "Fork") return null;
    return <Shell piece={piece}>{(["a", "b"] as const).map((k) => (
      <label key={k}><input type="radio" checked={answer.value === k} onChange={() => answer.set(k)} /> {piece.ends[k].says}{piece.ends[k].colour ? ` [${piece.ends[k].colour}]` : ""} </label>
    ))}</Shell>;
  },
  Slide: ({ props }: P) => {
    const piece = usePiece(props.words), answer = useAnswer<string>(piece, props.value);
    if (piece?.type !== "Slide") return null;
    return <Shell piece={piece}>
      <p>{piece.unit}{piece.place ? `, place: ${piece.place.text}` : ""}</p>
      <ul>{piece.walls.map((w, i) => <li key={i}>wall ({w.by}) closes {w.side} {w.at}: “{w.text}” {w.clip ? <button onClick={() => play(w.clip!.url)}>play</button> : null}</li>)}</ul>
      <select value={answer.value ?? ""} onChange={(e) => answer.set(e.target.value)}>
        <option value="">…</option>
        {piece.rail.map((v) => <option key={v} value={v} disabled={!allowed(piece.walls, v, piece.rail)}>{v}</option>)}
      </select>
      <p>{answer.value ? piece.sentences?.[answer.value] : ""}</p>
    </Shell>;
  },
  Beads: ({ props }: P) => {
    const piece = usePiece(props.words), answer = useAnswer<Record<string, boolean>>(piece, props.value);
    if (piece?.type !== "Beads") return null;
    const v = answer.value ?? {};
    return <Shell piece={piece}>{piece.names.map((n) => (
      <p key={n.text}>{n.text}:{" "}
        {([["not yet", undefined], ["coming", true], ["not coming", false]] as const).map(([label, x]) => (
          <label key={label}><input type="radio" checked={v[n.text] === x} onChange={() => { const next = { ...v }; if (x === undefined) delete next[n.text]; else next[n.text] = x; answer.set(next); }} /> {label} </label>
        ))}
      </p>
    ))}</Shell>;
  },
  Keep: ({ props }: P) => {
    const piece = usePiece(props.words), { note } = useReply();
    if (!piece) return null;
    const kept = note.kept.includes(piece.id);
    return <Shell piece={piece}><label><input type="checkbox" checked={kept} onChange={() => book.keep(note.id, piece.id, !kept)} /> kept</label></Shell>;
  },
  Gold: ({ props }: P) => <Shell piece={usePiece(props.words)} />,
});

function Reply() {
  const r = useReply();
  return (
    <section>
      <h3>{r.number} still waiting ({r.seconds.toFixed(2)} s)</h3>
      <pre>{r.reply || "(no answers yet)"}</pre>
      <button disabled={!r.reply} onClick={async () => { await navigator.clipboard.writeText(r.reply); await book.sent(r.note.id); }}>copy and mark sent</button>
      {r.note.back.length ? <p>put back: {r.note.back.map((id) => <button key={id} onClick={() => book.putBack(r.note.id, id, false)}>{id}</button>)}</p> : null}
    </section>
  );
}

// When each stage of a brought note arrived, in seconds after it was brought.
function useArrivals(notes: Note[]) {
  const seen = useRef(new Map<string, { t0: number; stages: string[] }>());
  const [, tick] = useState(0);
  useEffect(() => {
    let changed = false;
    for (const n of notes) {
      if (n.source === "sample") continue;
      const s = seen.current.get(n.id) ?? { t0: performance.now(), stages: [] };
      const key = n.stage + (n.hours ? "+hours" : "");
      if (!s.stages.some((x) => x.startsWith(key + " "))) { s.stages.push(`${key} ${((performance.now() - s.t0) / 1000).toFixed(1)}s`); changed = true; }
      seen.current.set(n.id, s);
    }
    if (changed) tick((x) => x + 1);
  }, [notes]);
  return seen.current;
}

export function Lab() {
  const { loaded, notes } = useNotebook();
  const [open, setOpen] = useState<string | null>(null);
  const arrivals = useArrivals(notes);
  const note = notes.find((n) => n.id === open) ?? null;
  const rec = useRef<{ r: MediaRecorder; parts: Blob[] } | null>(null);

  useEffect(() => {
    const shared = new URLSearchParams(location.search).get("shared");
    if (!shared) return;
    history.replaceState(null, "", location.pathname);
    void book.fromShare(shared).then((id) => id && setOpen(id));
  }, []);

  const held = useRef(false);
  const startHold = async () => {
    held.current = true;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // let go while the microphone was still being asked for (the iPhone's prompt): never start recording
    if (!held.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    const r = new MediaRecorder(stream), parts: Blob[] = [];
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); void book.bring(new Blob(parts, { type: r.mimeType }), "hold").then(setOpen); };
    r.start(); rec.current = { r, parts };
  };
  const endHold = () => { held.current = false; rec.current?.r.stop(); rec.current = null; };

  return (
    <main>
      <h1>Earful lab</h1>
      <p>
        <input type="file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void book.bring(f, "file").then(setOpen); e.target.value = ""; }} />{" "}
        <button onPointerDown={startHold} onPointerUp={endHold} onPointerLeave={endHold}>hold to record</button>
      </p>
      {!loaded ? <p>loading</p> : (
        <table>
          <thead><tr><th>note</th><th>who</th><th>source</th><th>stage</th><th>length</th><th>waiting</th><th>arrived</th><th /></tr></thead>
          <tbody>{notes.map((n) => (
            <tr key={n.id}>
              <td><button onClick={() => setOpen(n.id)}>{n.id === open ? "▸ " : ""}{n.id}</button></td>
              <td>{n.person.name ?? "(no name)"}</td><td>{n.source}</td><td>{n.stage}{n.why ? ` (${n.why})` : ""}</td>
              <td>{n.duration ? clock(n.duration) : ""}</td><td>{n.stage === "ready" ? clock(n.seconds) : ""}</td>
              <td>{arrivals.get(n.id)?.stages.join(", ")}</td>
              <td>{n.source !== "sample" ? <button onClick={() => { void book.forget(n.id); if (open === n.id) setOpen(null); }}>forget</button> : null}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {note ? (
        <section>
          <h2>{note.person.name ?? note.id}</h2>
          {note.audio.url ? <audio controls src={note.audio.url} /> : null}
          <p>{note.words.length} words, {note.loud.length} frames, voice {note.voice.low}-{note.voice.high} Hz{note.tone ? <> · <button onClick={() => play(note.tone!.url)}>room tone</button></> : null} · hearing ${note.cost.hearing.toFixed(4)}{note.hours ? ` · ${note.hours.name} on ${note.hours.day}: ${note.hours.opens}-${note.hours.closes}, $${note.cost.hours}` : ""}</p>
          {note.stage === "ready" ? (
            <OpenNote note={note} library={library}><Reply /></OpenNote>
          ) : null}
          {note.holds ? <p>nothing to answer: the note holds</p> : null}
          <details><summary>program</summary><pre>{note.program}</pre></details>
        </section>
      ) : null}
    </main>
  );
}
