// The parts of design/contract/check.mjs (and say() of library.mjs) a page needs, copied word for word.
// The program is already checked and every sentence written when a note arrives, so no parser and no OpenUI here.

export const ASKS = ["Fork", "Slide", "Beads"];

export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export const minutes = (v) => { const [h, m] = v.split(":").map(Number); return h * 60 + m; };

// days are compared inside the next seven days, so pass their order on the rail
export function allowed(walls, value, rail = DAYS) {
  const n = (v) => (/:/.test(v) ? minutes(v) : rail.indexOf(v));
  return walls.every((w) => (w.side === "before" ? n(value) >= n(w.at) : w.side === "after" ? n(value) <= n(w.at) : value !== w.at));
}

// ---- 5. the number: her voice from the first word to the last of every open ask, silence around it not counted ----
export function seconds(pieces, answers = {}) {
  const cuts = pieces.filter((p) => ASKS.includes(p.type) && isOpen(p, answers) && !isAnswered(p, answers)).map((p) => p.voice).sort((x, y) => x[0] - y[0]);
  let sum = 0, edge = -1;
  for (const [a, b] of cuts) { sum += Math.max(0, b - Math.max(a, edge)); edge = Math.max(edge, b); }
  return sum;
}
export const clock = (s) => { const n = s <= 0 ? 0 : Math.max(1, Math.round(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
export const isOpen = (p, answers) => !p.when || answers[p.when.var] === p.when.is;
export function isAnswered(p, answers) {
  const v = answers[p.var];
  if (p.type === "Beads") return !!v && p.names.every((n) => n.text in v);
  return v != null && (p.type !== "Slide" || allowed(p.walls, v, p.rail));
}

export function lineFor(piece, answers) {
  if (!isOpen(piece, answers) || !isAnswered(piece, answers)) return null;
  const v = answers[piece.var];
  return piece.sentences[piece.type === "Beads" ? piece.names.filter((n) => v[n.text]).map((n) => n.text).join(",") : v] ?? null;
}
export const reply = (pieces, answers) => pieces.filter((p) => ASKS.includes(p.type)).map((p) => lineFor(p, answers)).filter(Boolean).join("\n");

// ---- the place's own hours, as a second wall. hours: { name, opens: "09:00", closes: "17:00" } ----
export function addHours(piece, { name, opens, closes }) {
  const walls = [...piece.walls.filter((w) => w.by === "her")];
  if (opens) walls.push({ side: "before", at: opens, by: "place", text: name });
  if (closes) walls.push({ side: "after", at: closes, by: "place", text: name });
  return { ...piece, walls }; // the rail keeps its stops, so a bead that already rests never jumps
}

const HOURS = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
export const BLANK = "…";
export function say(v) {
  if (v == null || v === "") return BLANK;
  const t = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!t) return String(v)[0].toUpperCase() + String(v).slice(1); // "thursday" -> "Thursday"
  const h = +t[1], m = +t[2], name = (n) => HOURS[n % 12];
  if (m === 0) return h === 12 ? "noon" : h % 24 === 0 ? "midnight" : name(h);
  if (m === 15) return "quarter past " + name(h);
  if (m === 30) return "half past " + name(h);
  if (m === 45) return "quarter to " + name(h + 1);
  return `${h % 12 || 12}:${t[2]}`;
}
