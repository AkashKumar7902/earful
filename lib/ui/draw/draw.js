// A sealed sheet. Her voice is the tape it tears along. Under the sheet lies one colour, and the colour means one thing:
// she is still waiting there. Pulling takes the talk away and the sheet falls back, leaving one band of colour above the
// bottom strip. In it stand her questions, each on the island of sheet it was left on. Every answer is written on the page
// in ink and closes the band by a row, until the page is whole again and is the reply.
// Two canvases with her words between them: the colour and what lies on it below, the sheet and what is written on it above.
// start(stage, { bring }) makes the engine, draws every frame it asks for, and hands the engine back to the page.
import { createEngine } from "../engine/engine.js";
import { trace, BRIGHT, GOLD, KEEP } from "../engine/line.js";
import { clamp, mix, smooth, Spring } from "../engine/motion.js";
import { read, fly } from "../engine/letters.js";
import { soFar } from "../../contract/check.ts";
import { install } from "./sounds.js";
import { sheetOf, region, hole, lips, fibres, fibre } from "./tear.js";

// ---------------------------------------------------------------- paper and ink
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const blend = (a, b, k) => { const x = hex(a), y = hex(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join(""); };
// sheet, then the colour under it. Mum's is the orange of the pot she is asking for; never green or blue, her cushions are.
// A note nobody has named yet has a sheet of its own too, the same one every time: one of three no sample wears.
const PEOPLE = { mum: ["#f3cbbb", "#c4301c"], landlord: ["#c2d6e8", "#1b4fa8"], grandad: ["#c3e3a4", "#1c6b3b"] }, SPARE = [["#e4d0ea", "#6b2a8a"], ["#bfe2df", "#0c6a6e"], ["#f5cbdc", "#ab1d5a"]];
const INK = "#1d1a17", CREAM = "#fff4e6", FOIL = "#f4b92e", FOIL_LIP = "#ffe7a0", FOIL_RIM = "#9a6200", GROUND = "#c9c5bd", HOLE = "#b8b3aa";
const NAMED = { green: ["#cfe6c4", "#2f7a4c"], blue: ["#c5d8f0", "#2a5cab"] }; // a colour she named: its slip at rest, and flooded
const papers = new Map();
function paper({ id }) {
  if (!papers.has(id)) { const [sheet, colour] = PEOPLE[id] ?? SPARE[[...id].reduce((t, c) => t + c.charCodeAt(0), 0) % SPARE.length], tape = blend(blend(sheet, colour, 0.36), "#000000", 0.04);
    papers.set(id, { sheet, colour, tape, edge: blend(sheet, "#ffffff", 0.55), white: blend(sheet, "#ffffff", 0.8), deep: blend(colour, "#000000", 0.24), quiet: blend(tape, "#e2a52e", 0.55) }); }
  return papers.get(id);
}
const LIGHT = { x: 1, y: 4 }; // from above left: a torn edge of the sheet lays this much of a deeper tone on the colour

// ---------------------------------------------------------------- the stage
let stage, under, over, low, leaf, high, top, U, O, probe, BASE, ruler, engine, time, how, reduced, flap, afterK, whole, sendUp;
// a stage lying turned (a phone on its side, engine.attach) has its top at the screen's left or right edge
const safe = () => { const s = getComputedStyle(probe), t = +(stage.dataset.turn || 0), px = (k) => parseFloat(s[k]) || 0; return { safeTop: px(t < 0 ? "paddingLeft" : t > 0 ? "paddingRight" : "paddingTop"), safeBottom: px(t < 0 ? "paddingRight" : t > 0 ? "paddingLeft" : "paddingBottom") }; };
let started = null;
export function start(el, hooks = {}) { return (started ??= begin(el, hooks)); }
async function begin(el, { bring = null } = {}) {
  stage = el; [under, over] = ["#under", "#over"].map((s) => el.querySelector(s)); [low, leaf, high, top] = ["#low", "#page", "#high", "#top"].map((s) => el.querySelector(s));
  if (!leaf) { leaf = document.createElement("div"); leaf.id = "page"; leaf.className = "type"; high.before(leaf); } // what is written on the page: over the sheet's canvas, under her name
  U = under.getContext("2d"); O = over.getContext("2d");
  probe = document.createElement("i"); probe.style.cssText = "position:absolute;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)"; stage.append(probe);
  await Promise.all([document.fonts.load("600 20px Gothic"), document.fonts.load("italic 620 20px Hers")]);
  // where a letter's baseline sits in a line as tall as its size, so her name can stand on the number's line
  BASE = (() => { U.font = "700 100px Gothic"; const m = U.measureText("0"), a = (m.fontBoundingBoxAscent ?? 80) / 100, d = (m.fontBoundingBoxDescent ?? 20) / 100; return 0.5 + (a - d) / 2; })();
  ruler = document.createElement("div"); ruler.className = "her"; ruler.style.visibility = "hidden"; ruler.style.whiteSpace = "normal"; ruler.style.lineHeight = 1.18; low.append(ruler);
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  engine = createEngine({ safe, measure, widest, where: () => ({ ...spots, name: nameSpot }), reduced, bring });
  time = engine.time; how = (h) => (reduced ? { d: 0.15, b: 0 } : h);
  install(engine);
  // My own motion runs on the engine's clock, never in the drawing, so it is stepped with everything else.
  flap = new Spring(0, how({ d: 0.44, b: 0 })); afterK = new Spring(0, how({ d: 0.4, b: 0 })); whole = new Spring(0, how({ d: 0.45, b: 0 })); sendUp = new Spring(1, { d: 0.18, b: 0 });
  for (const e of ["answer", "keep", "aside", "back"]) engine.on(e, () => { heldUntil = time.now + 0.62; });
  time.run(step);
  engine.on("answer", travel);
  engine.on("sent", () => flying.clear());
  engine.on("shelf", () => { for (const end of [...landing]) end(); }); // letters still in the air land at once: the sheet is going
  // with motion reduced, a change of view is a short fade of the whole stage and nothing travels
  if (reduced) for (const e of ["shelf", "note", "thrown"]) engine.on(e, () => stage.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 150, easing: "ease-out" }));
  time.draw(paint); engine.attach(stage); stage.focus({ preventScroll: true }); paint();
  return engine;
}

