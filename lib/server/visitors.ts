// 10 notes a day per visitor, by address, kept in memory. On Vercel each running instance keeps its own count,
// so this is a brake, not a wall (build/stack.md, finding E).
const DAILY = 10;
const seen = new Map<string, { day: string; n: number }>();

let today = "";

// An IPv6 visitor is counted by their /64: one phone or home line can take any address inside it.
export function visitorOf(headers: Headers) {
  const ip = (headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "local").trim().toLowerCase();
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail = ""] = ip.split("::"), h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

// Counts one use of `what` ("note", "sent", "share") and says whether it is allowed.
export function allow(visitor: string, what: string, daily = DAILY) {
  const day = new Date().toISOString().slice(0, 10);
  if (day !== today) { seen.clear(); today = day; } // yesterday's counts are never read again
  const key = what + " " + visitor, s = seen.get(key);
  if (!s || s.day !== day) { seen.set(key, { day, n: 1 }); return true; }
  if (s.n >= daily) return false;
  s.n++;
  return true;
}
