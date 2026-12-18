// The day's hard cap, across every running instance and with no store of ours: Monid's own budget control.
// Monid holds each run's maxCost against the budget as the run starts and blocks a run that would pass it, so a day's
// spend cannot go over the limit however many visitors or instances there are. Here a note is sent to be heard only
// while such a budget (by the hour or the day) is ACTIVE and has room for it; with none, or no answer, nothing is paid.
// The answer is kept a minute. The budget is set in Monid, not here (README, "Before it goes public").
import { BASE, key } from "./monid.ts";

type Budget = { period: "HOUR" | "DAY" | "WEEK" | "MONTH"; status: "ACTIVE" | "PAUSED"; availableAmount: number };
const FRESH = 60_000;
let last: { at: number; room: number } | null = null;

async function room(signal?: AbortSignal) {
  if (last && Date.now() - last.at < FRESH) return last.room;
  let n = 0;
  try {
    const r = await fetch(BASE + "/controls/workspace/budgets?limit=100", { headers: { authorization: "Bearer " + key() }, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`budgets ${r.status}`);
    const live = ((await r.json()) as { items?: Budget[] }).items?.filter((b) => b.status === "ACTIVE") ?? [];
    n = live.some((b) => b.period === "HOUR" || b.period === "DAY") ? Math.min(...live.map((b) => b.availableAmount)) : 0;
    if (!n) console.error("[budget] no active daily budget with room in Monid: notes stay plain");
  } catch (e) {
    if (signal?.aborted) throw e;
    console.error("[budget]", (e as Error).message);
  }
  last = { at: Date.now(), room: n };
  return n;
}

// Whether a run of at most `cost` dollars may start now.
export const within = async (cost: number, signal?: AbortSignal) => (await room(signal)) >= cost;