// Four sizes, and one more for the value under a pressed thumb. A wide window sets them all a third larger.
const SMALL = 16, TEXT = 20, HERS = 25, VALUE = 30, WIDE = 1.34;
// her words as printed: sounds and what stands on a wall left out, the first letter a capital
function herWords(note, piece) {
  const spans = (piece.walls ?? []).filter((x) => x.by === "her" && x.from != null), walled = (i) => spans.some((x) => i >= x.from && i <= x.to), list = [], ids = [];
  for (let i = piece.from; i <= piece.to; i++) { const x = note.words[i]; if (!x || x.kind === "sound" || walled(i)) continue; list.push(x.t); ids.push(i); }
  if (list[0]) list[0] = list[0][0].toUpperCase() + list[0].slice(1);
  // a print that code stopped at a comma does not end on it; a question stopped short of its own end keeps its mark
  const k = list.length - 1, bare = k >= 0 ? list[k].replace(/[,;:]+$/, "") : null;
  if (k >= 0 && bare !== list[k]) list[k] = bare + (piece.var && /\?["”']?$/.test(note.words[piece.words?.at(-1)]?.t ?? "") ? "?" : "");
  return { list, ids };
}
const herSize = (s) => (s.length > 64 ? TEXT : HERS);
// the longest word on a wall, as the wall prints it: hers in her face, a place's name in ours (smaller when it is long)
function widest(text, by) { const n = Math.round((by === "place" && text.length > 12 ? SMALL : TEXT) * big()); U.font = by === "place" ? `600 ${n}px Gothic` : `italic 620 ${n}px Hers`; return Math.max(0, ...text.split(/\s+/).map((t) => U.measureText(t).width)) + 6; }
const heights = new Map();
function measure(piece, w, wide, note) {
  const s = herWords(note, piece).list.join(" "), size = Math.round(herSize(s) * (wide ? WIDE : 1)), key = `${s}|${w}|${size}`;
  if (!heights.has(key)) { ruler.style.width = w + "px"; ruler.style.fontSize = size + "px"; ruler.textContent = s; heights.set(key, ruler.offsetHeight); ruler.textContent = ""; } return heights.get(key);
}

let spots = { rows: [], send: null }, nameSpot = null; // where the reply's rows, Send and her name were last drawn, for the engine's touch
const rowsY = new Map(), bandsY = new Map(), walls = new Map(), isles = new Map();
let seen = null, heldTop = null, heldUntil = 0, chase = Infinity;
const wallOf = (q, w) => { const id = q.id + ":" + w.n + ":" + w.by; let s = walls.get(id); if (!s) walls.set(id, (s = new Spring(w.by === "place" ? 0 : 1, how({ d: 0.55, b: 0 })))); return s; };
// The top of the band of colour: over the open piece, or over the queue when nothing is open. Between an answer and the next
// question it keeps its room, so the sheet's edge comes down once a row and never goes up and down.
function bandTop(l) {
  const L = l.lay, Q = L.queue, q = l.panel, n = l.queued().length;
  if (q) return (heldTop = q.open.top);
  if (heldTop != null && time.now < heldUntil && l.order().length) return heldTop;
  heldTop = null; return n ? L.strip - 2 * Q.pad - n * Q.pitch : L.strip + Math.max(12, (sheets.get(l.note.id)?.peak ?? 0) + 6); // gone: past the strip by more than the torn edge's highest point
}
function step(dt) {
  const l = engine.life; let busy = false; if (l !== seen) { seen = l; walls.clear(); rowsY.clear(); isles.clear(); heldTop = null; chase = Infinity; if (l) flap.jump(l.landed ? bandTop(l) : l.lay.flap); afterK.jump(l?.after ? 1 : 0); whole.jump(l && engine.pose.send.clear > 0.5 ? 1 : 0); }
  if (l) { if (l.landed) flap.go(Math.min(bandTop(l), chase)); else flap.jump(l.lay.flap); busy = flap.tick(dt) || busy; busy = afterK.go(l.after ? 1 : 0).tick(dt) || busy; busy = whole.go(l.sendC.to && !flying.size ? 1 : 0).tick(dt) || busy; busy = sendUp.go(flying.size || (l.flat && l.panel) ? 0 : 1).tick(dt) || busy; }
  for (const q of engine.panels) if (q.piece.type === "Slide") for (const w of q.hand.v.walls) busy = wallOf(q, w).go(1).tick(dt) || busy;
  for (const [, s] of rowsY) busy = s.tick(dt) || busy; for (const [, s] of bandsY) busy = s.tick(dt) || busy;
  return busy;
}

// ---------------------------------------------------------------- words: asked for by name each frame, kept between frames
const put = new Map(); let frame = 0;
const big = () => (engine.layout?.wide || (!engine.layout && engine.shelf?.wide) ? WIDE : 1);
function text(key, string, x, y, { layer = low, w = null, size = TEXT, weight = 500, align = "left", alpha = 1, color = INK, scale = 1, line = 1.2, words = null, lit = 0, dim = 0.6, up = 0, rot = 0, her = false, fixed = false, bold = null } = {}) {
  let t = put.get(key); if (!t) { const el = document.createElement("div"); if (her) el.className = "her"; layer.append(el); put.set(key, (t = { el, is: {} })); } t.seen = frame; const { el, is } = t, set = (k, v, f) => { if (is[k] !== v) { is[k] = v; f(v); } };
  if (alpha <= 0.004 || string == null || string === "") { set("shown", false, () => (el.style.display = "none")); return el; } set("shown", true, () => (el.style.display = "block"));
  set("string", string + "|" + (bold ?? ""), () => {
    el.textContent = ""; is.lit = null;
    if (words) for (const q of words) { const s = document.createElement("span"); s.textContent = q; el.append(s, " "); }
    else if (bold && string.includes(bold)) { const i = string.indexOf(bold), b = document.createElement("b"); b.textContent = bold; el.append(string.slice(0, i), b, string.slice(i + bold.length)); }
    else el.textContent = string;
  });
  if (words) set("lit", lit + "/" + dim, () => [...el.children].forEach((s, i) => (s.style.opacity = i < lit ? 1 : dim)));
  size = Math.round(size * (fixed ? 1 : big())); set("font", `${weight} ${size}px/${line}`, () => { el.style.fontSize = size + "px"; el.style.fontWeight = weight; el.style.lineHeight = line; });
  set("w", w, (v) => { el.style.width = v == null ? "auto" : v + "px"; el.style.whiteSpace = v == null ? "pre" : "normal"; }); set("align", align, (v) => (el.style.textAlign = v)); set("color", color, (v) => (el.style.color = v));
  const sx = w == null ? (align === "right" ? "-100%" : align === "center" ? "-50%" : "0") : "0", sy = up === 1 ? "-100%" : up === 0.5 ? "-50%" : "0";
  set("at", `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${rot.toFixed(4)}rad) scale(${scale.toFixed(4)}) translate(${sx},${sy})`, (v) => (el.style.transform = v)); set("alpha", alpha.toFixed(3), (v) => (el.style.opacity = v)); return el;
}
const sweep = () => { for (const [, t] of put) if (t.seen !== frame && t.is.shown !== false) { t.is.shown = false; t.el.style.display = "none"; } };

// ---------------------------------------------------------------- shapes
const box = (c, r, k) => { c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, Math.max(0, Math.min(k, r.w / 2, r.h / 2))); };
const dot = (c, x, y, r) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 7); };
const mixRect = (a, b, k) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k) });
function shape(c, f, r, color, alpha = 1, more = 0, dx = 0, dy = 0, least = 0) { if (alpha <= 0.004) return; c.save(); c.translate(dx, dy); c.beginPath(); trace(c, f, r.from, r.to, more, least); c.globalAlpha *= alpha; c.fillStyle = color; c.fill(); c.restore(); }
// One light, from above left, on everything that lies in the sheet: a paler upper lip, nothing underneath.
// Tape let into the sheet: a tint of the colour under it, one thread unbroken through her pauses.
// `z`: the scale of a line folded small (a slip on the shelf), for what is not her stroke: the lip's offset, a cut's rim.
function tape(c, f, r, pal, alpha = 1, more = 0, thread = 0.55, z = 1) { shape(c, f, r, pal.edge, alpha, more, -0.3 * z, -0.8 * z, thread); shape(c, f, r, pal.tape, alpha, more, 0, 0, thread); }
// Where she needs something the tape is cut away and the colour shows through, the cut's own edge white all round: the one
// thing on her line that draws the eye.
function cut(c, f, r, pal, alpha = 1, more = 0, z = 1) { shape(c, f, r, pal.white, alpha, more + 3.5 * z); shape(c, f, r, pal.colour, alpha, more + 1.2 * z); }
// A laugh. While something still waits it is only a warm tint of the tape; when nothing does it is foil, struck with an
// edge, and the brightest thing on her line. `on` 0..1 is how far it has turned, `swell` lifts and widens it.
function gold(c, f, r, pal, alpha, on = 0, swell = 0, more = 0) {
  if (on < 0.995) { shape(c, f, r, pal.edge, alpha * (1 - on), more, -0.3, -0.8); shape(c, f, r, pal.quiet, alpha * (1 - on), more); }
  if (on > 0.005) { const m = more + 0.9 * on + 1.7 * swell; shape(c, f, r, FOIL_RIM, alpha * on, m + 1); shape(c, f, r, FOIL, alpha * on, m); shape(c, f, r, FOIL_LIP, alpha * on * 0.9, m - 1.3, -0.3, -0.9); shape(c, f, r, FOIL, alpha * on, m - 1.5, 0.2, 0.4); }
}
// the page coming off as a ribbon of itself: wide where it leaves the sheet, a thread by the time it reaches the hand
function ribbon(c, f, r, pal, alpha, taper) {
  if (alpha <= 0.004) return; const n = r.to - r.from, { x, y, w } = f, half = (i) => { const u = i / (n - 1); return 0.75 + Math.max(0, w[r.from + i] - 1.1) * 1.5 + taper * 3.4 * Math.pow(1 - u, 2.2) * Math.min(1, u * 14); };
  const side = (c2, more, dir, first) => { for (let j = 0; j < n; j++) { const i = dir > 0 ? j : n - 1 - j, k = r.from + i, a = Math.max(r.from, k - 2), b = Math.min(r.to - 1, k + 2), dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1, h = (half(i) + more) * dir, px = x[k] - (dy / l) * h, py = y[k] + (dx / l) * h; j === 0 && first ? c2.moveTo(px, py) : c2.lineTo(px, py); } };
  c.save(); c.globalAlpha *= alpha;
  for (const [col, more, dx, dy] of [[pal.tape, 0.9, 0, 0], [pal.sheet, 0, 0, 0], [pal.white, -0.55, -0.2, -0.3]]) { c.save(); c.translate(dx, dy); c.beginPath(); side(c, more, 1, true); side(c, more, -1, false); c.closePath(); c.fillStyle = col; c.fill(); c.restore(); }
  c.restore();
}
// the loose end: a card washer on the thread, an eyelet through it. The only round thing here, and the only one of its kind
function washer(c, x, y, { press = 0, alpha = 1, pal, r = 17 }) {
  if (alpha <= 0.004) return; const z = r / 17, R = r * (1 + 0.07 * press), e = 1 - 0.7 * clamp(press);
  c.save(); c.globalAlpha *= alpha;
  c.fillStyle = pal.colour; dot(c, x + 1.6 * z * e, y + 3.2 * z * e, R); c.fill(); // it lies on its own colour, like the sheet
  c.fillStyle = pal.white; dot(c, x, y, R); c.fill(); c.strokeStyle = pal.tape; c.lineWidth = 1; dot(c, x, y, R - 0.5); c.stroke();
  c.fillStyle = INK; dot(c, x, y, 5.6 * z); c.fill(); c.fillStyle = pal.colour; dot(c, x, y, 3.3 * z); c.fill();
  c.restore();
}
// a rectangle with ragged sides: torn = { left, right, top, bottom, seed }
function tornBox(c, r, { left = false, right = false, top = false, bottom = false, seed = 1, by = 1 } = {}, begin = true) {
  if (begin) c.beginPath(); c.moveTo(r.x, r.y);
  if (top) for (let x = r.x; x <= r.x + r.w; x += 2) c.lineTo(x, r.y + (1.6 + fibre(x, seed)) * by); else c.lineTo(r.x + r.w, r.y);
  if (right) for (let y = r.y; y <= r.y + r.h; y += 2) c.lineTo(r.x + r.w - (1.6 - fibre(y * 1.3, seed + 3)) * by, y); else c.lineTo(r.x + r.w, r.y + r.h);
  if (bottom) for (let x = r.x + r.w; x >= r.x; x -= 2) c.lineTo(x, r.y + r.h - (1.6 - fibre(x * 1.1, seed + 5)) * by); else c.lineTo(r.x, r.y + r.h);
  if (left) for (let y = r.y + r.h; y >= r.y; y -= 2) c.lineTo(r.x + (1.6 + fibre(y * 1.3, seed + 7)) * by, y);
  c.closePath();
}
// A piece of the sheet lying on something. It throws no grey: what shows past its lower and right edges is `under`, a deeper
// tone when it lies on the colour and the person's colour itself when it lies on the ground or on more sheet. Its upper and
// left edges catch the light. `lift` 0 is pressed flat.
function slip(c, r, pal, { fill = pal.sheet, under = pal.deep, alpha = 1, torn = null, radius = 0, lift = 2.6, side = 0.45, lip = 1 } = {}) {
  if (alpha <= 0.004 || r.w < 0.5 || r.h < 0.5) return; c.save(); c.globalAlpha *= alpha; const outline = () => (torn ? tornBox(c, r, torn) : box(c, r, radius));
  if (lift > 0.05) { c.save(); c.translate(lift * side, lift); outline(); c.fillStyle = under; c.fill(); c.restore(); }
  outline(); c.fillStyle = fill; c.fill(); if (lip > 0.01) { c.save(); c.clip(); c.globalAlpha *= lip; c.translate(0.6, 0.9); outline(); c.strokeStyle = blend(fill, "#ffffff", 0.6); c.lineWidth = 1.3; c.stroke(); c.restore(); }
  c.restore();
}
// something missing from the ground: a shallow hole, its upper edge in shade, its lower edge lit
function recess(c, r, alpha = 1, press = 0, seed = 51) {
  if (alpha <= 0.004) return; const torn = { left: true, right: true, top: true, bottom: true, seed };
  c.save(); c.globalAlpha *= alpha; tornBox(c, r, torn); c.fillStyle = blend(HOLE, "#000000", 0.06 * press); c.fill(); c.clip();
  c.lineWidth = 3; c.strokeStyle = "rgba(29,26,23,.13)"; c.translate(0, 1.6); tornBox(c, { x: r.x - 6, y: r.y, w: r.w + 12, h: r.h + 12 }, torn); c.stroke();
  c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 2; c.translate(0, -3); tornBox(c, { x: r.x - 6, y: r.y - 12, w: r.w + 12, h: r.h + 12 }, torn); c.stroke(); c.restore();
}

