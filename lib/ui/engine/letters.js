// The same letters, from the end you chose to the row they will be sent from.
import { mix, clamp } from "./motion.js";

// every letter of an element with where it stands, in the stage's own px, at the size it is seen (a scaled element counts)
// The stage may lie turned (a phone on its side, engine.attach): a rect of the screen is given back in the stage's own px.
const own = (b, o, t) => (!t ? { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height } : t < 0 ? { x: o.bottom - b.bottom, y: b.left - o.left, w: b.height, h: b.width } : { x: b.top - o.top, y: o.right - b.right, w: b.height, h: b.width });
export function read(el, stage) {
  const o = stage.getBoundingClientRect(), turn = +(stage.dataset.turn || 0), out = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  const seen = el.offsetWidth ? own(el.getBoundingClientRect(), o, turn).w / el.offsetWidth : 1, size = parseFloat(getComputedStyle(el).fontSize) * seen; let word = 0, gap = false;
  for (let n; (n = walk.nextNode()); ) for (let i = 0; i < n.length; i++) {
    if (/\s/.test(n.data[i])) { gap = true; continue; } if (gap && out.length) word++; gap = false;
    range.setStart(n, i); range.setEnd(n, i + 1); const b = own(range.getBoundingClientRect(), o, turn); if (b.w) out.push({ ch: n.data[i], ...b, size, word });
  }
  return out;
}
// Which old letter becomes which new one: the longest run they share in order, so "at four" to "at five" moves only four letters.
export function pair(a, b) {
  const n = a.length, m = b.length, t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[i].ch === b[j].ch ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const to = new Array(m).fill(null), left = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i].ch === b[j].ch) to[j++] = a[i++]; else if (t[i + 1][j] >= t[i][j + 1]) left.push(a[i++]); else j++; }
  while (i < n) left.push(a[i++]); return { to, left };
}
// The sentence travels as one body: every letter on the one clock, so no frame shows it apart. Where it stands it first sets
// itself the way its row is set (only if the two differ), then goes: across to the row's margin early, and up.
// Setting itself, it is set as a paragraph in every frame: all of it closes up along the lines it stood in, and when it has
// (half way), the words that end on another line are on it, in one step: 'side door.' is under 'Sunday, come round the'
// until there is room for it after 'the', and then it is there. No word hangs between two lines and none lies over another.
// It runs on the engine's clock. `set(el)` dresses each letter; the caller hides the real text until `done`.
// `hold`: seconds it stays where it stands before it goes (it still sets itself meanwhile). `ease`: how it goes, 0..1 to
// 0..1; left out, fast at first and still at the end. `right`: the x it never runs past: set as its row is set it may be
// longer than where it stood, and it goes across just far enough as it sets itself. The handle it gives back ends the flight at once when called;
// `handle.body()` says where the body is now (x, y: how far from where it lands; ka, kb: how far it has set itself, along
// its lines and then between them (kb: what carries it closes its height to the lines it has now); v: how far it has gone)
// and `handle.first` the letter the rest keep step with.
// `edge(x)`: the height of an edge it never lies across (the sheet's torn edge: draw.js, travel), or null where there is
// none. It comes up to the edge and is past it in one step: the frame a letter of it would lie across the edge, all of it
// stands just past it, and the rest of its way is eased from there, so it lands when it would have. While the edge still
// lies over where it is going, it waits just under the edge.
export function fly({ from, to, layer, time, set = () => {}, done = () => {}, d = 0.3, shape = 0.1, hold = 0, ease = null, right = Infinity, edge = null }) {
  const { to: source, left } = pair(from, to), all = [], first = source.findIndex(Boolean);
  const dx = first < 0 ? 0 : source[first].x - to[first].x, dy = first < 0 ? 0 : source[first].y - to[first].y;
  const reset = source.some((a, i) => a && (Math.abs(a.x - to[i].x - dx) > 0.75 || Math.abs(a.y - to[i].y - dy) > 0.75));
  const add = (ch, a, b) => { const el = document.createElement("span"); el.textContent = ch; el.style.cssText = "position:absolute;left:0;top:0;transform-origin:0 0;white-space:pre;will-change:transform,opacity"; set(el); el.style.fontSize = (b ?? a).size + "px"; layer.append(el); all.push({ el, a, b, turn: a && b ? Math.sign(Math.round((b.y + dy - a.y) / 3)) : 0 }); };
  to.forEach((b, i) => add(b.ch, source[i], b)); for (const a of left) add(a.ch, a, null);
  // A letter that ends on another line keeps to the paragraph it stood in while that closes up: as far from the first
  // letter as it stood, at the size the body has by then (`old`: where that is once the body is at its new size).
  const f0 = first < 0 ? null : source[first]; for (const q of all) if (q.turn) { const k = q.b.size / q.a.size; q.old = { x: f0.x + (q.a.x - f0.x) * k, y: f0.y + (q.a.y - f0.y) * k }; }
  // A letter the new line has no place for (her full stop, when the slip's words lie down without one) goes with its own
  // word as it thins: the nearest letter before it in that word that does travel, or else the nearest after it. Left
  // standing where it was, the rest of its word ran over it.
  const going = all.filter((q) => q.a && q.b);
  for (const q of all) if (q.a && !q.b) { const same = going.filter((g) => g.a.word === q.a.word), i = from.indexOf(q.a), near = (g) => { const j = from.indexOf(g.a); return j < i ? i - j : (j - i) * 1000; }; q.with = same.sort((x, y) => near(x) - near(y))[0] ?? null; }
  // exactly `d` seconds from leaving to landing, fast at first and still at the end: no tail to creep through
  const out = (x) => 1 - Math.pow(1 - clamp(x), 3.2), soft = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, go = ease ?? out, wait = Math.max(hold, reset ? shape * 0.6 : 0); let t = 0, over = false;
  const far = dx > 0 ? clamp((Math.max(...to.map((b) => b.x + b.w)) + dx - right) / dx) : 0; // how much of the way across it must go to stay inside `right`
  // `hop`: where it stepped past the edge: from `at` of its way (as the clock has it) it stood at `to`, and goes on from there
  let hop = null; const along = (v) => (hop ? hop.to + ((v - hop.at) * (1 - hop.to)) / (1 - hop.at) : v), plain = () => go(clamp((t - wait) / d));
  const now = () => { const r = reset ? t / shape : 1, v = along(plain()), ka = soft(r * 2), side = Math.max(1 - Math.pow(1 - v, 2.4), far * ka); return { r, ka, kb: soft(r * 2 - 1), v, side }; };
  // where a letter is: on the line it stood in until the body has closed up (ka), on the line it ends on from then
  const at = ({ a, b, turn, old }, { ka, kb, v, side }) => { const size = mix(a.size, b.size, ka); if (turn && ka < 1) return [mix(a.x, old.x, ka) - dx * side, mix(a.y, old.y, ka) - dy * v, size]; return [mix(a.x, b.x + dx, ka) - dx * side, mix(a.y, b.y + dy, turn ? 1 : kb) - dy * v, size]; };
  // does a letter lie across the edge with the body `v` of its way gone? (a letter's box as draw.js tones it: 1.3 of its size)
  const across = (v) => { const n = now(), m = { ...n, v, side: Math.max(1 - Math.pow(1 - v, 2.4), far * n.ka) }; for (const q of going) { const [x, y, size] = at(q, m), e = edge(x + q.b.size * 0.25); if (e != null && e > y + 1 && e < y + size * 1.3 - 1) return true; } return false; };
  // Where the edge still lies over the place it is going to (the sheet on its way down to uncover it), there is nowhere past
  // the edge to stand yet: it keeps just under the edge, giving way to it, until there is.
  const pass = () => { if (!edge || !dy) return; const v0 = plain(), v = along(v0); if (v <= 0 || v >= 1 || !across(v)) return; const px = 1 / Math.abs(dy);
    for (let u = v + px; u < 1 + px; u += px) if (!across(Math.min(1, u))) { hop = { at: v0, to: Math.min(1, u) }; return; }
    for (let u = v - px; u > 0; u -= px) if (!across(u)) { hop = { at: v0, to: u }; return; } };
  const draw = () => {
    const n = now(), { ka, kb, v } = n, u = Math.max(ka, kb);
    for (let i = 0; i < all.length; i++) { const { el, a, b } = all[i];
      if (a && b) { const [x, y, size] = at(all[i], n); el.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${(size / b.size).toFixed(3)})`; el.style.opacity = 1; }
      else if (b) { el.style.transform = `translate(${b.x.toFixed(2)}px,${b.y.toFixed(2)}px)`; el.style.opacity = clamp(v * 4 - 3); }
      else { const w = all[i].with, [x, y, size] = w ? at(w, n) : [0, 0, 0], k = w ? size / w.a.size : 1; // as far from that letter as it stood, at that letter's size now
        el.style.transform = w ? `translate(${(x + (a.x - w.a.x) * k).toFixed(2)}px,${(y + (a.y - w.a.y) * k).toFixed(2)}px) scale(${k.toFixed(3)})` : `translate(${a.x.toFixed(2)}px,${a.y.toFixed(2)}px)`; el.style.opacity = clamp(1 - Math.max(u, v) * 3); }
    }
  };
  const end = () => { if (over) return; over = true; stop(); for (const q of all) q.el.remove(); done(); };
  const stop = time.run((dt) => { t += dt; pass(); draw(); if (t >= wait + d) { end(); return false; } return true; });
  end.body = () => { if (over) return { x: 0, y: 0, ka: 1, kb: 1, v: 1 }; const { ka, kb, v, side } = now(), r = clamp(t / shape); return { x: dx * (1 - side), y: dy * (1 - v), ka: reset ? ka : soft(r * 2), kb: reset ? kb : soft(r * 2 - 1), v }; };
  end.first = first < 0 ? null : { a: source[first], b: to[first] };
  draw(); return end;
}
