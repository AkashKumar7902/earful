// 10 notes a day per visitor, by address, kept in memory. On Vercel each running instance keeps its own count,
// so this is a brake, not a wall (build/stack.md, finding E).
const DAILY = 10;
const seen = new Map<string, { day: string; n: number }>();

export const visitorOf = (headers: Headers) =>
  (headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "local").trim();

// Counts one use of `what` ("note", "share") and says whether it is allowed.
export function allow(visitor: string, what: string) {
  const day = new Date().toISOString().slice(0, 10), key = what + " " + visitor, s = seen.get(key);
  if (!s || s.day !== day) { seen.set(key, { day, n: 1 }); return true; }
  if (s.n >= DAILY) return false;
  s.n++;
  return true;
}