// ---------------------------------------------------------------- the sheet of one note at one size
const sheets = new Map();
function sheetFor(line, L, note, asks) {
  const key = `${note.id}:${L.w}x${L.h}:${L.page.y}:${asks.map((a) => a.id).join()}`; let S = sheets.get(note.id);
  if (!S || S.key !== key) { S = sheetOf(line, L, asks, note.duration, L.strip); S.key = key; S.rise = (S.rows[0]?.mean ?? L.flap) - L.flap; sheets.set(note.id, S);
    // how far the torn edge stands above its own line at its highest: the reply keeps that far clear of the band (engine retuck)
    const r0 = S.rows[0]; let top = r0?.mean ?? 0; if (r0) for (const v of r0.y) if (v < top) top = v; S.peak = r0 ? r0.mean - top : 0; }
  return S;
}

// ---------------------------------------------------------------- one frame
let dpr = 1, painted = 0, jumpy = false;
function fit() { const { size } = engine, d = Math.min(2, devicePixelRatio || 1), w = Math.round(size.w * d), h = Math.round(size.h * d); if (under.width !== w || under.height !== h) for (const c of [under, over]) { c.width = w; c.height = h; } dpr = d; }
// a layer of words shown only between two heights, and moved down with the sheet it is written on
const crop = (el, a, b, dy = 0) => { const v = a == null ? "none" : `inset(${(a - dy).toFixed(1)}px 0 ${(b + dy).toFixed(1)}px 0)`, t = dy ? `translateY(${dy.toFixed(2)}px)` : ""; if (el.crop !== v) { el.crop = v; el.style.clipPath = v; } if (el.moved !== t) { el.moved = t; el.style.transform = t; } };
function paint() {
  if (!engine.synced) { fit(); for (const c of [U, O]) c.clearRect(0, 0, under.width, under.height); return; } // the ground, until the notebook has the notes
  frame++; fit(); const { size, layout: L, shelf: S, line, note } = engine, p = engine.pose, k = p.fold01, F = p.field; jumpy = time.now - painted > 0.12; painted = time.now;
  for (const c of [U, O]) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size.w, size.h); c.globalAlpha = 1; }
  // The fold. A sheet goes back to the shelf as its own band (F): its upper edge comes down and its lower edge up to the
  // band's place, and the rest of the stack rides those two edges in. What it shows there decides what moves inside it.
  // Heard, it is her kept line: the page hangs from the upper edge and the bottom strip comes up over it (p.rise, ahead of
  // the fold, so the page is covered before the band is home) and is the band. Unheard, it is a sealed slip: the page
  // closes into the slip with her line folded on it (person).
  const open = note && k < 1, mid = open && k > 0, heard = mid && p.kind === "line", pal = open ? paper(note) : null;
  p.rise = heard ? smooth(k / 0.7) : 0; p.stripY = heard ? mix(L.strip, F.y, p.rise) : null; p.hang = heard ? F.y : 0;
  const below = mid ? size.h - F.y - F.h : 0; crop(low, mid ? F.y : null, below, p.hang); crop(high, mid ? F.y : null, below); crop(leaf, mid ? F.y : null, heard ? size.h - p.stripY : below, p.hang);
  if (k > 0 || !note) shelf(S, p, k, note);
  if (open) {
    if (heard) { O.fillStyle = pal.colour; O.beginPath(); fieldClip(O, { ...F, y: F.y + 4 * k }, k); O.fill(); } // the sliver of colour it lies on
    for (const c of [U, O]) { c.save(); if (heard) { c.beginPath(); fieldClip(c, F, k); c.clip(); } }
    if (heard) O.clearRect(0, 0, size.w, size.h); // so the colour under the sheet shows where the sheet is open
    person(L, p, line, note, k); U.restore(); O.restore();
    if (heard) lip(O, F, pal, k);
  }
  sweep();
}
// A band of sheet on the shelf: torn above and below, on a sliver of its colour, its upper edge lit. The same piece is a note's
// whole sheet while it folds: `k` 0 is the open sheet, uncut.
function fieldClip(c, r, k, dx = 0) {
  const a = r.x, b = r.x + r.w; c.moveTo(a + dx, r.y + fibre(a, 61) * k); for (let x = Math.ceil(a / 3) * 3; x < b; x += 3) c.lineTo(x + dx, r.y + fibre(x, 61) * k); c.lineTo(b + dx, r.y + fibre(b, 61) * k);
  c.lineTo(b + dx, r.y + r.h + fibre(b, 67) * k); for (let x = Math.floor(b / 3) * 3; x > a; x -= 3) c.lineTo(x + dx, r.y + r.h + fibre(x, 67) * k); c.lineTo(a + dx, r.y + r.h + fibre(a, 67) * k); c.closePath();
}
function lip(c, r, pal, k = 1, dx = 0) { const a = r.x, b = r.x + r.w; c.strokeStyle = pal.white; c.lineWidth = 1.6 * Math.min(1, k * 8); c.beginPath(); c.moveTo(a + dx, r.y + fibre(a, 61) * k); for (let x = Math.ceil(a / 3) * 3; x < b; x += 3) c.lineTo(x + dx, r.y + fibre(x, 61) * k); c.lineTo(b + dx, r.y + fibre(b, 61) * k); c.stroke(); }
function band(c, r, pal, k = 1, dx = 0, lift = 4) { c.fillStyle = pal.colour; c.beginPath(); fieldClip(c, { ...r, y: r.y + lift * k }, k, dx); c.fill(); c.fillStyle = pal.sheet; c.beginPath(); fieldClip(c, r, k, dx); c.fill(); lip(c, r, pal, k, dx); }
// The sealed slip of an unheard note: where the three rows of her line it shows lie in it, and how slim she is drawn there.
const inset = (r, d) => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d });
const rowsIn = (L, r) => { const n = L.page.rows, a = L.wide ? { x: r.x + 22, y: r.y + 18, w: r.w - 118, h: r.h - 36 } : { x: r.x + 14, y: r.y + 10, w: r.w - 72, h: r.h - 20 }; return { ...a, h: (a.h * n) / Math.min(3, n) }; };
const slimIn = (L, box) => clamp((box.w / L.page.w) * 1.6, 0.26, 1);

