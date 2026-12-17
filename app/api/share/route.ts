// POST /api/share: for the iPhone Shortcut. The sound (a form field `file`, or the raw body) is parked in Monid's
// file store and the answer is the address to open: { "url": "https://<host>/?shared=<id>" }.
import { after } from "next/server";
import { readCapped } from "@/lib/server/body.ts";
import { upload, slot } from "@/lib/server/monid.ts";
import { BIGGEST, stamp } from "@/lib/server/note.ts";
import { sweepNow } from "@/lib/server/sweep.ts";
import { allow, visitorOf } from "@/lib/server/visitors.ts";

export const runtime = "nodejs";
export const maxDuration = 60;
const FORM_SLACK = 64_000; // the form's own bytes around the file

export async function POST(req: Request) {
  const size = Number(req.headers.get("content-length") ?? NaN);
  if (size > BIGGEST + FORM_SLACK) return Response.json({ error: "too big" }, { status: 413 });
  if (!allow(visitorOf(req.headers), "share")) return Response.json({ error: "too many" }, { status: 429 });
  const id = stamp(), file = `shared/${id}`;
  const slotP = slot(file, BIGGEST, req.signal);
  slotP.catch(() => {});
  let bytes: Uint8Array;
  try {
    if (/multipart\/form-data/i.test(req.headers.get("content-type") ?? "")) {
      const f = (await req.formData()).get("file");
      if (!(f instanceof Blob) || f.size > BIGGEST) return Response.json({ error: "no file" }, { status: 400 });
      bytes = new Uint8Array(await f.arrayBuffer());
    } else bytes = await readCapped(req, req.signal);
  } catch {
    return Response.json({ error: "too big" }, { status: 413 });
  }
  if (!bytes.byteLength) return Response.json({ error: "no file" }, { status: 400 });
  try {
    await upload(await slotP, bytes, "application/octet-stream", req.signal);
  } catch (e) {
    console.error("[share]", (e as Error).message);
    return Response.json({ error: "not parked" }, { status: 502 });
  }
  after(sweepNow);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host"), proto = req.headers.get("x-forwarded-proto") ?? "https";
  return Response.json({ url: `${proto}://${host}/?shared=${id}` }, { headers: { "cache-control": "no-store" } });
}
