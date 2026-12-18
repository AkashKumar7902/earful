// Monid, the one key for hearing, the file store and the place lookup. Server only.
import fs from "node:fs";
import path from "node:path";

export const BASE = "https://api.monid.ai/v1";
export const key = () => {
  const k = process.env.MONID_API_KEY;
  if (!k) throw new MonidError("no MONID_API_KEY", 0);
  return k;
};
export class MonidError extends Error {
  http: number; code?: string;
  constructor(message: string, http: number, code?: string) { super(message); this.http = http; this.code = code; }
}
// The day's budget (or the wallet) said no: a run Monid blocked comes back 200 with status BLOCKED, an empty wallet as 402.
export const refused = (e: unknown) => e instanceof MonidError && (e.code === "BLOCKED" || e.http === 402);
export type Run<T = unknown> = {
  runId: string; status: string; output: T; ms: number;
  providerResponse?: { httpStatus?: number };
  billing?: { reportedCost?: { value: number; unit: string } };
};
// dollars, from the bill
export const dollars = (r: Run) => (r.billing?.reportedCost?.value ?? 0) / (r.billing?.reportedCost?.unit === "MICRO_DOLLAR" ? 1e6 : 1);

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((ok, no) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); no(signal.reason); }, { once: true });
});

// One endpoint run. maxCost is required: 0 allows only free runs. A 202 is followed until the run ends.
export async function run<T = unknown>(provider: string, endpoint: string, input: { body?: object; queryParams?: object },
  { maxCost, signal, timeout = 60_000 }: { maxCost: number; signal?: AbortSignal; timeout?: number }): Promise<Run<T>> {
  const t0 = Date.now(), headers = { authorization: "Bearer " + key(), "content-type": "application/json" };
  const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout);
  let r = await fetch(BASE + "/run", { method: "POST", headers, signal: sig, body: JSON.stringify({ provider, endpoint, input, maxCost }) });
  let j = await r.json() as Run<T> & { message?: string; errorCode?: string; id?: string };
  while (r.status === 202 || ["READY", "RUNNING", "STOPPING"].includes(j.status)) {
    await sleep(700, sig);
    r = await fetch(`${BASE}/runs/${j.runId ?? j.id}`, { headers, signal: sig });
    j = await r.json();
  }
  j.ms = Date.now() - t0;
  if (maxCost > 0) keep(provider, endpoint, j);
  if (!r.ok && !j.runId) throw new MonidError(j.message ?? `monid ${r.status}`, r.status, j.errorCode);
  if (j.status !== "COMPLETED") throw new MonidError(`${provider}${endpoint}: ${j.status}`, r.status, j.status);
  const http = j.providerResponse?.httpStatus ?? 200;
  if (http >= 400) throw new MonidError(`${provider}${endpoint}: provider ${http}`, http);
  return j;
}

// Every paid answer (and in development the model's) is written to EARFUL_KEEP when it is set. Unset, the server keeps nothing.
export function keep(provider: string, endpoint: string, j: unknown) {
  const dir = process.env.EARFUL_KEEP;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${provider}${endpoint.replace(/\//g, "_")}.json`;
  fs.writeFileSync(path.join(dir, name), JSON.stringify(j, null, 1));
}

// ---- the file store (sfs): free ----
const sfs = <T>(endpoint: string, body: object, signal?: AbortSignal) => run<T>("sfs", endpoint, { body }, { maxCost: 0, signal, timeout: 30_000 });

// A signed upload address for at most `cap` bytes. Ask early: it takes a few seconds and needs no bytes.
export const slot = (file: string, cap: number, signal?: AbortSignal) =>
  sfs<{ uploadUrl: string }>("/put", { path: file, sizeBytes: cap, ttl: "1h" }, signal).then((r) => r.output.uploadUrl);
export async function upload(url: string, bytes: Uint8Array, type: string, signal?: AbortSignal) {
  const r = await fetch(url, { method: "PUT", headers: { "content-type": type }, body: bytes as BodyInit, signal });
  await r.arrayBuffer();
  if (!r.ok) throw new MonidError(`upload ${r.status}`, r.status);
}
// A link any service can fetch. It only works once the bytes are there. Monid's CDN keeps serving a link it has
// already served until the link expires (an hour), even after the file is removed.
// A link that ends in the file's extension, for services that judge the type by it, needs a name with one.
export const link = (file: string, signal?: AbortSignal) =>
  sfs<{ url: string }>("/cat", { path: file, ttl: "1h", extension: /\.[a-z0-9]+$/i.test(file) }, signal).then((r) => r.output.url);
export const remove = (file: string) => sfs("/rm", { path: file, force: true }).then(() => true, () => false);

// Anything we parked more than an hour ago goes. Files there are never deleted by Monid itself.
export async function sweep(older = 3600_000) {
  const r = await sfs<{ entries: { path: string; type: string; lastModified?: string }[] }>("/ls", { path: "", recursive: true });
  const old = (r.output?.entries ?? []).filter((e) => e.type === "file" && /^\/?(notes|shared)\//.test(e.path) && Date.now() - Date.parse(e.lastModified ?? "") > older);
  await Promise.all(old.map((e) => remove(e.path.replace(/^\//, ""))));
  return old.length;
}