function person(L, p, line, note, k) {
  const pal = paper(note), T = p.toss, b = p.bubble, R = L.bubble, out = smooth(1 - b), wide = L.wide, life = engine.life, W = L.w, H = L.h, S0 = engine.shelf, place = p.slot, full = { x: 0, y: 0, w: W, h: H };
  // how far it has gone back to the shelf: `seal` to its slip (unheard), `fold` to its kept line (heard)
  const go = place ? k : 0, seal = p.kind === "slip" ? go : 0, fold = p.kind === "line" ? go : 0;
  const cord = Math.min(1, p.cord), pose = { ...p, cord, ring: p.ring * 0.5 }, ready = note.stage === "ready" && line, list = p.asks ?? [];
  // Sealing, her line folds with the page: the whole of it, into the rows the slip shows. A packet never opened goes from its own fold.
  const rest = seal ? rowsIn(L, place.bubble) : null, z = seal ? mix(1, slimIn(L, rest), seal) : 1;
  // Her rows draw in a little ahead of the fold (`lead`), so her name has the band's margin and the number the slip's
  // right end to come into: nothing of hers crosses anything else of hers on the way.
  const lead = (a) => seal + a * (4 * seal * (1 - seal)) ** 1.5, from = life.started ? L.page : L.fold;
  if (seal) Object.assign(pose, { squash: mixRect(from, rest, lead(0.25)), thin: mix(life.started ? 1 : Math.min(1, (L.fold.w / L.page.w) * 0.8), slimIn(L, rest), seal), pour: life.started ? p.pour : 1 });
  // a line never pulled has no kept line on its strip: it runs out along the band as the strip comes up
  if (fold && !life.landed) pose.shown = note.duration * (1 - smooth((fold - 0.12) / 0.7));
  const S = ready && b < 0.01 && !seal ? sheetFor(line, L, note, list) : null, f = line ? line.frame(pose) : null;
  const keptY = fold ? mix(L.kept.y, p.bandRect.y, fold) : L.kept.y, hang = fold ? p.hang : 0;
  const torn = S && (p.t > 0.0004 || life.landed), clear = smooth(whole.x);
  if (hang) for (const c of [U, O]) c.translate(0, hang); // going back: the page and all on it come down with the sheet's upper edge

  // how far the sheet has come back down from under her name: to the top of the band, and all the way at 0:00
  const down = torn && life.landed ? flap.x - L.flap : 0;
  if (torn) region(S, p.t, S.rise, down);
  const edge = L.flap + down;
  // letters in the air are cream over the colour and ink over the sheet, like everything else here
  for (const el of flights) { if (!el.isConnected) { flights.delete(el); continue; } const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(el.style.transform); if (m) el.style.color = +m[2] + parseFloat(el.style.fontSize) * 0.7 < edge - 2 ? INK : CREAM; }

  // ---- the colour, and what stands on it. An open piece being carried down to her line passes under the islands still
  // waiting, as it passes under the strip: they are sheet, and sheet covers her words. Only then are they laid on the sheet's canvas.
  const carried = torn && engine.panels.some((q) => q.piece.type !== "Keep" && Math.abs(q.carry.v.dx) + Math.abs(q.carry.v.dy) > 0.5);
  if (torn) { U.fillStyle = pal.colour; U.fillRect(0, 0, W, H); if (!carried) islands(U, f, p, pal, L, life); }

  // ---- the sheet
  const tw = mix(b, 1, seal); // how much of a throw's lean it carries: all of it as a packet or a slip, none as the open sheet
  if (b > 0.003 || seal) { // a sealed packet on the ground, opening into the whole sheet; or the sheet closing into its slip on the shelf
    const F0 = mixRect(R, full, out), P = seal ? mixRect(F0, place.bubble, seal) : F0, cutK = smooth(seal * 2); // the slip's torn edges are there by half way
    // on the shelf the slip lies on its band: the band is the sheet (or grows out from under a packet never opened)
    if (seal) band(O, mixRect(inset(F0, 6 * (1 - out)), place, seal), pal, seal); else { O.fillStyle = GROUND; O.fillRect(0, 0, W, H); }
    O.save(); toss(O, P, T, tw); slip(O, P, pal, { fill: seal ? blend(pal.sheet, pal.white, seal) : pal.sheet, under: pal.colour, torn: { left: true, right: true, top: true, bottom: true, seed: 41, by: mix(1 - out, 1, cutK) }, lift: mix((wide ? 9 : 5) * (1 - out) * (1 - 0.6 * T.press), 4, cutK), side: 0.8, lip: seal ? Math.max(1 - out, cutK) : 1 });
    if (b > 0.9) { const g = P.w / F0.w, s = L.play.k * g * (1 - smooth(seal * 3)), x = P.x + (L.play.x - F0.x) * g, y = P.y + ((L.play.y - F0.y) * P.h) / F0.h; O.globalAlpha = clamp((b - 0.95) / 0.05); O.fillStyle = INK; O.beginPath(); O.moveTo(x - 9 * s, y - 13 * s); O.lineTo(x + 14 * s, y); O.lineTo(x - 9 * s, y + 13 * s); O.closePath(); O.fill(); O.globalAlpha = 1; }
    if (seal) { // her line, cut by the slip as the slip at rest cuts it; the loose end goes with the page
      const m = f?.fit; O.beginPath(); O.rect(P.x, P.y + 4 * seal, P.w, P.h - 9 * seal); O.clip();
      if (m && life.started && cord > 0.01) { O.save(); O.transform(m.kx, 0, 0, m.ky, m.ox, m.oy); slot(O, L, pal, cord, mix(L.strip, H + 8, smooth(seal * 4))); O.restore(); } // the strip tucks under: a slip has none
      if (f) { drawLine(O, f, p, pal, L, 1, { z, thread: 0.55 * (1 - seal) }); loose(O, f, p, pal, L, life, cord); rider(O, f, p, pal, line, life, 1 - seal); }
      O.restore();
    } else {
      if (f && p.pour < 1) drawLine(O, f, p, pal, L, 1);
      // a note being read: the pen is at the end of what is drawn so far, and it is gone when the screen is ready
      if (f && p.pour < 1 && (note.stage === "hearing" || note.stage === "writing")) { let e = -1; for (let i = 0; i < f.count; i++) if (f.runs[i].part === "page") e = f.runs[i].to - 1; if (e >= 0) { O.fillStyle = INK; dot(O, f.x[e], f.y[e], wide ? 4.6 : 3.6); O.fill(); } }
      O.restore();
      if (f && p.pour >= 1) { drawLine(O, f, p, pal, L, 1); loose(O, f, p, pal, L, life, cord); if (b < 0.5) rider(O, f, p, pal, line, life); }
    }
    if (seal) corner(O, pal, (wide ? 30 : 24) * out * (1 - smooth(seal * 6)), p.name.press, 0, p.field.y);
  } else {
    O.fillStyle = pal.sheet; O.beginPath(); O.rect(0, 0, W, H); if (torn) hole(O, S); O.fill("evenodd");
    if (torn) {
      // what the sheet's upper edge lays on the colour, the lit lip of both edges, a few fibres where the tape is leaving
      O.save(); O.beginPath(); hole(O, S); O.clip(); O.translate(LIGHT.x, LIGHT.y); O.beginPath(); O.moveTo(-4, -40); for (let g = 0; g < S.n; g++) O.lineTo(g * S.G, S.top[g]); O.lineTo(S.n * S.G, -40); O.closePath(); O.fillStyle = pal.deep; O.fill(); O.restore();
      O.strokeStyle = pal.white; O.lineWidth = 1.8; O.lineJoin = "round"; O.beginPath(); lips(O, S); O.stroke();
      if (!life.landed) { O.strokeStyle = pal.white; O.lineWidth = 1; O.lineCap = "round"; O.beginPath(); fibres(S, (x, y, long, lean) => { O.moveTo(x, y - 1); O.lineTo(x + lean * long, y + long); }); O.stroke(); }
      if (carried) islands(O, f, p, pal, L, life);
      // the strip's open edge closes over the first of the pull, so it never goes in one frame (the loose end's own try shows it)
      if (!life.landed && p.t < 0.03 && cord > 0.01) { O.save(); O.globalAlpha = 1 - smooth(p.t / 0.03); slot(O, L, pal, cord); O.restore(); }
    } else if (f && cord > 0.01 && !fold) slot(O, L, pal, cord); // before the pull: the bottom strip stands a hair open, and that is where the loose end goes
    if (f && note.holds && p.hold > 0.01) lifted(O, f, pal, p);
    if (torn && p.send.clear > 0.5) seam(O, L, pal);
    corner(O, pal, (wide ? 30 : 24) * (1 - smooth(fold * 6)), p.name.press); // going back, it lies down first
    // folding, the page keeps what is on it (the strip will cover it); her kept line is drawn on the strip, further down
    if (f) drawLine(O, f, p, pal, L, 1, { parts: fold ? "page" : null });
    if (!(fold && life.landed)) { loose(O, f, p, pal, L, life, cord); rider(O, f, p, pal, line, life); }
  }

  // ---- name and number on one line: at the packet's top corners first, at the sheet's after; they ride those corners out
  const rot = tw > 0.003 ? T.turn * tw : 0, spin = (x, y) => { if (!rot) return [x + T.dx * tw, y + T.dy * tw]; const cx = R.x + R.w / 2, cy = R.y + R.h / 2, s = Math.sin(rot), co = Math.cos(rot); return [cx + (x - cx) * co - (y - cy) * s + T.dx * tw, cy + (x - cx) * s + (y - cy) * co + T.dy * tw]; };
  // on a wide window the number keeps its size at 0:00: the reply stands under her name on the margin and nothing needs its room
  const N = L.num, n = Math.round(TEXT * big()), inX = wide ? 40 : 20, base = mix(R.y + (wide ? 34 : 18) + BASE * n, L.top.y + (wide ? 4 : 2) + BASE * N, out);
  let sc = mix(mix(n / N, 1, out), n / N, wide ? 0 : clear), [cx, cy] = spin(mix(R.x + R.w - inX, L.top.x + L.top.w, out), base - BASE * N * sc), [nx, ny] = spin(mix(R.x + inX, L.top.x, out), base - BASE * n);
  // going back, her name travels to its place on the band; sealing, the number goes with the page and is the slip's length
  if (go) { nx = mix(nx, S0.m, go); ny = mix(ny, place.line.y - n / 2, go); }
  if (seal) { const r = place.bubble, s1 = Math.round(SMALL * big()) / N; cx = mix(cx, r.x + r.w - (wide ? 22 : 12), seal); cy = mix(cy, r.y + r.h / 2 - (N * s1) / 2, seal); sc = mix(sc, s1, lead(0.3)); }
  nameSpot = null;
  if (note.person.name == null) naming(nx, ny, 1 - smooth(go * 1.4), rot, pal); // the blank draws back: on the band nothing stands for a name
  else { const el = text("person", note.person.name, nx, ny, { layer: high, size: TEXT, weight: 600, line: 1, alpha: 1 - 0.4 * p.name.press, rot }); if (b < 0.003 && !go) nameSpot = { x: nx - 12, y: ny + n / 2 - 22, w: (el.offsetWidth || 40) + 24, h: 44 }; }
  text("number", p.clock, cx, cy, { layer: leaf, size: N, weight: 700, align: "right", scale: sc, line: 1, rot, fixed: true });

  if (!torn) spots = { rows: [], send: null };
  else {
    // ---- the reply, in her order, in ink on the page. At 0:00 it is the largest thing there
    const zr = mix(0.8, 1, clear), rows = []; let y = L.column.y, last = null;
    for (const a of list) {
      const str = engine.sentence(a.id); if (!str) { rowsY.delete(a.id); continue; }
      let sp = rowsY.get(a.id); if (!sp) rowsY.set(a.id, (sp = new Spring(y, how({ d: 0.34, b: 0 })))); jumpy ? sp.jump(y) : sp.go(y);
      const hot = p.row?.id === a.id ? p.row.press : 0, el = text("row:" + a.id, str, L.column.x, sp.x, { layer: leaf, w: L.column.w, size: HERS, weight: 500, line: 1.22, color: INK, scale: zr, alpha: Math.max(0.005, a.grow * (flying.has(a.id) ? 0 : 1) * (1 - 0.45 * hot)) });
      const h = el.offsetHeight * zr; rows.push({ id: a.id, x: L.column.x, y: sp.x - 7, w: L.column.w, h: h + 14 }); y += h + 16 * big() * zr; last = sp.x + h;
    }
    // ---- Send: a tab cut in the page under the last line, the colour showing at its edge. Copied takes the word's place
    const show = p.send.show * clamp(sendUp.x); let send = null; // it lies flat while a sentence crosses it on the way to its row
    if (show > 0.01 && last != null) {
      const h = Math.round(44 * (wide ? 1.14 : 1)), ty = last + 14 * big() * zr, e = smooth(show) * (1 - 0.85 * clamp(p.sendPress));
      const el = text("send", engine.sentAs === "copied" ? "Copied" : "Send", L.column.x + 18 * big(), ty + h / 2, { layer: leaf, size: TEXT, weight: 600, up: 0.5, line: 1, alpha: clamp(show * 3 - 1.6) * (1 - 0.4 * clamp(p.sendPress)) });
      const r = { x: L.column.x, y: ty, w: Math.round((el.offsetWidth || 46 * big()) + 36 * big()), h };
      slip(O, r, pal, { under: pal.colour, torn: { right: true, bottom: true, seed: 71, by: 0.6 }, lift: 3 * e, side: 0.9, lip: smooth(show) }); // it lifts out of the page: nothing scales, nothing fades
      if (show > 0.5) send = r;
    }
    spots = { rows, send, reply: last == null ? null : { bottom: last, edge: (S?.peak ?? 18) + 12, send: Math.round(44 * (wide ? 1.14 : 1)) + 14 * big() * zr + 6 } };

    // ---- the open piece, her words above it
    for (const q of engine.panels) { const kq = clamp(q.k.x), v = q.carry.v, away = q.piece.type === "Keep" ? 1 : 1 - clamp(Math.hypot(v.dx, v.dy) / 26); if (q.piece.type !== "Keep") words(q, kq, L, pal); pieces[q.piece.type](q, away, L, pal, kq); }
  }

  // ---- going back to the shelf: the bottom strip comes up over the page, her kept line on it, and is the band. Its upper
  // edge is the strip's own until it meets the band's, and then is that one.
  if (fold) {
    for (const c of [U, O]) c.translate(0, -hang); const g = p.rise, y = p.stripY, e = (x) => mix(fibre(x, 999) * 0.8, fibre(x, 61) * fold, g);
    O.fillStyle = pal.sheet; O.beginPath(); O.moveTo(-3, H + 3); for (let x = -3; x <= W + 3; x += 3) O.lineTo(x, y + e(x)); O.lineTo(W + 3, H + 3); O.closePath(); O.fill();
    if (!torn && f && cord > 0.01) slot(O, L, pal, cord * (1 - smooth(fold * 3)), y, e, -3); // its open edge shuts as it leaves its place
    else { O.strokeStyle = pal.white; O.lineWidth = 1.8; O.lineJoin = "round"; O.beginPath(); for (let x = -3; x <= W + 3; x += 3) O.lineTo(x, y + e(x)); O.stroke(); }
    if (f) drawLine(O, f, p, pal, L, 1, { parts: "kept" });
    // parked, the washer runs out along her line, off the sheet's edge: the band has no loose end
    if (life.landed) loose(O, f, p, pal, L, life, cord, keptY, (W + L.bead.r + 12 - p.bead.x) * smooth(fold * 1.6));
  }
  // ---- what you kept, legible where it lies
  keeps(O, high, life, f, pal, 1, ""); // it rides the kept line to the shelf
}
// The washer, at the loose end. Parked, it hangs under the kept line on a short loop, so it covers nothing. On a page folded
// small it is where the page has it, as small.
function loose(c, f, p, pal, L, life, cord, keptY = L.kept.y, away = 0) {
  if (!f || cord <= 0.01 || p.pour < 1) return; const m = f.fit, near = clamp(cord * 3), r = L.bead.r * (m ? m.slim * near : 1), al = m ? 1 : near;
  let y = mix(f.end.y + 8, p.bead.y, cord), x = mix(f.end.x, p.bead.x, smooth(cord)); if (m) { x = m.ox + x * m.kx; y = m.oy + y * m.ky; }
  if (life.landed) { x += away; y += keptY - L.kept.y; if (al > 0.01) { c.save(); c.globalAlpha = al; c.strokeStyle = pal.tape; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x - 5, keptY + 1); c.quadraticCurveTo(x - 4, y - r - 2, x, y - r + 3); c.quadraticCurveTo(x + 4, y - r - 2, x + 5, keptY + 1); c.stroke(); c.restore(); } }
  washer(c, x, y, { press: p.bead.press, alpha: al, pal, r });
}
// the dot riding her line while she speaks
function rider(c, f, p, pal, line, life, size = 1) {
  if (p.second == null || !f || size <= 0.01) return; const q = line.where(p.second, life.landed ? "kept" : undefined); if (!q) return; const z = size * (f.fit ? f.fit.slim : 1);
  c.globalAlpha = p.talking ? 1 : 0.5; c.fillStyle = INK; dot(c, q.x, q.y, 5.4 * z); c.fill(); c.fillStyle = pal.sheet; dot(c, q.x, q.y, 2 * z); c.fill(); c.globalAlpha = 1;
}
// The sheet's upper left corner stands turned up, and the ground shows under it: that is where the sheet goes, back among
// the others. Pressed, it lies flatter.
function corner(c, pal, s, press, x = 0, y = 0) {
  if (s < 0.5) return; const e = (1 - 0.7 * clamp(press)) * Math.min(1, s / 12), tri = (dx, dy) => { c.beginPath(); c.moveTo(x + s + dx, y + dy); c.lineTo(x + s + dx, y + s + dy); c.lineTo(x + dx, y + s + dy); c.closePath(); };
  c.fillStyle = GROUND; c.beginPath(); c.moveTo(x, y); c.lineTo(x + s + 1, y); c.lineTo(x, y + s + 1); c.closePath(); c.fill();
  c.fillStyle = pal.colour; tri(1.2 * e, 2.6 * e); c.fill(); c.fillStyle = pal.white; tri(0, 0); c.fill();
}
function toss(c, R, T, b) { const cx = R.x + R.w / 2, cy = R.y + R.h / 2; c.translate(cx + T.dx * b, cy + T.dy * b); c.rotate(T.turn * b); c.scale(1 - 0.02 * T.press, 1 - 0.02 * T.press); c.translate(-cx, -cy); }
// the bottom strip before the pull: a second piece of sheet whose upper edge stands a hair open on the colour
// `y`, `e`, `x0`: the strip on its way up to the shelf carries this edge with it, and its lower lip becomes the band's (person)
function slot(c, L, pal, k, y = L.strip, e = (x) => fibre(x, 999) * 0.8, x0 = -2) {
  const W = L.w, x1 = x0 + Math.ceil((W + 2 - x0) / 3) * 3; c.fillStyle = pal.colour; c.beginPath(); c.moveTo(x0, y); for (let x = x0; x <= x1; x += 3) c.lineTo(x, y - (3.2 + fibre(x, 91) * 0.9) * k); c.lineTo(x1, y + 1); for (let x = x1; x >= x0; x -= 3) c.lineTo(x, y + e(x)); c.closePath(); c.fill();
  c.strokeStyle = pal.white; c.lineWidth = 1.8; c.beginPath(); for (let x = x0; x <= x1; x += 3) c.lineTo(x, y + e(x)); c.stroke();
}
// the same edge once the page is whole again: two sheets meeting, nothing between them
function seam(c, L, pal) { const y = L.strip; c.strokeStyle = pal.white; c.lineWidth = 1.6; c.beginPath(); for (let x = -2; x <= L.w + 2; x += 3) c.lineTo(x, y + fibre(x, 999) * 0.8); c.stroke(); }
// a note that asked nothing, pulled: the end of its tape lifts off the sheet, a little of its colour shows under it, and on
// the pluck it lies back
function lifted(c, f, pal, p) {
  let r = null; for (let i = 0; i < f.count; i++) if (f.runs[i].part === "page") r = f.runs[i]; if (!r) return;
  const k = clamp(p.hold * 1.4), from = Math.max(r.from, r.to - 150); shape(c, f, { from, to: r.to }, pal.colour, clamp(k * 3), 0.4 + 1.2 * k, 0.5, 2 + 4.5 * k, 1); shape(c, f, { from, to: r.to }, pal.white, clamp(k * 3), 0.5, 0.2, 0.8, 0.8);
}

