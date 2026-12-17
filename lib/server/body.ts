import { BIGGEST } from "./note.ts";

// The body without trusting its declared length.
export async function readCapped(req: Request, signal: AbortSignal, cap = BIGGEST) {
  const parts: Uint8Array[] = []; let n = 0;
  for await (const chunk of req.body ?? []) {
    if (signal.aborted) throw signal.reason;
    n += chunk.byteLength;
    if (n > cap) throw new Error("too big");
    parts.push(chunk);
  }
  const out = new Uint8Array(n); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}
