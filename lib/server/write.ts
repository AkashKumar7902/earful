// Writing the screen: the free Gemini model through Thesys, our own system prompt, then the check.
// Tried twice at most: a second attempt starts beside the first after 8 s, or at once (with the reason) when the
// first fails its check. The first that passes wins. When the day's free calls are spent the note stays plain.
import { MODEL, numbered, systemPrompt } from "../contract/library.ts";
import { check, type Checked } from "../contract/check.ts";
import type { Word } from "../contract/types.ts";
import { keep } from "./monid.ts";

const URL = "https://api.thesys.dev/v1/chat/completions";
const BESIDE_AFTER = 8_000, GIVE_UP = 40_000;
let prompt: string | null = null;

type Attempt = { out: string; ms: number } | { spent: true } | { error: string };
export type Written = { ok: true; program: string; checked: Checked; tries: number; ms: number[] } | { ok: false; why: "spent" | "unwritten"; tries: number; reasons: string[] };

export async function ask(words: Word[], refused: { out: string; why: string[] } | null, signal: AbortSignal): Promise<Attempt> {
  const key = process.env.THESYS_API_KEY;
  if (!key) return { error: "no THESYS_API_KEY" };
  prompt ??= systemPrompt();
  const messages = [{ role: "system", content: prompt }, { role: "user", content: numbered(words) }];
  if (refused) messages.push({ role: "assistant", content: refused.out }, { role: "user", content: "That screen was refused: " + refused.why.join("; ") + ". Write the whole program again." });
  const t0 = Date.now();
  try {
    const r = await fetch(URL, { method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(GIVE_UP)]), headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, messages }) });
    const j = await r.json().catch(() => ({})) as { choices?: { message?: { content?: string } }[]; error?: unknown };
    if (r.status === 429 || r.status === 402) return { spent: true };
    const out = j.choices?.[0]?.message?.content;
    if (!r.ok || !out) return { error: `model ${r.status} ${JSON.stringify(j.error ?? j).slice(0, 200)}` };
    keep("thesys", "/chat", { model: MODEL, ms: Date.now() - t0, usage: (j as { usage?: unknown }).usage, out });
    return { out, ms: Date.now() - t0 };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export function write(words: Word[], opts: { loud: number[]; duration: number; date: Date; signal: AbortSignal }): Promise<Written> {
  const stop = new AbortController(), signal = AbortSignal.any([opts.signal, stop.signal]);
  const reasons: string[] = [], ms: number[] = [];
  let tries = 0, pending = 0, spent = false, done = false, timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<Written>((resolve) => {
    const finish = (w: Written) => { if (done) return; done = true; clearTimeout(timer); stop.abort(); resolve(w); };
    const start = (refused: { out: string; why: string[] } | null) => {
      if (tries >= 2 || done) return;
      tries++; pending++;
      ask(words, refused, signal).then((a) => {
        pending--;
        if (done) return;
        if ("spent" in a) { spent = true; reasons.push("spent"); }
        else if ("error" in a) reasons.push(a.error);
        else {
          ms.push(a.ms);
          const checked = check(a.out, words, { loud: opts.loud, duration: opts.duration, date: opts.date });
          if (checked.ok) return finish({ ok: true, program: a.out, checked, tries, ms });
          reasons.push(checked.why.join("; "));
          if (tries < 2) return start({ out: a.out, why: checked.why });
        }
        if (!spent && tries < 2) return start(null);
        if (!pending) finish({ ok: false, why: spent ? "spent" : "unwritten", tries, reasons });
      });
    };
    start(null);
    timer = setTimeout(() => { if (!spent) start(null); }, BESIDE_AFTER);
    opts.signal.addEventListener("abort", () => finish({ ok: false, why: "unwritten", tries, reasons: ["gone"] }), { once: true });
  });
}