// Her questions, each on the island of sheet it was left on: the same tape, the same cut, as on the page. Left behind by
// the tear where they lay; then down into the band, one to a row, at hand size.
function islands(c, f, p, pal, L, life) {
  const Q = L.queue, live = new Set(); chase = Infinity;
  for (let i = 0; i < f.count; i++) {
    const r = f.runs[i]; if (r.part !== "ask") continue; const a = p.asks.find((q) => q.id === r.piece); if (!a || !(a.left || a.fall > 0)) continue;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let j = r.from; j < r.to; j++) { const x = f.x[j], y = f.y[j]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const k = a.fall, pad = mix(7, Q.inset, k), h = Math.max(mix(24, Q.h, k), Math.min(y1 - y0, 60) + 12), rect = { x: x0 - pad - 2 * k, y: (y0 + y1) / 2 - h / 2, w: x1 - x0 + 2 * pad + 2 * k, h };
    isles.set(a.id, rect); live.add(a.id); if (k < 0.97 && life.landed) chase = Math.min(chase, rect.y - 12);
    const al = a.grow * (1 - smooth(Math.max(a.home, a.tuck ?? 0) * 2.5)), mark = al * (1 - smooth(a.open * 6)); if (al <= 0.004) continue;
    if (a.open <= 0.002) slip(c, rect, pal, { torn: { left: true, right: true, seed: 3 + r.piece.length }, alpha: al, lift: 2.4 * k });
    tape(c, f, r, pal, mark, 0, 0.55); cut(c, f, r, pal, r.lit * mark, 0.3 * k);
  }
  for (const id of isles.keys()) if (!live.has(id)) isles.delete(id);
}

