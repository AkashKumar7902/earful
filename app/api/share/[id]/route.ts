// GET /api/share/:id: hands a parked sound over once, then removes it. Anything parked over an hour ago is gone.
import { after } from "next/server";
import { link, remove } from "@/lib/server/monid.ts";

export const runtime = "nodejs";
export const maxDuration = 60;
const HOUR = 3600_000;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-z]{6,12}-[A-Za-z0-9_-]{16}$/.test(id)) return new Response(null, { status: 404 });
  const file = `shared/${id}`, age = Date.now() - parseInt(id.split("-")[0], 36);
  if (!(age >= 0 && age < HOUR)) { after(() => remove(file)); return new Response(null, { status: 410 }); }
  let bytes: ArrayBuffer;
  try {
    const r = await fetch(await link(file, req.signal), { signal: req.signal });
    if (!r.ok) return new Response(null, { status: 404 });
    bytes = await r.arrayBuffer();
  } catch {
    return new Response(null, { status: 404 });
  }
  after(() => remove(file));
  return new Response(bytes, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
}
