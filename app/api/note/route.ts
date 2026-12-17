// POST /api/note: the raw sound in, one JSON object per line out (CONTRACT section 7).
import { after } from "next/server";
import { readCapped } from "@/lib/server/body.ts";
import { BIGGEST, makeNote } from "@/lib/server/note.ts";
import { sweepNow } from "@/lib/server/sweep.ts";
import { visitorOf } from "@/lib/server/visitors.ts";
import type { NoteEvent } from "@/lib/contract/types.ts";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function POST(req: Request) {
  const size = Number(req.headers.get("content-length") ?? NaN);
  if (size > BIGGEST) return new Response(null, { status: 413 });
  const gone = new AbortController(), signal = AbortSignal.any([req.signal, gone.signal]);
  const enc = new TextEncoder();
  let open = true, done: Promise<void> = Promise.resolve();
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      const send = (e: NoteEvent) => {
        if (!open) return;
        c.enqueue(enc.encode(JSON.stringify(e) + "\n")); // each line is built whole before it is written
        if (e.e === "end") { open = false; c.close(); }
      };
      done = makeNote({ read: () => readCapped(req, signal), headers: req.headers, visitor: visitorOf(req.headers), signal, send });
    },
    cancel() { open = false; gone.abort(); },
  });
  after(() => done.then(sweepNow));
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform" } });
}