// her line on the sheet, through the hand and along the bottom strip
// across a pause the thread runs in one easy line to where she picks up again: her pitch never steps where she is silent
function ease(f, r) {
  const { x, y, w } = f; let i = r.from;
  while (i < r.to) { if (w[i] > 0.12) { i++; continue; } let j = i; while (j < r.to && w[j] <= 0.12) j++; const a = Math.max(r.from, i - 9), b = Math.min(r.to - 1, j + 8);
    if (Math.abs(y[b] - y[a]) < 30 && Math.abs(x[b] - x[a]) > (b - a) * 0.8) for (let k = a + 1; k < b; k++) { const u = (k - a) / (b - a); y[k] = mix(y[a], y[b], u * u * (3 - 2 * u)); } i = j; }
}
// `shelved`: lying on a band. There a laugh is always foil if nothing of that note waits, and nothing is dimmed. `rest`: on a
// sealed slip. `parts`: only "page" (all but the kept line) or only "kept". `z`, `thread`: a line folded small (tape).
function drawLine(c, f, p, pal, L, alpha = 1, { parts = null, shelved = false, rest = false, z = 1, thread = 0.55 } = {}) {
  const asks = p.asks ?? [], after = shelved || rest ? 0 : afterK.x, dim = mix(1, 0.3, after), landed = shelved ? true : rest ? false : engine.life?.landed, more = (1 - z) * 0.4; let cords = 0;
  for (let i = 0; i < f.count; i++) {
    const r = f.runs[i]; if (parts && (parts === "kept") !== (r.part === "kept")) continue;
    if (r.part === "page" && r.kind !== GOLD) ease(f, r);
    if (r.part === "ask") { const a = asks.find((q) => q.id === r.piece); if (a && a.fall <= 0.001 && !landed) { tape(c, f, r, pal, alpha, more, 0, z); cut(c, f, r, pal, r.lit * alpha, 0, z); } continue; }
    if (r.kind === GOLD) { const on = p.gold?.[r.piece] ?? 0; gold(c, f, r, pal, alpha, on, p.glow?.[r.piece] ?? 0, (r.part === "kept" ? 0.2 + 2.4 * after * on : 0.3) * z); continue; }
    if (r.part === "kept") {
      if (r.kind === BRIGHT) { tape(c, f, r, pal, alpha * dim, 0, 0); cut(c, f, r, pal, r.lit * alpha * dim, 0.3); shape(c, f, r, pal.colour, 0.45 * (1 - r.lit) * alpha * dim, 0.8); continue; }
      tape(c, f, r, pal, alpha * dim); if (r.kind === KEEP) loop(c, f, r, pal, alpha * dim, r.lit); continue;
    }
    if (r.part === "cord") { ribbon(c, f, r, pal, alpha * r.lit, cords++ ? 0 : smooth(p.t * 30) * r.lit * r.lit); continue; }
    tape(c, f, r, pal, alpha, more, thread * z, z);
  }
}
// a Keep on the kept line: a small loop of tape. Kept, it is cream and stands out; not yet, it is the tape's own colour
function loop(c, f, r, pal, alpha, on) {
  const m = (r.from + r.to) >> 1, x = f.x[m], y = f.y[m]; c.save(); c.globalAlpha *= alpha; c.lineWidth = 2.6;
  c.strokeStyle = blend(pal.tape, INK, 0.5 * on); c.beginPath(); c.ellipse(x, y - 5, 5.4, 6.4, 0, 0, 7); c.stroke();
  if (on > 0.01) { c.globalAlpha *= on; c.lineWidth = 1.6; c.strokeStyle = CREAM; c.beginPath(); c.ellipse(x, y - 5, 5.4, 6.4, 0, 0, 7); c.stroke(); } c.restore();
}
// what you kept stays readable: her words on a small slip over its mark, on the field and on the shelf
function keeps(c, layer, l, f, pal, alpha, tag, dx = 0, dy = 0) {
  const note = l.note; if (!note.kept?.length || !f) return;
  for (let i = 0; i < f.count; i++) {
    const r = f.runs[i]; if (r.part !== "kept" || r.kind !== KEEP || !note.kept.includes(r.piece)) continue; const on = r.lit * alpha, piece = note.pieces.find((q) => q.id === r.piece); if (!piece || on <= 0.01) continue;
    const m = (r.from + r.to) >> 1, el = text(`kept:${tag}${note.id}:${piece.id}`, piece.text, 0, 0, { layer, size: SMALL, weight: 560, her: true, line: 1, alpha: on }), tw = el.offsetWidth, h = Math.round(24 * big()), w = tw + 18;
    const x = clamp(f.x[m] - w + 16, 8, engine.size.w - w - 8) + dx, y = f.y[m] - 14 - h + dy;
    slip(c, { x, y, w, h }, pal, { fill: pal.white, under: pal.colour, torn: { left: true, right: true, seed: 31 }, alpha: on, lift: 2, side: 0.6 });
    text(`kept:${tag}${note.id}:${piece.id}`, piece.text, x + 9, y + h / 2, { layer, size: SMALL, weight: 560, her: true, line: 1, up: 0.5, alpha: on });
  }
}

// ---------------------------------------------------------------- the pieces, each drawn from its hand's own numbers
const flying = new Set(), flights = new Set(), landing = new Set();
// her words, in her own face, lighting as she says them. What she says about a limit is printed once, on the wall it makes
function words(q, z, L, pal) {
  const note = engine.note, r = q.open.words, v = q.carry.v, { list, ids } = herWords(note, q.piece), s = list.join(" ");
  text("words:" + q.id, s, r.x + v.dx, r.y + v.dy, { w: r.w, size: herSize(s), line: 1.18, color: CREAM, words: list, lit: ids.filter((i) => i <= q.word).length, dim: 0.62, her: true, alpha: z * (1 - 0.3 * v.near), scale: 1 - 0.06 * v.near });
}
// Every control is sheet lying on the colour, and it grows out of the island its question was left on. Answered, it leaves the
// way it was torn: its halves apart, off the screen's edges. Put down unanswered, it goes back to being its island.
// `a` is how present it is, `k` how far in.
const stand = (q) => isles.get(q.id) ?? { x: q.controls.rect.x, y: q.open.bottom - 6, w: 60, h: 4 };
const body = (q, a, k, out) => a * (out || isles.has(q.id) ? 1 : clamp(k * 6)); // grown from its island it is there from the first frame
const gone = (q, k) => (q.out && q.piece.var && engine.sentence(q.id) != null ? 1 - k : 0); // 0..1 on its way out, once answered
const pieces = {
  // one strip of sheet across the whole screen, torn down the middle: the ends are its halves
  Fork(q, a, L, pal, k) {
    const v = q.hand.v, E = q.hand.ends, c = q.controls.rect, W = L.w, out = gone(q, k), e = out ? 1 : smooth(k), det = out ? 1 : smooth((k - 0.45) / 0.55), mid = E.b.x, col = L.queue;
    const full = { x: -10, y: c.y, w: W + 20, h: c.h }, r = mixRect(stand(q), full, e), slide = out * out * (mid + 40), al = body(q, a, k, out);
    for (const end of ["a", "b"]) {
      const first = end === "a", info = q.piece.ends[end], on = Math.sqrt(clamp(v[end])), off = smooth(v[first ? "b" : "a"]), named = NAMED[info.colour], dx = first ? -slide : slide, gap = 1.7 * det, R = r.x + r.w;
      const half = first ? { x: r.x + dx, y: r.y, w: Math.min(R, mid - gap) - r.x, h: r.h } : { x: Math.max(r.x, mid + gap) + dx, y: r.y, w: R - Math.max(r.x, mid + gap), h: r.h };
      if (half.w < 1) continue;
      const torn = first ? { right: R > mid - gap || e < 0.98, left: e < 0.98, seed: 11 } : { left: true, right: e < 0.98, seed: 13 };
      slip(U, half, pal, { fill: named ? blend(pal.sheet, named[0], det) : pal.sheet, torn, alpha: al, lift: 2.6 * (1 - 0.8 * on) });
      // pressed, it floods from under the thumb: with the colour she named, or with ink
      if (on > 0.01) { U.save(); U.globalAlpha = al; tornBox(U, half, torn); U.clip(); U.fillStyle = named ? named[1] : INK; dot(U, v.x + dx, v.y, on * on * Math.hypot(half.w, half.h) * 1.05); U.fill(); U.restore(); }
      if (off > 0.01) { U.save(); U.globalAlpha = al * 0.65 * off; tornBox(U, { x: half.x - 2, y: half.y - 2, w: half.w + 4, h: half.h + 6 }, torn); U.fillStyle = pal.colour; U.fill(); U.restore(); } // the other thins to a third
      const x = L.wide ? (first ? Math.max(L.m, mid - 28 - 520) : mid + 28) : first ? Math.max(col.x, 18) : mid + 18 * big(), w = L.wide ? (first ? mid - 28 - x : Math.min(520, W - L.m - mid - 28)) : (first ? mid - 14 : Math.min(W - 18, col.x + col.w)) - x;
      text(`end:${q.id}:${end}`, info.says, x + dx, c.y + c.h / 2, { w, size: TEXT, up: 0.5, line: 1.2, align: L.wide && first ? "right" : "left", color: on > 0.5 ? CREAM : INK, alpha: flying.has(q.id) && engine.note.answers[q.piece.var] === end ? 0 : al * det * mix(1, 0.35, off) });
    }
  },
  // a rail of sheet, perforated at every stop, to the margin; her wall is sheet that was never torn, in from the screen's edge
  Slide(q, a, L, pal, k) {
    const v = q.hand.v, c = q.controls, W = L.w, out = gone(q, k), e = out ? 1 : smooth(k), det = out ? 1 : smooth((k - 0.45) / 0.55), y = v.y, H = c.flap, away = out * out * (W - c.rect.x + 60), al = body(q, a, k, out);
    const rail = mixRect(stand(q), { x: c.rect.x - 4, y: y - 7, w: c.rect.w + 8 + (L.wide ? 0 : 24), h: 14 }, e); rail.x += away;
    slip(U, rail, pal, { torn: { left: true, right: L.wide, seed: 17 }, alpha: al, lift: 2.2 });
    U.save(); U.globalAlpha = al * det; U.fillStyle = pal.deep; for (const s of v.stops) { const hour = s.value.endsWith("00") || v.stops.length < 9; box(U, { x: s.x + away - (hour ? 1.7 : 1.2), y: y - (hour ? 4 : 2.4), w: hour ? 3.4 : 2.4, h: hour ? 8 : 4.8 }, 1.2); U.fill(); } U.restore();
    // what the stops are, once, under the rail: the hours (or the days) that are open, as far apart as their words need
    { const marks = v.stops.filter((s) => s.open && (v.stops.length < 9 || s.value.endsWith("00"))), sz = TEXT; U.font = `500 ${sz}px Gothic`;
      const need = Math.max(0, ...marks.map((s) => U.measureText(s.says).width)) + 14, pitch = marks.length > 1 ? Math.abs(marks[1].x - marks[0].x) : 1e9, step = Math.max(1, Math.ceil(need / pitch));
      const faces = (d) => v.walls.filter((w) => w.dir === d).map((w) => w.rest + d * (c.r + 1)), lo = Math.max(4, ...faces(-1)) + 8, hi = Math.min(W - 4, ...faces(1)) - 8; // a word never runs under a wall's flap, or off the screen
      v.stops.forEach((s, i) => { const j = marks.indexOf(s), half = j >= 0 ? U.measureText(s.says).width / 2 : 0, on = j >= 0 && j % step === 0 && hi - lo >= 2 * half; text(`stop:${q.id}:${i}`, on ? s.says : null, clamp(s.x, lo + half, Math.max(lo + half, hi - half)) + away, y + (L.roomy ? 20 : 18), { size: sz, fixed: true, align: "center", line: 1, color: CREAM, alpha: al * det * (1 - out) * 0.62 * (1 - clamp(v.press * 1.6)) }); }); }
    for (const w of v.walls) {
      const s = wallOf(q, w).x * e * (1 - out), outer = w.dir < 0 ? -40 : W + 40, face = w.x + w.dir * (c.r + 1), edge = mix(outer, face, s), flapR = { x: Math.min(outer, edge), y: y - H / 2, w: Math.abs(edge - outer), h: H }, torn = { left: w.dir > 0, right: w.dir < 0, seed: 21 + w.n };
      if (flapR.w > 1) { slip(U, flapR, pal, { torn, alpha: al, lift: 2.6 }); if (w.hit > 0.01) { U.save(); tornBox(U, flapR, torn); U.clip(); U.fillStyle = INK; U.globalAlpha = al * 0.1 * w.hit; U.fillRect(flapR.x, flapR.y, flapR.w, flapR.h); U.restore(); } }
      const still = w.rest + w.dir * (c.r + 1), lo = L.wide ? still - 272 : 18, from = w.dir < 0 ? lo + (edge - still) : edge + 14, room = Math.max(40, w.dir < 0 ? still - 12 - lo : Math.min(W - 12, L.wide ? still + 270 : W) - still - 14), show = al * clamp(s * 2.5 - 1.5), key = `wall:${q.id}:${w.n}`;
      if (w.by === "place") { // the place's own name, and when it shuts, as a clock would show it
        const long = w.text.length > 12, [hh, mm] = w.at.split(":"); text(key, w.text, from, y - 3, { w: room, size: long ? SMALL : TEXT, weight: 600, up: 1, line: 1.12, alpha: show }); text(key + ":at", `${+hh % 12 || 12}:${mm}`, from, y + 3, { size: SMALL, weight: 400, alpha: show });
      } else {
        const span = q.piece.walls?.[w.n], own = span?.from != null ? engine.note.words.slice(span.from, span.to + 1).map((x, i) => ({ t: x.t, i: span.from + i, kind: x.kind })).filter((x) => x.kind !== "sound") : null, list = own ? own.map((x) => x.t) : w.text.split(" "); if (list[0]) list[0] = list[0][0].toUpperCase() + list[0].slice(1);
        // said in the same breath as the question, it is dim until she reaches it; said somewhere else, it stands at full strength
        const withIt = own && span.from > q.piece.to && span.to <= q.last, lit = q.wallSaid === w.n || !withIt ? list.length : own.filter((x) => x.i <= q.word).length;
        text(key, list.join(" "), from, y, { w: room, size: TEXT, up: 0.5, line: 1.12, her: true, words: list, lit, dim: 0.62, alpha: show });
      }
    }
    // the tab: sheet again, standing across the rail. Pressed, it grows taller than the thumb that hides it
    const kick = q.hand.kick?.x ?? 0, side = v.x < (v.x0 + v.x1) / 2 ? 1 : -1, tx = v.x - kick + (kick * side > 0 ? kick : 0) + away, tw = c.r * 2, th = 40 + 20 * clamp(v.press) * (1 - v.lift), ty = y + 20 - th - 34 * v.lift * e;
    if (det > 0.01) { const r = { x: tx - tw / 2, y: ty, w: tw, h: th }; slip(U, r, pal, { fill: pal.white, radius: 6, alpha: al * det, lift: 2.6 * (1 - 0.7 * clamp(v.press)) }); U.save(); U.globalAlpha = al * det; U.fillStyle = pal.deep; dot(U, tx, ty + 9, 2.6); U.fill(); U.restore(); }
    // its value above the finger, only while the finger is down
    const says = q.hand.stop >= 0 ? engine.say(q.piece.rail[q.hand.stop]) : "", half = says.length * VALUE * big() * 0.27 + 6;
    text("value:" + q.id, says, clamp(tx, 14 + half, W - 14 - half), ty - 6, { size: VALUE, weight: 700, align: "center", up: 1, line: 1, color: CREAM, alpha: al * clamp(v.press * 1.6) * (1 - v.lift) * (q.hand.held ? 1 : 0) });
    // the sentence it would send, in a place that never moves; only the value is heavy, and only while it is being chosen
    const value = v.value && q.hand.stop >= 0 ? q.piece.rail[q.hand.stop] : null, s = value ? q.piece.sentences[value] : null;
    text("says:" + q.id, s, c.says.x, c.says.y, { w: c.says.w, size: TEXT, line: 1.2, color: CREAM, bold: q.hand.held ? says : null, alpha: flying.has(q.id) ? 0 : al * det * (1 - out) });
  },
  // a tab of sheet for each name, on a short row of perforations: right is yes, left is no
  Beads(q, a, L, pal, k) {
    const v = q.hand.v, c = q.controls, W = L.w, out = gone(q, k), e = out ? 1 : smooth(k), det = out ? 1 : smooth((k - 0.45) / 0.55), al = body(q, a, k, out), th = L.wide ? 48 : 44, isle = stand(q);
    for (const b of v.beads) {
      const bx = clamp(b.x, b.left, b.right), no = clamp(-b.at), away = out * out * (W * 0.75) * (b.place < 0 ? -1 : 1);
      U.save(); U.globalAlpha = al * det * 0.55 * (1 - out); U.fillStyle = pal.sheet; for (let x = b.left - c.r + 6; x <= b.right + c.r - 6; x += 9) { dot(U, x, b.y, 1.5); U.fill(); } U.restore();
      const r = mixRect(isle, { x: bx - c.r, y: b.y - th / 2, w: c.r * 2, h: th }, e); r.x += away;
      slip(U, r, pal, { fill: pal.white, radius: 6 * e, torn: e < 0.6 ? { left: true, right: true, seed: 19 } : null, alpha: al, lift: 2.6 * (1 - 0.7 * clamp(b.press)) });
      if (no > 0.01) { U.save(); U.globalAlpha = al * 0.5 * no; U.fillStyle = pal.colour; box(U, { x: r.x - 1, y: r.y - 1, w: r.w + 3, h: r.h + 5 }, 7); U.fill(); U.restore(); }
      text(`name:${q.id}:${b.name}`, b.name, bx + away, b.y, { size: TEXT, weight: 600, align: "center", up: 0.5, line: 1, alpha: al * det * mix(1, 0.55, no) });
    }
    // one sentence under them all, rewritten as the tabs move
    const moved = v.beads.some((b) => b.place), s = moved ? soFar(q.piece, Object.fromEntries(v.beads.filter((b) => b.place).map((b) => [b.name, b.place > 0]))) : null; // a name not yet moved is not spoken for
    text("says:" + q.id, s, c.says.x, c.says.y, { w: c.says.w, size: TEXT, line: 1.2, color: CREAM, alpha: flying.has(q.id) ? 0 : al * det * (1 - out) * (v.all ? 1 : 0.6) });
  },
  // her words on a slip of the sheet, torn at both ends. It comes up off its mark on the kept line. Tapped, it goes down to lie
  // over that mark, small and still readable; left alone, it goes back into the line
  Keep(q, a, L, pal, k) {
    const v = q.carry.v, c = q.controls.rect, note = engine.note, kept = q.out && note.kept.includes(q.id), g = kept ? smooth(1 - k) : 0, e = kept ? 1 : smooth(k), f = engine.line.last;
    let mx = L.kept.x + L.kept.w / 2; for (let i = 0; i < f.count; i++) { const r = f.runs[i]; if (r.part === "kept" && r.piece === q.id) mx = f.x[(r.from + r.to) >> 1]; }
    const el = put.get(`kept:${note.id}:${q.id}`)?.el, sw = (el?.offsetWidth || 220) + 18, sh = Math.round(24 * big()), small = { x: clamp(mx - sw + 16, 8, L.w - sw - 8), y: L.kept.y - 14 - sh, w: sw, h: sh };
    const full = { x: c.x + v.dx, y: c.y + v.dy, w: c.w, h: c.h }, r = kept ? mixRect(full, small, g) : mixRect({ x: mx - 8, y: L.strip - 2, w: 16, h: 3 }, full, e), s = (1 - 0.02 * v.press) * mix(1, SMALL / HERS, g), cv = kept ? O : U;
    if (kept && g > 0.97) return;
    slip(cv, r, pal, { fill: kept ? blend(pal.sheet, pal.white, g) : pal.sheet, under: kept ? blend(pal.deep, pal.colour, g) : pal.deep, torn: { left: true, right: true, seed: 31 }, alpha: a * (kept ? 1 : clamp(k * 6)), lift: 2.6 * (1 - 0.6 * v.press) });
    const list = herWords(note, q.piece).list;
    text("keep:" + q.id, list.join(" "), r.x + mix(16 * big(), 9, g), r.y + r.h / 2, { layer: kept ? leaf : low, w: kept ? null : c.w - 32 * big(), size: HERS, line: 1.18, up: 0.5, her: true, alpha: a * (kept ? 1 - smooth(g * 4 - 3) : smooth((k - 0.45) / 0.55)), scale: s, words: list, lit: clamp(q.word - q.piece.from + 1, 0, list.length), dim: 0.62 });
  },
};
const source = { Fork: (q, v) => `end:${q.id}:${v}`, Slide: (q) => "says:" + q.id, Beads: (q) => "says:" + q.id };

// ---------------------------------------------------------------- a note with no name: one blank, where the name goes
function naming(x, y, long, rot, pal) {
  let t = put.get("naming"); if (!t) { const el = document.createElement("input"); el.maxLength = 24; el.enterKeyHint = "done"; el.autocomplete = "off"; el.spellcheck = false; el.placeholder = " "; el.setAttribute("aria-label", "Name"); el.addEventListener("keydown", (e) => e.key === "Enter" && el.blur()); el.addEventListener("blur", () => engine.name(engine.note.id, el.value)); high.append(el); put.set("naming", (t = { el, is: {} })); }
  const n = Math.round(TEXT * big()); t.seen = frame; t.is.shown = true; Object.assign(t.el.style, { display: "block", fontSize: n + "px", transform: `translate(${x.toFixed(2)}px,${(y - (44 - n) / 2).toFixed(2)}px) rotate(${rot}rad)` }); t.el.style.setProperty("--tape", blend(pal.tape, INK, 0.5)); t.el.style.setProperty("--blank", (96 * long).toFixed(1) + "px");
}

// ---------------------------------------------------------------- the shelf: a band of each person's sheet, name and kept line on one line
function shelf(S, p, k, note) {
  const { size } = engine, wide = S.wide, mine = note && k < 1 ? engine.life : null, F = p.field, ref = mine ? engine.bandOf(mine) : p.ghost && k < 1 ? p.ghost.band : null, n = Math.round(TEXT * big());
  // The shelf is one stack. A note folding into its band brings the rest in with it: what lies above rides its upper edge,
  // what lies below its lower edge.
  const ride = (y) => (!ref ? 0 : y < ref.y + ref.h / 2 ? F.y - ref.y : F.y + F.h - (ref.y + ref.h)), a0 = ref || k >= 1 ? 1 : smooth(k);
  O.save(); O.fillStyle = GROUND; O.fillRect(0, 0, size.w, size.h);
  text("earful", "Earful", S.head.x, S.head.y + ride(S.head.y), { layer: top, size: HERS, weight: 700, line: 1, alpha: a0 });
  engine.notes.forEach((l, i) => {
    const b = S.bands[engine.thrown && i >= engine.thrown.i ? i + 1 : i]; let sp = bandsY.get(l.note.id); if (!sp) bandsY.set(l.note.id, (sp = new Spring(b.y, how({ d: 0.52, b: 0 })))); jumpy ? sp.jump(b.y) : sp.go(b.y);
    if (l === mine) return; // a note on its way here is still its own sheet (paint, person)
    const pal = paper(l.note), T = engine.tossOf(l) ?? { dx: 0, dy: 0, turn: 0, press: 0 }, heard = !l.sealed && l.line, dy = sp.x - b.y + ride(b.y), dx = heard || !l.line ? T.dx : 0, picked = engine.picked === i;
    O.save(); O.globalAlpha = a0; O.translate(0, dy);
    band(O, b, pal, 1, dx, picked ? 8 : 4); // the sheet lies on its colour
    if (l.sealed) { // not heard yet: a sealed slip of the same sheet beside the name, three rows of its line showing
      const r = b.bubble; O.save(); toss(O, r, T, 1); slip(O, r, pal, { fill: pal.white, under: pal.colour, torn: { left: true, right: true, top: true, bottom: true, seed: 41 }, lift: 4, side: 0.8 });
      if (l.line) { const box = rowsIn(l.lay, r), z = slimIn(l.lay, box), q = { ...engine.slipPose(l), squash: box, thin: z }, f = l.line.frame(q); O.save(); O.beginPath(); O.rect(r.x, r.y + 4, r.w, r.h - 9); O.clip(); drawLine(O, f, q, pal, l.lay, 1, { rest: true, z, thread: 0 }); O.restore(); }
      O.restore(); text("long:" + l.note.id, l.note.duration ? engine.clock(l.note.duration) : "", r.x + r.w - (wide ? 22 : 12) + T.dx, r.y + r.h / 2 + dy + T.dy, { layer: top, size: SMALL, weight: 700, align: "right", up: 0.5, line: 1, alpha: a0, rot: T.turn });
    } else if (heard) {
      const q = engine.shelfPose(l), f = l.line.frame(q); O.save(); O.translate(dx, 0); drawLine(O, f, q, pal, l.lay, 1, { shelved: true }); keeps(O, top, l, f, pal, a0, "s:", dx, dy); O.restore();
      if (engine.voice.saying && engine.voice.note === l.note) { const at = l.line.where(engine.voice.second, "kept"); if (at) { O.fillStyle = INK; dot(O, at.x + dx, at.y, 5.4); O.fill(); O.fillStyle = pal.sheet; dot(O, at.x + dx, at.y, 2); O.fill(); } }
    }
    O.restore();
    text("who:" + l.note.id, l.note.person.name ?? "", S.m + T.dx, b.line.y - n / 2 + dy, { layer: top, size: TEXT, weight: 600, line: 1, alpha: a0 });
  });
  for (const id of bandsY.keys()) if (!engine.notes.some((l) => l.note.id === id)) bandsY.delete(id);
  // a note just thrown: the place it lay stays open for a while, and a touch there brings it back
  if (p.ghost) recess(O, { x: -6, y: p.ghost.band.y + 3 + (ref === p.ghost.band ? 0 : ride(p.ghost.band.y)), w: size.w + 12, h: p.ghost.band.h - 6 }, a0 * (ref === p.ghost.band ? smooth(k * 1.5) : 1), p.ghost.press, 53);
  // the empty packet: a hole torn in the ground. Hold it and talk
  const e = S.empty, v = p.empty ?? { press: 0, held: 0, shake: 0 }, g = 8 * v.held, ey = ride(e.y);
  recess(O, { x: e.x + v.shake - g, y: e.y - g / 2 + ey, w: e.w + 2 * g, h: e.h + g }, a0, v.press + v.held);
  // while it listens, what it hears is laid in it as a line, with its length where a packet's stands
  const tr = v.trace, live = tr && tr.length > 3 ? clamp(v.held * 2) : 0;
  if (live > 0.01) {
    const x0 = e.x - g + 20, x1 = e.x + e.w + g - (wide ? 84 : 66), cy = e.y + e.h / 2 + ey, T = tr[tr.length - 2], pps = Math.min(18 * (wide ? 1.5 : 1), (x1 - x0) / Math.max(T, 0.01)), half = (i) => 1.1 + tr[i + 1] * e.h * 0.24;
    O.globalAlpha = a0 * live; O.fillStyle = INK; O.beginPath(); O.moveTo(x0, cy);
    for (let i = 0; i < tr.length; i += 2) O.lineTo(x0 + tr[i] * pps, cy - half(i)); for (let i = tr.length - 2; i >= 0; i -= 2) O.lineTo(x0 + tr[i] * pps, cy + half(i)); O.closePath(); O.fill(); O.globalAlpha = 1;
  }
  O.restore();
  text("ask:long", live > 0.01 ? engine.clock(v.time ?? 0) : null, e.x + e.w + g - (wide ? 22 : 14), e.y + e.h / 2 + ey, { layer: top, size: SMALL, weight: 700, align: "right", up: 0.5, line: 1, alpha: a0 * live });
  text("ask", "Hold and ask", e.x + e.w / 2 + v.shake, e.y + e.h / 2 + ey, { layer: top, size: TEXT, weight: 600, align: "center", up: 0.5, line: 1, alpha: a0 * (1 - 0.3 * v.press) * (1 - live) });
}

// ---------------------------------------------------------------- the same letters, from the end you chose to the page
function travel({ piece, sentence, before, panel }) {
  if (reduced) { paint(); put.get("row:" + piece.id)?.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: "ease-out" }); return; }
  if (!panel) return; const from = put.get(source[piece.type](panel, engine.note.answers[piece.var]))?.el, was = put.get("row:" + piece.id)?.el, stand = from && from.style.display !== "none" ? read(from, stage) : []; if (!stand.length) return;
  const old = before && was && was.style.display !== "none" ? read(was, stage) : null;
  flying.add(piece.id); if (engine.pose.send.show < 0.05) sendUp.jump(0); paint(); const row = put.get("row:" + piece.id)?.el; if (!row || row.style.display === "none") { flying.delete(piece.id); return; }
  const end = fly({ from: old ?? stand, to: read(row, stage), layer: high, time, set: (el) => { el.style.fontWeight = 500; el.style.color = old ? INK : CREAM; el.style.lineHeight = "normal"; el.style.fontFamily = "Gothic"; el.style.letterSpacing = "0"; flights.add(el); }, done: () => { landing.delete(end); flying.delete(piece.id); time.wake(); } }); landing.add(end);
}
