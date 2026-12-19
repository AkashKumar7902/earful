// A sealed sheet. Her voice is the tape it tears along. Under the sheet lies one colour, and the colour means one thing:
// she is still waiting there. Pulling takes the talk away and the sheet falls back, leaving one band of colour above the
// bottom strip. In it stand her questions, each on the island of sheet it was left on. Every answer is written on the page
// in ink and closes the band by a row, until the page is whole again and is the reply.
// Two canvases with her words between them: the colour and what lies on it below, the sheet and what is written on it above.
// start(stage, { bring }) makes the engine, draws every frame it asks for, and hands the engine back to the page.
import { createEngine } from "../engine/engine.js";
import { trace, handOf, BRIGHT, GOLD, KEEP } from "../engine/line.js";
import { clamp, mix, smooth, Spring } from "../engine/motion.js";
import { read, fly } from "../engine/letters.js";
import { BLANK } from "../../contract/library.ts";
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
let stage, under, over, low, leaf, high, top, U, O, probe, BASE, ruler, says, engine, time, how, reduced, flap, afterK, whole, small, away;
// a stage lying turned (a phone on its side, engine.attach) has its top at the screen's left or right edge
const safe = () => { const s = getComputedStyle(probe), t = +(stage.dataset.turn || 0), px = (k) => parseFloat(s[k]) || 0; return { safeTop: px(t < 0 ? "paddingLeft" : t > 0 ? "paddingRight" : "paddingTop"), safeBottom: px(t < 0 ? "paddingRight" : t > 0 ? "paddingLeft" : "paddingBottom") }; };
let started = null;
export function start(el, hooks = {}) { return (started ??= begin(el, hooks)); }
async function begin(el, { bring = null } = {}) {
  stage = el; [under, over] = ["#under", "#over"].map((s) => el.querySelector(s)); [low, leaf, high, top] = ["#low", "#page", "#high", "#top"].map((s) => el.querySelector(s));
  if (!leaf) { leaf = document.createElement("div"); leaf.id = "page"; leaf.className = "type"; high.before(leaf); } // what is written on the page: over the sheet's canvas, under her name
  U = under.getContext("2d"); O = over.getContext("2d");
  probe = document.createElement("i"); probe.style.cssText = "position:absolute;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)"; stage.append(probe);
  await Promise.all([document.fonts.load("600 20px Gothic"), document.fonts.load("italic 500 20px Hers")]);
  // where a letter's baseline sits in a line as tall as its size, so her name can stand on the number's line
  BASE = (() => { U.font = "700 100px Gothic"; const m = U.measureText("0"), a = (m.fontBoundingBoxAscent ?? 80) / 100, d = (m.fontBoundingBoxDescent ?? 20) / 100; return 0.5 + (a - d) / 2; })();
  // her words are measured at the weight they are drawn in (text sets its own: 500), so a band is as tall as what stands in it
  ruler = document.createElement("div"); ruler.className = "her"; ruler.style.visibility = "hidden"; ruler.style.whiteSpace = "normal"; ruler.style.lineHeight = 1.18; ruler.style.fontWeight = 500; low.append(ruler);
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  says = document.createElement("div"); says.style.visibility = "hidden"; says.style.whiteSpace = "normal"; says.style.lineHeight = 1.2; says.style.fontWeight = 500; low.append(says);
  engine = createEngine({ safe, measure, tall, word, wait: waitRow, still: () => Math.abs(flap.x - flap.to) < 2.5, where: () => ({ ...spots, name: nameSpot }), reduced, bring });
  time = engine.time; how = (h) => (reduced ? { d: 0.15, b: 0 } : h);
  install(engine);
  // My own motion runs on the engine's clock, never in the drawing, so it is stepped with everything else.
  flap = new Spring(0, how({ d: 0.44, b: 0 })); afterK = new Spring(0, how({ d: 0.4, b: 0 })); whole = new Spring(0, how({ d: 0.45, b: 0 })); small = new Spring(0, how({ d: 0.3, b: 0 })); away = new Spring(0, how({ d: 0.45, b: 0 }));
  for (const e of ["answer", "keep", "aside", "back"]) engine.on(e, () => { heldUntil = time.now + 0.62; });
  engine.on("bare", () => { heldUntil = 0; }); // no room for the next question and the reply together: the sheet comes down first
  time.run(step);
  engine.on("answer", travel); engine.on("keep", keepDown);
  engine.on("land", ({ id }) => { const l = engine.life; if (l?.note.id === id && num.shown) num.move = reduced ? { from: num.shown, at: 0, long: 0.15, turn: true } : turn(num.shown, rows(l)); });
  engine.on("sent", () => { flying.clear(); lifted.clear(); });
  engine.on("shelf", () => { for (const end of [...landing]) end(); }); // letters still in the air land at once: the sheet is going
  // with motion reduced, a change of view is a short fade of the whole stage and nothing travels
  if (reduced) for (const e of ["shelf", "note", "thrown"]) engine.on(e, () => stage.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 150, easing: "ease-out" }));
  time.draw(paint); engine.attach(stage); stage.focus({ preventScroll: true }); paint();
  return engine;
}

// Four sizes, and one more for the value under a pressed thumb. A wide window sets them all a third larger.
const SMALL = 16, TEXT = 20, HERS = 25, VALUE = 30, WIDE = 1.34;
// her words on the colour before she has said them: cream at three quarters, still easy to read on the darkest field and
// plainly quieter than the ones she has said
const UNSAID = 0.76;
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
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const heights = new Map();
function measure(piece, w, wide, note) {
  const s = herWords(note, piece).list.join(" "), size = Math.round(herSize(s) * (wide ? WIDE : 1)), key = `${s}|${w}|${size}`;
  if (!heights.has(key)) { ruler.style.width = w + "px"; ruler.style.fontSize = size + "px"; ruler.textContent = s; heights.set(key, ruler.offsetHeight); ruler.textContent = ""; } return heights.get(key);
}

// the height one of your sentences takes at a width, as an end sets it
function tall(s, w, wide) {
  const size = Math.round(TEXT * (wide ? WIDE : 1)), key = `says|${s}|${w}|${size}`;
  if (!heights.has(key)) { says.style.width = w + "px"; says.style.fontSize = size + "px"; says.textContent = s; heights.set(key, says.offsetHeight); says.textContent = ""; } return heights.get(key);
}

// how wide her words run on one line, at a size
function herWide(s, size) {
  const key = `her|${s}|${size}`;
  if (!heights.has(key)) { ruler.style.width = "auto"; ruler.style.whiteSpace = "pre"; ruler.style.fontSize = size + "px"; ruler.textContent = s; heights.set(key, ruler.offsetWidth); ruler.textContent = ""; ruler.style.whiteSpace = "normal"; } return heights.get(key);
}
// A row that waits: her voice on a slip, at hand size, and beside it her question, all of it. The slips of one note are
// drawn at one scale (px of slip for a second of her): the largest, up to a hand's, at which every question stands whole
// on one line beside its own slip. A question too long for a line beside a slip at any scale worth drawing (LEAST px a
// second) is set in even lines, as few as leave its slip a stub of her voice (STUB), and its row is as tall as they need.
// (engine: layout's queue.row, through `wait`.) h: the row; hand: its slip's scale; room, lines, wide: her words beside it.
const waitings = new Map(), WAIT_LINE = 1.25;
function waitRow(piece, Q, wide, note) {
  const key = `${note.id}|${Q.w}|${Q.pitch}|${wide}|${note.pieces.map((p) => p.id).join()}`; let rows = waitings.get(note.id);
  if (!rows || rows.key !== key) {
    const size = Math.round(SMALL * (wide ? WIDE : 1)), G = 2 * Q.inset + 2 + Q.gap, LEAST = wide ? 54 : 40, STUB = wide ? 64 : 48, hand0 = handOf(note.pieces, Q, wide);
    const list = note.pieces.filter((p) => p.var && p.voice).map((p) => { const str = herWords(note, p).list.join(" "); return { p, str, long: p.voice[1] - p.voice[0] + 0.1, one: herWide(str, size) + 1 }; });
    let hand = hand0; for (const x of list) { const fits = (Q.w - G - x.one) / x.long; if (fits >= LEAST) hand = Math.min(hand, fits); }
    rows = new Map(); rows.key = key;
    for (const x of list) {
      let slip = x.long * hand, lines = 1, room = Q.w - G - slip;
      if (x.one > room) { // more than a line: as few as leave the slip its stub
        const stub = Math.min(slip, STUB); let left = stub;
        for (lines = 2; lines < 6; lines++) { const need = widthIn(x.str, size, lines, x.one); if (Q.w - G - need >= stub) { left = Q.w - G - need; break; } }
        slip = Math.min(slip, left); room = Math.floor(Q.w - G - slip); lines = linesIn(x.str, room, size);
      }
      rows.set(x.p.id, { h: lines > 1 ? Math.max(Q.pitch, Math.ceil(lines * size * WAIT_LINE) + 14) : Q.pitch, hand: slip / x.long, lines, room, wide: lines > 1 ? room : x.one, size });
    }
    waitings.set(note.id, rows);
  }
  return rows.get(piece.id) ?? null;
}
// how many lines her words take at a width, and the least width at which they take no more than `n`
function linesIn(s, w, size) {
  const key = `herlines|${s}|${w}|${size}`;
  if (!heights.has(key)) { ruler.style.width = w + "px"; ruler.style.fontSize = size + "px"; ruler.style.lineHeight = WAIT_LINE; ruler.textContent = s; heights.set(key, Math.max(1, Math.round(ruler.offsetHeight / (size * WAIT_LINE)))); ruler.textContent = ""; ruler.style.lineHeight = 1.18; } return heights.get(key);
}
function widthIn(s, size, n, one) { let lo = Math.floor(one / n), hi = Math.ceil(one); while (hi - lo > 2) { const mid = (lo + hi) >> 1; if (linesIn(s, mid, size) <= n) hi = mid; else lo = mid; } return hi; }
// how wide a tag's word is set (a day's name on a Slide's strip)
function word(s, wide) { U.font = `600 ${Math.round(TEXT * (wide ? WIDE : 1))}px Gothic`; return U.measureText(s).width; }
// how wide one of your sentences runs on one line, at a size
function wideOf(s, size) {
  const key = `wide|${s}|${size}`;
  if (!heights.has(key)) { says.style.width = "auto"; says.style.whiteSpace = "pre"; says.style.fontSize = size + "px"; says.textContent = s; heights.set(key, says.offsetWidth); says.textContent = ""; says.style.whiteSpace = "normal"; } return heights.get(key);
}
// A strip's draft, as a share of its full size: 1, or what sets the longest of its wordings on one line of width `w`, down
// to six sevenths. Each wording is measured as it is set at its widest: its value heavy, as it is under a thumb, and the
// draft with its blank (earful.css: 2em and its margins).
const drafts = new Map();
function draftFit(piece, tagList, w) {
  const size = Math.round(TEXT * big()), key = `${piece.id}|${w}|${size}|${tagList.length}|${piece.says}`; if (drafts.has(key)) return drafts.get(key);
  const heavy = (s) => { if (!s) return 0; U.font = `700 ${size}px Gothic`; const b = U.measureText(s).width; U.font = `500 ${size}px Gothic`; return b - U.measureText(s).width; };
  const one = Math.max(wideOf((piece.says ?? "").replace(BLANK, ""), size) + 2.2 * size, ...tagList.map((t) => wideOf(piece.sentences?.[t.value] ?? "", size) + heavy(t.says))) + 1, z = one > w && w / one >= 6 / 7 ? w / one : 1;
  drafts.set(key, z); return z;
}
// The reply's size, as a share of its full size. A sentence that would run a word or so past the margin is not broken for
// that: the whole reply is set a little smaller (by a seventh at most), and its measure is that much wider.
// And the whole reply has to stand between her name and Send, clear of the band's torn edge (`peak`: how far that edge
// stands above its own line): on a screen too low for it at full size it is set smaller, and so runs wider, until it does.
function replyFit(L, list, peak) {
  const size = Math.round(HERS * (L.wide ? WIDE : 1)), gap = 16 * (L.wide ? WIDE : 1), room = sendRect(L).y - L.queue.pad - 8 - peak - 2 - L.column.y, W = L.column.w;
  const near = (z) => { let k = z; for (const s of list) { const r = W / (wideOf(s, size) + 2); if (r < z && r >= 0.86 * z && r < k) k = r; } return k; };
  const tall = (z) => { const w = Math.floor(W / z); let h = (list.length - 1) * gap; for (const s of list) h += lines(s, w, size, 1.22); return h * z; };
  let z = near(1); while (z > 0.62 && tall(z) > room) z = near(z * 0.97);
  return z;
}
// While you answer the reply is set small: four fifths of what it will be. A sentence that would still break there sets it
// smaller, down to the small size and no further, so it runs as one line while the questions are open.
function replySmall(L, list, fit) {
  const size = Math.round(HERS * (L.wide ? WIDE : 1)), W = L.column.w, least = SMALL / HERS; let z = 0.8 * fit;
  for (const s of list) { const r = W / (wideOf(s, size) + 2); if (r < z && r >= least) z = r; }
  return z;
}
// the height a sentence takes at a width, a size and a leading
function lines(s, w, size, line) {
  const key = `lines|${s}|${w}|${size}|${line}`;
  if (!heights.has(key)) { says.style.width = w + "px"; says.style.fontSize = size + "px"; says.style.lineHeight = line; says.textContent = s; heights.set(key, says.offsetHeight); says.textContent = ""; says.style.lineHeight = 1.2; } return heights.get(key);
}

let spots = { rows: [], send: null, kept: [] }, nameSpot = null, keptSpots = []; // where the reply's rows, Send, the kept slips and her name were last drawn, for the engine's touch
const rowsY = new Map(), bandsY = new Map(), isles = new Map(), tags = new Map();
let seen = null, heldTop = null, heldUntil = 0, chase = Infinity;
// The top of the band of colour: over the open piece, or over the queue when nothing is open. Between an answer and the next
// question it keeps its room, so the sheet's edge comes down once a row and never goes up and down.
function bandTop(l) {
  const L = l.lay, Q = L.queue, q = l.panel, n = l.queued().length, rows = l.rowsTall();
  if (q) return (heldTop = Math.max(q.open.top, L.flap + (sheets.get(l.note.id)?.peak ?? 0) - 6)); // its torn edge never reaches up into her name's row
  if (l.ahead) return (heldTop = Math.max(l.ahead.top, L.flap + (sheets.get(l.note.id)?.peak ?? 0) - 6)); // just landed: where her first question's band will begin
  // (never over a sentence just written: the edge goes on down to clear it)
  if (heldTop != null && time.now < heldUntil && l.order().length) return Math.min(Math.max(heldTop, spots.reply ? spots.reply.bottom + spots.reply.edge : 0), n ? L.strip - 2 * Q.pad - rows : L.strip - Q.pad);
  heldTop = null; if (l.sending) return Math.min(sendRect(L).y - Q.pad - 8, n ? L.strip - 2 * Q.pad - rows : 1e9); // the reply is whole: the band is Send
  return n ? L.strip - 2 * Q.pad - rows : L.strip + Math.max(12, (sheets.get(l.note.id)?.peak ?? 0) + 6); // gone: past the strip by more than the torn edge's highest point
}
// The number is a time while she talks and, once the tear has landed, how many of her questions are still open. It is one
// string, at rest and on the move. As the tear lands the time falls away whole (FALL): all its figures together, so
// what is left of it on the way down is still that time, fainter, and never a figure or two of it that could be read as
// the count. Then her waiting questions are counted where its last figure stood, from the top row down: 1 as the
// first row's words are written beside it, 2 with the second, up to as many as wait (turn). It is seen to count them, so
// a 4 after 3:55 is not her time rounded. An answer drops the old count out and the new one in, a short way (TICK).
// One reading is gone before the next is seen. Nothing bounces; with motion reduced both are a plain cross-fade and the
// rows' words are there at once. A note found already pulled (a reload, a sheet opened from the shelf) shows its count
// at once.
// At 0 the number has no more to say. It stands at its full size until it has been seen (SEEN): only then does the reply
// grow and the 0 come down beside her name, and it goes (away) once the reply is whole and it has stood STAND in all. It
// is back only when something asks again, so a sentence touched to change it brings no 0 back.
const TICK = 0.3, FALL = 0.225, STEP = 0.08, COME = 0.12, STAND = 1.2, SEEN = 0.8, num = { count: null, shown: "", move: null, stood: STAND };
// from the time to the count: `gone` when the time has fallen away, then a row is counted every `step`
function turn(from, ids) { const gone = FALL, step = ids.length > 1 ? Math.min(STEP, 0.24 / (ids.length - 1)) : 0; return { from, at: 0, turn: true, ids, gone, step, long: gone + Math.max(0, ids.length - 1) * step + COME }; }
// her waiting questions as the landing counts them, top row first
const rows = (l) => { const ids = l.waiting().map((a) => a.id), n = l.asking(); return ids.length === n ? ids : Array.from({ length: n }, (_, i) => "#" + i); };
// how far a waiting row's words are written: with the count that counts it
const counted = (id) => { const m = num.move, i = m?.ids ? m.ids.indexOf(id) : -1; return i < 0 ? 1 : smooth((m.at - m.gone - i * m.step) / COME); };
function tally(l) {
  const c = l.landed ? l.asking() : null; if (c === num.count) return;
  if (c != null && num.count != null) { num.move = { from: String(num.count), at: 0, long: reduced ? 0.15 : TICK, turn: false }; num.stood = 0; } else if (!num.move) away.jump(c === 0 && l.text ? 1 : 0); // found already pulled
  num.count = c;
}
function step(dt) {
  const l = engine.life; let busy = false; if (l !== seen) { seen = l; rowsY.clear(); isles.clear(); heldTop = null; chase = Infinity; small.jump(0); num.count = l?.landed ? l.asking() : null; num.move = null; num.stood = STAND; away.jump(num.count === 0 && l.text ? 1 : 0); if (l) flap.jump(l.landed ? bandTop(l) : l.lay.flap); afterK.jump(l?.after ? 1 : 0); whole.jump(l && engine.pose.send.clear > 0.5 ? 1 : 0); }
  if (l) { if (l.landed) flap.go(Math.min(bandTop(l), chase)); else flap.jump(l.lay.flap); busy = flap.tick(dt) || busy; busy = afterK.go(l.after ? 1 : 0).tick(dt) || busy; busy = whole.go(l.sendC.to && !flying.size && !(num.count === 0 && num.stood < SEEN) ? 1 : 0).tick(dt) || busy; busy = small.tick(dt) || busy; }
  if (l) { tally(l); if (num.count !== 0) away.go(0); else { if (num.stood < STAND) { num.stood += dt; busy = true; } if (whole.to === 1 && num.stood >= STAND) away.go(1); } busy = away.tick(dt) || busy; }
  // each row counted is heard as its figure is set down: one soft tick, a little higher each time. Nothing on the way down.
  if (num.move) { const m = num.move, was = m.at; m.at += dt; if (m.ids && !reduced) m.ids.forEach((_, i) => { const t = m.gone + i * m.step; if (was < t && m.at >= t) engine.voice.count(i); }); if (m.at >= m.long) num.move = null; busy = true; }
  for (const [, s] of rowsY) busy = s.tick(dt) || busy; for (const [, s] of bandsY) busy = s.tick(dt) || busy; for (const [, s] of tags) busy = s.tick(dt) || busy;
  return busy;
}

// ---------------------------------------------------------------- words: asked for by name each frame, kept between frames
const put = new Map(); let frame = 0;
const big = () => (engine.layout?.wide || (!engine.layout && engine.shelf?.wide) ? WIDE : 1);
function text(key, string, x, y, { layer = low, w = null, size = TEXT, weight = 500, align = "left", alpha = 1, color = INK, scale = 1, line = 1.2, words = null, lit = 0, dim = 0.6, up = 0, rot = 0, her = false, fixed = false, bold = false, value = null, one = false, blank = false, wrap = null, tie = false } = {}) {
  let t = put.get(key); if (!t) { const el = document.createElement("div"); if (her) el.className = "her"; layer.append(el); put.set(key, (t = { el, is: {} })); } t.seen = frame; const { el, is } = t, set = (k, v, f) => { if (is[k] !== v) { is[k] = v; f(v); } };
  // A line with a blank in it is never balanced. The first time Safari 18 (macOS 15, an iPhone on iOS 18) lays out a
  // balanced block, it measures the line without the width of an inline-block in it, which the blank is, and holds the
  // line to that: the last piece that may go to a new line does, though all of it fits ("I'll be at Tong on Saturday /
  // at ____."), and nothing lays it out again. Greedy lines are not measured that way. Chrome does not do it, nor does
  // newer WebKit: it shows only in Safari 18's own, and only on a block's first layout.
  if (blank) wrap ??= "auto";
  // `tie`: the last two words of a sentence of four or more stay on one line
  const knit = (s) => (tie && string.split(" ").length > 3 ? s.replace(/ (\S+)$/, "\u00a0$1") : s);
  if (alpha <= 0.004 || string == null || string === "") { set("shown", false, () => (el.style.display = "none")); return el; } set("shown", true, () => (el.style.display = "block"));
  set("string", string + "|" + (value ?? "") + (bold ? "|bold" : ""), () => {
    el.textContent = ""; is.lit = null;
    if (words) words.forEach((q, i) => { const s = document.createElement("span"); s.textContent = q; el.append(s, tie && words.length > 3 && i === words.length - 2 ? "\u00a0" : " "); });
    // Where the answer stands in its sentence: a blank while it is open (a rule about a word wide, in the sentence's own ink),
    // the value once a tag is under the thumb or chosen (`value`; heavy with `bold`). Either way it is one piece with the
    // word before it and its full stop, and never broken: "at ____." and "at half past four." go to a new line whole.
    else if ((blank && string.includes(BLANK)) || whereIs(string, value) >= 0) {
      const open = whereIs(string, value) < 0, what = open ? BLANK : value, i = open ? string.indexOf(BLANK) : whereIs(string, value), rest = string.slice(i + what.length), stop = /^\S*/.exec(rest)[0], head = string.slice(0, i), before = /\S*\s*$/.exec(head)[0];
      const it = document.createElement(open ? "i" : bold ? "b" : "span"), hold = document.createElement("span"); if (open) it.className = "blank"; else it.textContent = value; hold.style.whiteSpace = "nowrap";
      hold.append(before, it, stop); el.append(head.slice(0, head.length - before.length), hold, knit(rest.slice(stop.length)));
    }
    else el.textContent = knit(string);
  });
  if (words) set("lit", lit + "/" + dim, () => [...el.children].forEach((s, i) => (s.style.opacity = i < lit ? 1 : dim)));
  size = Math.round(size * (fixed ? 1 : big())); set("font", `${weight} ${size}px/${line}`, () => { el.style.fontSize = size + "px"; el.style.fontWeight = weight; el.style.lineHeight = line; });
  // `one`: a single line in that width, ending in an ellipsis where its room does
  set("w", w + (one ? "|1" : ""), () => { el.style.width = w == null ? "auto" : w + "px"; el.style.whiteSpace = w == null ? "pre" : one ? "nowrap" : "normal"; el.style.overflow = one ? "hidden" : ""; el.style.textOverflow = one ? "ellipsis" : ""; }); set("align", align, (v) => (el.style.textAlign = v)); set("color", color, (v) => (el.style.color = v)); set("wrap", wrap, (v) => (el.style.textWrapStyle = v ?? "")); // only how its lines break: never whether they may (white-space, above)
  const sx = w == null ? (align === "right" ? "-100%" : align === "center" ? "-50%" : "0") : "0", sy = up === 1 ? "-100%" : up === 0.5 ? "-50%" : "0";
  set("at", `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${rot.toFixed(4)}rad) scale(${scale.toFixed(4)}) translate(${sx},${sy})`, (v) => (el.style.transform = v)); set("alpha", alpha.toFixed(3), (v) => (el.style.opacity = v)); return el;
}
// where a value stands in its sentence as words of its own ("one" is not found in "Tong"), or -1
const whereIs = (s, v) => { if (!v) return -1; const L = /\p{L}/u; for (let i = s.indexOf(v); i >= 0; i = s.indexOf(v, i + 1)) if (!L.test(s[i - 1] ?? "") && !L.test(s[i + v.length] ?? "")) return i; return -1; };
const sweep = () => { for (const [, t] of put) if (t.seen !== frame && t.is.shown !== false) { t.is.shown = false; t.el.style.display = "none"; } };

// The number, at rest or on its way from one reading to the next (step). Everything goes down, as the sheet does: what
// leaves falls from its place, slowly at first, and thins; what comes is set down into it from a little above and stops.
function figures(now, x, y, o) {
  tally(engine.life); const m = num.move; num.shown = now; if (!m || m.from === now || !now) return text("number", now, x, y, o);
  const N = o.size, A = o.alpha ?? 1, u = m.at, out = (q) => ({ dy: 0.3 * N * q * q, a: (1 - q) ** 1.3 }), into = (q) => ({ dy: -0.3 * N * (1 - q) ** 3, a: clamp(q * 2.4) });
  if (reduced) { const q = clamp(u / m.long); text("number:was", m.from, x, y, { ...o, alpha: A * (1 - q) }); return text("number", now, x, y, { ...o, alpha: A * q }); }
  // What leaves is gone before what comes is seen: two figures never lie over one another.
  if (m.turn) { // the time, whole; then her rows are counted, one figure in the place of the one before
    if (u < m.gone) { const a = out(u / m.gone); text("number", null, x, y); return text("number:was", m.from, x, y + a.dy * o.scale, { ...o, alpha: A * a.a }); }
    const n = m.ids.length, i = m.step ? Math.min(n - 1, Math.floor((u - m.gone) / m.step)) : 0, c = into(clamp((u - m.gone - i * m.step) / COME));
    return text("number", i < n - 1 ? String(i + 1) : now, x, y + c.dy * o.scale, { ...o, alpha: A * c.a });
  }
  if (u < 0.14) { const a = out(u / 0.14); text("number", null, x, y); return text("number:was", m.from, x, y + a.dy * o.scale, { ...o, alpha: A * a.a }); }
  const c = into(clamp((u - 0.14) / (m.long - 0.14))); return text("number", now, x, y + c.dy * o.scale, { ...o, alpha: A * c.a });
}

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
function washer(c, x, y, { press = 0, alpha = 1, pal, r = 17, under = pal.colour, hole = null }) {
  if (alpha <= 0.004) return; const z = r / 17, R = r * (1 + 0.07 * press), e = 1 - 0.7 * clamp(press);
  c.save(); c.globalAlpha *= alpha;
  c.fillStyle = under; dot(c, x + 1.6 * z * e, y + 3.2 * z * e, R); c.fill(); // it lies on its own colour, like the sheet (on the colour itself, on a deeper tone)
  c.fillStyle = pal.white; dot(c, x, y, R); c.fill(); c.strokeStyle = pal.tape; c.lineWidth = 1; dot(c, x, y, R - 0.5); c.stroke();
  c.fillStyle = INK; dot(c, x, y, 5.6 * z); c.fill(); c.fillStyle = hole ?? pal.sheet; dot(c, x, y, 3.3 * z); c.fill(); // the eyelet: a ring of ink, the sheet showing through it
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
let dpr = 1, painted = 0, jumpy = false, posed = null, aim = false; // posed: this frame's pose, with what paint() has added to it. aim: the reply is laid as it will stand, not as it stands this frame (travel)
function fit() { const { size } = engine, d = Math.min(2, devicePixelRatio || 1), w = Math.round(size.w * d), h = Math.round(size.h * d); if (under.width !== w || under.height !== h) for (const c of [under, over]) { c.width = w; c.height = h; } dpr = d; }
// a layer of words shown only between two heights, and moved down with the sheet it is written on
const crop = (el, a, b, dy = 0) => { const v = a == null ? "none" : `inset(${(a - dy).toFixed(1)}px 0 ${(b + dy).toFixed(1)}px 0)`, t = dy ? `translateY(${dy.toFixed(2)}px)` : ""; if (el.crop !== v) { el.crop = v; el.style.clipPath = v; } if (el.moved !== t) { el.moved = t; el.style.transform = t; } };
function paint() {
  if (!engine.synced) { fit(); for (const c of [U, O]) c.clearRect(0, 0, under.width, under.height); return; } // the ground, until the notebook has the notes
  frame++; fit(); const { size, layout: L, shelf: S, line, note } = engine, p = engine.pose, k = p.fold01, F = p.field; jumpy = time.now - painted > 0.12; painted = time.now; posed = p;
  for (const c of [U, O]) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size.w, size.h); c.globalAlpha = 1; }
  // The fold. A sheet goes back to the shelf as its own band (F): its upper edge comes down and its lower edge up to the
  // band's place, and the rest of the stack rides those two edges in. What it shows there decides what moves inside it.
  // Heard, it is her kept line: the page hangs from the upper edge and the bottom strip comes up over it (p.rise, ahead of
  // the fold, so the page is covered before the band is home) and is the band. Unheard, it is a sealed slip: the page
  // closes into the slip with her line folded on it (person).
  const open = note && k < 1, mid = open && k > 0, heard = mid && p.kind === "line", pal = open ? paper(note) : null;
  p.rise = heard ? smooth(k / 0.7) : 0; p.stripY = heard ? mix(L.strip, F.y, p.rise) : null; p.hang = heard ? F.y - (p.pile ?? 0) : 0;
  const below = mid ? size.h - F.y - F.h : 0; crop(low, mid ? F.y : null, below, p.hang); crop(high, mid ? F.y : null, below); crop(leaf, mid ? F.y : null, heard ? size.h - p.stripY : below, p.hang);
  if (k > 0 || !note) shelf(S, p, k, note);
  if (open) {
    if (heard) { O.fillStyle = pal.colour; O.beginPath(); fieldClip(O, { ...F, y: F.y + 4 * k }, k); O.fill(); } // the sliver of colour it lies on
    for (const c of [U, O]) { c.save(); if (heard) { c.beginPath(); fieldClip(c, F, k); c.clip(); } }
    if (heard) O.clearRect(0, 0, size.w, size.h); // so the colour under the sheet shows where the sheet is open
    person(L, p, line, note, k); U.restore(); O.restore();
    if (heard) lip(O, F, pal, k);
    // the others: their sheets show past the top edge of this one. They draw back as it goes to the shelf, where they are bands
    if (p.pile && engine.life.started) pile(O, p, size.w, pal, Math.max(smooth(k * 6), smooth(p.bubble)), L);
  }
  sweep();
}
// The sheets of up to two other people, the nearer in front, each showing its upper edge above the open sheet's own, with
// that person's name on it: a touch there goes to them. `away`: drawn back, as this sheet goes to the shelf.
const beneath = (p) => { const o = p.others?.[0]; return o ? paper(engine.notes.find((l) => l.note.id === o.id).note).sheet : GROUND; };
function pile(c, p, W, pal, away, L) {
  const edge = p.pile, list = [...(p.others ?? [])].reverse(), n = list.length, h = n ? (edge - safe().safeTop) / n : 0, dy = -(edge + 2) * away; c.save(); c.translate(0, dy);
  // their names are written on the layer no fold crops: on `high` they were cut away for as long as the sheet was still settling, and came back all at once
  list.forEach((o, i) => { const note = engine.notes.find((l) => l.note.id === o.id)?.note; if (!note) return; const q = paper(note), y = i ? edge - (n - i) * h : 0; c.fillStyle = blend(q.sheet, q.colour, 0.1 * clamp(o.press)); c.fillRect(0, y, W, edge - y); c.fillStyle = q.white; c.fillRect(0, y, W, 1.2);
    text("pile:" + o.id, o.name ?? "", L.top.x, edge - (n - i) * h + h / 2 + dy + 0.5, { layer: top, size: 13, weight: 600, line: 1, up: 0.5, alpha: (1 - away) * (1 - 0.4 * clamp(o.press)) }); });
  c.fillStyle = pal.white; c.fillRect(0, edge, W, 1.4); c.restore();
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

  // how far the sheet has come back down from under her name: to the top of the band, and all the way when nothing is open
  const down = torn && life.landed ? flap.x - L.flap : 0;
  // at rest the sheet hangs open far enough for a line of her words (PEEK), whatever the started tear has already given
  if (torn) { S.dip = p.dip.k > 0.004 ? { x: p.dip.x, k: p.dip.k, deep: 20 * L.Z, wide: 44 * L.Z, flat: Math.max(0, (wide ? 52 : 40) - S.drop * p.gap) } : null; region(S, p.t, S.rise, down); S.flap = flap.x; }
  peek(S, torn && !life.landed ? p : null, L, note, life);
  const edge = L.flap + down;
  // Letters in the air are cream over the colour and ink over the sheet, like everything else here. A sentence on its way
  // up to the page is never drawn lying across the sheet's torn edge: it is past it in one step (travel, `sheetEdge`), cream
  // the frame before and ink the frame after. (Should a letter lie across it all the same, it is ink above it and cream below.)
  // And a letter that sets out from under sheet (a tag drawn down under the bottom strip) is not seen until it has come
  // out from under it.
  for (const el of flights) { if (!el.isConnected) { flights.delete(el); continue; } const t = el.style.transform, m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(t); if (!m) continue;
    const fs = parseFloat(el.style.fontSize), sc = +(/scale\(([\d.]+)\)/.exec(t)?.[1] ?? 1), top = +m[2], tall = fs * sc * 1.3, x = +m[1] + fs * 0.25, y = top + fs * 0.62;
    const ey = torn ? S.top[clamp(Math.round(x / S.G), 0, S.n - 1)] : edge, at = ((ey - top) / sc).toFixed(1), tone = ey <= top + 1 ? CREAM : ey >= top + tall - 1 ? INK : `linear-gradient(${INK} ${at}px, ${CREAM} ${at}px)`;
    if (el.tone !== tone) { el.tone = tone; const two = tone.length > 8; el.style.color = two ? "transparent" : tone; el.style.backgroundImage = two ? tone : ""; el.style.webkitBackgroundClip = el.style.backgroundClip = two ? "text" : ""; }
    if (el.under) { const hid = y + fs * 0.3 > L.strip - 1; if (el.hid !== hid) { el.hid = hid; el.style.display = hid ? "none" : ""; } } }

  // ---- the colour, and what stands on it. An open piece being carried down to her line passes under the islands still
  // waiting, as it passes under the strip: they are sheet, and sheet covers her words. Only then are they laid on the sheet's canvas.
  // So does a strip of tickets pulled down or dropped: the rows that wait are sheet, and it goes under them. Not its tag:
  // that is in the hand with the sentence on it, and it is drawn down over the rows that wait (pieces.Beads).
  tear = null;
  const carried = torn && engine.panels.some((q) => (q.piece.type !== "Keep" && Math.abs(q.carry.v.dx) + Math.abs(q.carry.v.dy) > 0.5) || (q.piece.type === "Beads" && (q.hand.v.pull > 0.004 || (q.out && q.hand.v.done))));
  if (torn) { cover(L); U.fillStyle = pal.colour; U.fillRect(0, 0, W, H); if (!carried) islands(U, f, p, pal, L, life); }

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
      tear = S;
    }
    if (torn && p.send.clear > 0.5 && p.send.show < 0.01 && !life.after) seam(O, L, pal);
    corner(O, pal, (wide ? 30 : 24) * (1 - smooth(fold * 6)), p.name.press, 0, p.pile, fold ? GROUND : beneath(p)); // going back, it lies down first
    // folding, the page keeps what is on it (the strip will cover it); her kept line is drawn on the strip, further down
    if (f) drawLine(O, f, p, pal, L, 1, { parts: fold ? "page" : null });
    if (torn && S.dip) curl(O, S, pal, L.Z);
    if (!(fold && life.landed)) { loose(O, f, p, pal, L, life, cord); rider(O, f, p, pal, line, life); }
  }

  // ---- name and number on one line: at the packet's top corners first, at the sheet's after; they ride those corners out
  const rot = tw > 0.003 ? T.turn * tw : 0, spin = (x, y) => { if (!rot) return [x + T.dx * tw, y + T.dy * tw]; const cx = R.x + R.w / 2, cy = R.y + R.h / 2, s = Math.sin(rot), co = Math.cos(rot); return [cx + (x - cx) * co - (y - cy) * s + T.dx * tw, cy + (x - cx) * s + (y - cy) * co + T.dy * tw]; };
  const N = L.num, n = Math.round(TEXT * big()), inX = wide ? 40 : 20, base = mix(R.y + (wide ? 34 : 18) + BASE * n, L.top.y + (wide ? 4 : 2) + BASE * N, out);
  let sc = mix(mix(n / N, 1, out), n / N, clear), [cx, cy] = spin(mix(R.x + R.w - inX, L.top.x + L.top.w, out), base - BASE * N * sc), [nx, ny] = spin(mix(R.x + inX, L.top.x, out), base - BASE * n);
  // going back, her name travels to its place on the band; sealing, the number goes with the page and is the slip's length
  if (go) { nx = mix(nx, S0.m, go); ny = mix(ny, place.line.y - n / 2, go); }
  if (seal) { const r = place.bubble, s1 = Math.round(SMALL * big()) / N; cx = mix(cx, r.x + r.w - (wide ? 22 : 12), seal); cy = mix(cy, r.y + r.h / 2 - (N * s1) / 2, seal); sc = mix(sc, s1, lead(0.3)); }
  nameSpot = null;
  if (note.person.name == null) naming(nx, ny, 1 - smooth(go * 1.4), rot, pal); // the blank draws back: on the band nothing stands for a name
  else { const el = text("person", note.person.name, nx, ny, { layer: high, size: TEXT, weight: 600, line: 1, alpha: 1 - 0.4 * p.name.press, rot }); if (b < 0.003 && !go) nameSpot = { x: nx - 12, y: ny + n / 2 - 22, w: (el.offsetWidth || 40) + 24, h: 44 }; }
  // with nothing open and the reply whole it goes, as it comes down to her name's size (away)
  figures(p.clock, cx, cy, { layer: leaf, size: N, weight: 700, align: "right", scale: sc, line: 1, rot, fixed: true, alpha: 1 - smooth(away.x) });

  keptSpots = [];
  if (!torn) { spots = { rows: [], send: null, kept: keptSpots }; text("send", null, 0, 0); }
  else {
    // ---- the reply, in her order, in ink on the page. With nothing open it is the largest thing there. Every line of it runs the
    // reply's own measure, at whatever size it is set: a sentence too long for one line breaks at the margin, not in two
    // even halves, and its last word never stands on a line alone (`tie`). When it grows, with nothing open, its lines are broken for
    // the full size at once, so nothing moves from line to line on the way, and a sentence that takes a line more pushes
    // the ones under it down with it (`floor`): no line is ever written over another.
    // A sentence is written on the sheet. Where the band of colour stands higher than a sentence ends (a question open on a
    // low screen), there is no sheet for it: it is not drawn until the sheet's edge has come down past it.
    const peak = S?.peak ?? 0, said = list.map((a) => [a, engine.sentence(a.id)]), strs = said.map((x) => x[1]).filter(Boolean), fit = replyFit(L, strs, peak), sm = replySmall(L, strs, fit), rows = []; let y = L.column.y, last = null;
    if (small.to !== sm) { small.x === 0 || jumpy ? small.jump(sm) : small.go(sm); time.wake(); } const zr = mix(aim ? sm : small.x, fit, clear), measure = Math.floor(L.column.w / (whole.to ? fit : zr)); let floor = -Infinity;
    const sheet = life.landed && !fold ? flap.x - peak - 2 : Infinity;
    for (const [a, str] of said) {
      if (!str) { rowsY.delete(a.id); continue; }
      let sp = rowsY.get(a.id); if (!sp) rowsY.set(a.id, (sp = new Spring(y, how({ d: 0.34, b: 0 })))); jumpy ? sp.jump(y) : sp.go(y);
      const hot = p.row?.id === a.id ? p.row.press : 0, opts = { layer: leaf, w: measure, size: HERS, weight: 500, line: 1.22, color: INK, scale: zr, wrap: "auto", tie: true, alpha: 0.005 };
      const at = Math.max(aim ? y : sp.x, floor), h = text("row:" + a.id, str, L.column.x, at, opts).offsetHeight * zr, on = at + h <= sheet; // laid first, to know where it ends
      if (on) text("row:" + a.id, str, L.column.x, at, { ...opts, alpha: Math.max(0.005, a.grow * (flying.has(a.id) ? 0 : 1) * (1 - 0.45 * hot)) });
      if (on) rows.push({ id: a.id, x: L.column.x, y: at - 7, w: L.column.w, h: h + 14 }); y += h + 16 * big() * zr; last = at + h; floor = last + 16 * big() * zr;
    }
    // ---- Send: the last piece of the band, once everything is answered. A question opened again grows over it as it goes
    spots = { rows, send: sendStrip(L, p, pal, life), kept: keptSpots, reply: last == null ? null : { bottom: last, edge: (S?.peak ?? 18) + 12 } };
    // ---- the open piece, her words above it
    for (const q of engine.panels) { const kq = clamp(q.k.x), v = q.carry.v, away = q.piece.type === "Keep" ? 1 : 1 - clamp(Math.hypot(v.dx, v.dy) / 26); if (q.piece.type !== "Keep") words(q, kq, L, pal); pieces[q.piece.type](q, away, L, pal, kq); }
  }

  // ---- going back to the shelf: the bottom strip comes up over the page, her kept line on it, and is the band. Its upper
  // edge is the strip's own until it meets the band's, and then is that one.
  if (fold) {
    for (const c of [U, O]) c.translate(0, -hang); const g = p.rise, y = p.stripY, e = (x) => mix(fibre(x, 999) * 0.8, fibre(x, 61) * fold, g);
    O.fillStyle = pal.sheet; O.beginPath(); O.moveTo(-3, H + 3); for (let x = -3; x <= W + 3; x += 3) O.lineTo(x, y + e(x)); O.lineTo(W + 3, H + 3); O.closePath(); O.fill();
    O.strokeStyle = pal.white; O.lineWidth = 1.8 * Math.min(1, fold * 8); O.lineJoin = "round"; O.beginPath(); for (let x = -3; x <= W + 3; x += 3) O.lineTo(x, y + e(x)); O.stroke();
    if (f) drawLine(O, f, p, pal, L, 1, { parts: "kept" });
    // parked, the washer runs out along her line, off the sheet's edge: the band has no loose end
    if (life.landed) loose(O, f, p, pal, L, life, cord, keptY, (W + L.bead.r + 12 - p.bead.x) * smooth(fold * 1.6));
  }
  // ---- what you kept, legible where it lies
  keeps(O, high, life, f, pal, 1, ""); // it rides the kept line to the shelf
}
// The tear already started: in the opening under her last row stands her first question, in her own words, as it will stand
// when it is asked. It lies on the colour, under the sheet, so the torn edges crop it. It runs along the lie of the opening
// and steps over the thread where the loose end hangs: in one piece on the roomier side if it fits there, else on both
// sides of the thread, as many of its words as have room. It goes as the hand begins to pull, and is gone before the thread
// leaves its lane (engine, pose.lane): the thread never swings across words still to be read.
function peek(S, p, L, note, life) {
  const first = p && p.dip.k > 0.004 && S.dip ? note.pieces.find((q) => q.var && life.asks.has(q.id) && !life.asks.get(q.id).out) : null, none = () => { for (const k of ["peek:a", "peek:b"]) text(k, null, 0, 0, { her: true }); }; if (!first) return none();
  const G = S.G, x = p.dip.x, lo = Math.max(L.m, 14), hi = L.w - lo, A = [lo, x - 18 * L.Z], B = [x + 18 * L.Z, hi], words = herWords(note, first).list;
  // at a size: [string, from x, to x] for each piece, and whether every word is there
  const lay = (pt) => {
    U.font = `italic 500 ${Math.round(pt * big())}px Hers`; const wide = (list, more) => U.measureText(list.join(" ") + (more ? "…" : "")).width, most = (list, room, more) => { let n = list.length; while (n > 0 && wide(list.slice(0, n), more && n < list.length) > room) n--; return n; };
    const all = wide(words), ra = A[1] - A[0], rb = B[1] - B[0];
    if (all <= ra && ra >= rb) return { pt, whole: true, parts: [[words.join(" "), Math.max(A[0], Math.min(A[1] - all, L.column.x)), null]] };
    if (all <= rb) return { pt, whole: true, parts: [[words.join(" "), B[0], null]] };
    const n1 = most(words, ra, false), rest = words.slice(n1), n2 = most(rest, rb, true), cut = n2 < rest.length, parts = [];
    if (n1) parts.push([words.slice(0, n1).join(" ") + (!n2 && cut ? "…" : ""), null, A[1]]); if (n2) parts.push([rest.slice(0, n2).join(" ") + (cut ? "…" : ""), B[0], null]);
    return { pt, whole: !cut, parts };
  };
  // her size if it all fits; a little smaller before any word is left out
  let fit = lay(TEXT); if (!fit.whole) { const small = lay(17); if (small.whole || !fit.parts.length) fit = small; }
  const { parts, pt } = fit; U.font = `italic 500 ${Math.round(pt * big())}px Hers`;
  none(); const alpha = 1 - smooth((p.raw - 0.09) / 0.035), open = (S.drop * p.t + S.dip.flat * S.dip.k) / 2 + 1;
  parts.forEach(([str, from, to], i) => {
    const w = U.measureText(str).width, x0 = from ?? to - w, cx = x0 + w / 2;
    // the lie of the opening over that stretch: a line through the upper sheet's torn edge, half the opening lower
    let sx = 0, sy = 0, sxx = 0, sxy = 0, c = 0; for (let g = Math.max(0, Math.floor(x0 / G)); g <= Math.min(S.n - 1, Math.ceil((x0 + w) / G)); g++) { const gx = g * G, gy = S.top[g]; sx += gx; sy += gy; sxx += gx * gx; sxy += gx * gy; c++; }
    const slope = c > 1 ? clamp((c * sxy - sx * sy) / (c * sxx - sx * sx || 1), -0.12, 0.12) : 0, my = (c ? sy / c + slope * (cx - sx / c) : 0) + open;
    text(i ? "peek:b" : "peek:a", str, cx, my, { her: true, size: pt, line: 1, align: "center", up: 0.5, color: CREAM, rot: Math.atan(slope), alpha });
  });
}
// The washer, at the loose end. Parked, it hangs under the kept line on a short loop, so it covers nothing. On a page folded
// small it is where the page has it, as small.
function loose(c, f, p, pal, L, life, cord, keptY = L.kept.y, away = 0) {
  if (!f || cord <= 0.01 || p.pour < 1) return; const m = f.fit, near = clamp(cord * 3), r = L.bead.r * (m ? m.slim * near : 1), al = (m ? 1 : near) * (1 - (life.landed ? strips() : 0)); // while a strip of tickets hangs its own loose end, the page's is out of sight: one washer on the screen
  let y = mix(f.end.y + 8, p.bead.y, cord), x = mix(f.end.x, p.bead.x, smooth(cord)); if (m) { x = m.ox + x * m.kx; y = m.oy + y * m.ky; }
  if (life.landed) { x += away; y += keptY - L.kept.y; if (al > 0.01) { c.save(); c.globalAlpha = al; c.strokeStyle = pal.tape; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x - 5, keptY + 1); c.quadraticCurveTo(x - 4, y - r - 2, x, y - r + 3); c.quadraticCurveTo(x + 4, y - r - 2, x + 5, keptY + 1); c.stroke(); c.restore(); } }
  washer(c, x, y, { press: p.bead.press, alpha: al, pal, r });
}
const strips = () => Math.max(0, ...engine.panels.filter((q) => q.piece.type === "Beads").map((q) => clamp(q.k.x)));
// the dot riding her line while she speaks
function rider(c, f, p, pal, line, life, size = 1) {
  if (p.second == null || !f || size <= 0.01) return; const q = line.where(p.second, life.landed ? "kept" : undefined); if (!q) return; const z = size * (f.fit ? f.fit.slim : 1);
  // a ring while she talks; stopped, a full dot: a touch on it stops her and starts her again (engine, pageHand)
  c.fillStyle = INK; dot(c, q.x, q.y, 5.4 * z); c.fill(); if (p.talking) { c.fillStyle = pal.sheet; dot(c, q.x, q.y, 2 * z); c.fill(); }
}
// The sheet's upper left corner stands turned up, and the ground shows under it: that is where the sheet goes, back among
// the others. Pressed, it lies flatter.
function corner(c, pal, s, press, x = 0, y = 0, under = GROUND) {
  if (s < 0.5) return; const e = (1 - 0.7 * clamp(press)) * Math.min(1, s / 12), tri = (dx, dy) => { c.beginPath(); c.moveTo(x + s + dx, y + dy); c.lineTo(x + s + dx, y + s + dy); c.lineTo(x + dx, y + s + dy); c.closePath(); };
  c.fillStyle = under; c.beginPath(); c.moveTo(x, y); c.lineTo(x + s + 1, y); c.lineTo(x, y + s + 1); c.closePath(); c.fill();
  c.fillStyle = pal.colour; tri(1.2 * e, 2.6 * e); c.fill(); c.fillStyle = pal.white; tri(0, 0); c.fill();
}
function toss(c, R, T, b) { const cx = R.x + R.w / 2, cy = R.y + R.h / 2; c.translate(cx + T.dx * b, cy + T.dy * b); c.rotate(T.turn * b); c.scale(1 - 0.02 * T.press, 1 - 0.02 * T.press); c.translate(-cx, -cy); }
// the same edge once the page is whole again: two sheets meeting, nothing between them
function seam(c, L, pal) { const y = L.strip; c.strokeStyle = pal.white; c.lineWidth = 1.6; c.beginPath(); for (let x = -2; x <= L.w + 2; x += 3) c.lineTo(x, y + fibre(x, 999) * 0.8); c.stroke(); }
// The tear already started. Where the loose end holds the sheet that hangs open under her last row, its edge is drawn down
// and curls: the underside shows, lit, on a sliver of the colour. A third of the way into the pull it lies flat.
function curl(c, S, pal, z) {
  const { x: cx, k } = S.dip, G = S.G, thick = (x) => { const d = (x - cx) / (30 * z); return 7.5 * z * Math.exp(-d * d) * k; };
  const edge = (dx, dy, more) => { c.beginPath(); let on = false; for (let g = 0; g < S.n; g++) { const x = g * G; if (thick(x) < 0.4) continue; on ? c.lineTo(x + dx, S.bot[g] + dy) : c.moveTo(x + dx, S.bot[g] + dy); on = true; } for (let g = S.n - 1; g >= 0; g--) { const x = g * G, h = thick(x); if (h < 0.4) continue; c.lineTo(x + dx, S.bot[g] + h + more + dy); } c.closePath(); };
  c.fillStyle = pal.colour; edge(0.8, 2.4, 0.6); c.fill(); c.fillStyle = pal.white; edge(0, 0, 0); c.fill();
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
    // at rest the opening is her first question's (peek): a stretch the started tear has passed stands there once a hand pulls
    // The tickets' tag drawn down across a row that waits lies over its slip (pieces.Beads). The slip and her line on it
    // thin as the tag comes over them and are gone before the tag stops: no edge of them is left showing under the tag's own.
    // Once the tag drops away the row is whole again at once, behind it: the tag uncovers it as it goes, and no frame shows it half thinned.
    let under = 0; for (const o of covers) if (o.tag && !o.drop && o.x <= rect.x + 1 && o.x + o.w >= rect.x + rect.w - 1) under = Math.max(under, (Math.min(rect.y + rect.h, o.y + o.h) - Math.max(rect.y, o.y)) / rect.h);
    const al = a.grow * (1 - smooth(Math.max(a.home, a.tuck ?? 0) * 2.5)) * (life.landed ? 1 : smooth((p.raw - 0.1) / 0.1)) * (1 - smooth((under - 0.45) / 0.4)), mark = al * (1 - smooth(a.open * 6)); if (al <= 0.004) continue;
    if (a.open <= 0.002) { slip(c, rect, pal, { torn: { left: true, right: true, seed: 3 + r.piece.length }, alpha: al, lift: 2.4 * k }); }
    tape(c, f, r, pal, mark, 0, 0.55); cut(c, f, r, pal, r.lit * mark, 0.3 * k);
    // in its row it says what it is: her own question beside it, quietly, and all of it (waitRow: the slip is as long as
    // leaves it room on one line, and a question too long for that is set in even lines in a taller row). It is written
    // once the slip is in its row: not beside a branch still tearing free, which she asks next, nor beside a slip on its
    // way to or from its mark on the kept line, where it would run off the screen's edge
    const piece = life.landed && k > 0.5 ? engine.note.pieces.find((q) => q.id === a.id) : null, row = piece ? Q.row(piece) : null;
    if (row?.room) {
      // sheet passing over these words covers them: a hole in them wherever a cover lies (cover), and none of them where one lies over them all
      const tx = rect.x + rect.w + Q.gap, cy = rect.y + rect.h / 2, room = row.wide, hh = row.lines > 1 ? row.lines * row.size * WAIT_LINE : row.size * 1.3; let cut = "", all = false;
      for (const c of covers) { const x0 = Math.max(0, c.x - tx), x1 = Math.min(room, c.x + c.w - tx), y0 = Math.max(0, c.y - (cy - hh / 2)), y1 = Math.min(hh, c.y + c.h - (cy - hh / 2)); if (x1 <= x0 || y1 <= y0) continue; if (x0 <= 0 && x1 >= room && y0 <= 0 && y1 >= hh) all = true; cut += `, ${x0.toFixed(1)}px ${y0.toFixed(1)}px, ${x1.toFixed(1)}px ${y0.toFixed(1)}px, ${x1.toFixed(1)}px ${y1.toFixed(1)}px, ${x0.toFixed(1)}px ${y1.toFixed(1)}px, ${x0.toFixed(1)}px ${y0.toFixed(1)}px, 0 0`; }
      cut = cut && !all ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0${cut})` : "";
      const el = text("wait:" + a.id, herWords(engine.note, piece).list.join(" "), tx, cy, { w: row.lines > 1 ? row.room : null, her: true, size: SMALL, line: row.lines > 1 ? WAIT_LINE : 1.3, up: 0.5, color: CREAM, alpha: all ? 0 : 0.7 * mark * smooth((k - 0.5) * 2) * counted(a.id) * (1 - smooth(Math.max(a.home * 12, (a.tuck ?? 0) * 12, a.x / 12))) }); if (el.cut !== cut) { el.cut = cut; el.style.clipPath = cut; }
    }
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
      tape(c, f, r, pal, alpha * dim); if (r.kind === KEEP) stub(c, f, r, pal, alpha * dim, r.lit); continue;
    }
    if (r.part === "cord") { ribbon(c, f, r, pal, alpha * r.lit, cords++ ? 0 : smooth((p.t / (p.gap || 0.07)) * 2.1) * r.lit * r.lit); continue; }
    tape(c, f, r, pal, alpha, more, thread * z, z);
  }
}
// Something to keep, not kept: the end of a slip stands up from her line there. Kept, the slip itself lies over it (keeps)
function stub(c, f, r, pal, alpha, on) {
  const m = (r.from + r.to) >> 1, a = alpha * (1 - clamp(on * 2)); if (a <= 0.01) return;
  slip(c, { x: f.x[m] - 6, y: f.y[m] - 15, w: 12, h: 15 }, pal, { fill: pal.white, under: pal.colour, torn: { top: true, seed: 33, by: 0.7 }, alpha: a, lift: 1.6, side: 0.6 });
}
// What you kept stays readable: her words on a small slip over its place on her line, on the field and on the shelf. On a
// page never pulled (a note that asked nothing) it lies over that stretch of her line where it was said. On the open sheet
// each is a thing to take hold of (keptSpots): a tap and she says it, pulled away it is thrown, and the thrown one leaves.
function keeps(c, layer, l, f, pal, alpha, tag, dx = 0, dy = 0, lo = 8) {
  const note = l.note, here = !tag, p = here ? posed ?? engine.pose : null, gone = p?.gone ?? null; if (here && !gone) text("kept:gone", null, 0, 0, { layer, her: true });
  if ((!note.kept?.length && !gone) || !f) return; const h = Math.round(24 * big());
  // Going back to the shelf (and coming from it) the slip is one thing all the way. On a page never pulled it travels from
  // where it lies on the page to its place on the band (`moving`), and on any sheet it draws clear of her name's place on
  // the band before her name gets there (`lo`).
  const K = here && p.fold01 > 0 && p.kind === "line" ? p.bandRect : null, moving = !!K && !l.landed, L0 = l.lay; if (K) lo = mix(lo, K.x - 8, smooth(p.fold01 * 2));
  for (let i = 0; i < f.count; i++) {
    const r = f.runs[i], onPage = here && r.part === "page" && !l.landed; if (!(r.part === "kept" || onPage) || r.kind !== KEEP || !note.kept.includes(r.piece) || (moving && !onPage)) continue;
    const piece = note.pieces.find((q) => q.id === r.piece); if (!piece) continue;
    // On its way down from the band it is this same slip, and it keeps its letters on it all the way (letters.js, fly: the
    // body). It first closes to the one line it will lie as, where it stands; then it drops, slowly at first and fastest as
    // it lands, so it is small before it reaches a row that waits and is past that row's words in a frame or two.
    // Its words are only laid, for the letters to land on.
    const down = here ? downs.get(piece.id) : null, air = !!down && keepFlying.has(piece.id);
    const on = down ? 1 : clamp(l.keeps[r.piece]?.x ?? 0) * alpha; if (on <= 0.01) continue;
    const key = `kept:${tag}${note.id}:${piece.id}${onPage ? ":page" : ""}`, lift = here && p.lift?.id === piece.id ? p.lift : null;
    const label = cap(piece.text), m = (r.from + r.to) >> 1, el = text(key, label, 0, 0, { layer, size: SMALL, weight: 560, her: true, line: 1, alpha: air ? 0.005 : on }), w = el.offsetWidth + 18;
    const far = engine.size.w - w - 8, at = (mx, my, least) => [clamp(mx - w + 16, Math.min(least, far), far) + dx, my - 14 - h + dy]; let [x0, y0] = at(f.x[m], f.y[m], onPage ? l.lay.m - 6 : lo);
    if (moving) { const k = p.fold01, u = smooth(k / 0.7), [bx, by] = at(mix(L0.kept.x, K.x, k) + (f.s[m] / note.duration) * mix(L0.kept.w, K.w, k), mix(L0.kept.y, K.y, k), K.x - 8); x0 = mix(x0, bx, u); y0 = mix(y0 + p.hang, by, u); }
    const x = x0 + (lift?.dx ?? 0), y = y0 + (lift?.dy ?? 0); // lo: clear of the name on a shelf band and inside the page's margin, where the screen has the room
    if (down) { const a = down.from, b = down.body?.() ?? null, k = b ? b.v : 0; if (time.now - down.at > 0.4) downs.delete(piece.id);
      down.rest ??= { x, y }; let box = a; // until its letters are in the air it is the slip as it stood
      // its letters leave at the weight they stood in on the slip and land at the kept slip's, a little heavier, as they close up: no frame shows them change
      if (b) { const wgt = Math.round(mix(500, 560, b.ka)); if (down.wgt !== wgt) { down.wgt = wgt; for (const el of down.els) el.style.fontWeight = wgt; } }
      if (b) { const A = down.first?.a ?? { x: a.x + 16, y: a.y + 16 }, B = down.first?.b ?? { x: down.rest.x + 9, y: down.rest.y + 4 }, ox = A.x - a.x - (B.x - down.rest.x), oy = A.y - a.y - (B.y - down.rest.y);
        box = { x: x + b.x - ox * (1 - b.ka), y: y + b.y - oy * (1 - b.kb), w: mix(a.w, w, b.ka), h: mix(a.h, h, b.kb) }; }
      slip(c, box, pal, { fill: blend(pal.sheet, pal.white, k), under: blend(pal.deep, pal.colour, k), torn: { left: true, right: true, seed: 31 }, lift: mix(2.6, 2, k), side: mix(0.45, 0.6, k) }); }
    else slip(c, { x, y, w, h }, pal, { fill: pal.white, under: pal.colour, torn: { left: true, right: true, seed: 31 }, alpha: on, lift: lift ? 3.4 : 2, side: 0.6 });
    text(key, label, x + 9, y + h / 2, { layer, size: SMALL, weight: 560, her: true, line: 1, up: 0.5, alpha: air ? 0.005 : on });
    if (here && !down && engine.pose.fold01 === 0 && on > 0.5) keptSpots.push({ id: piece.id, x: x0 - 6, y: y0 - 10, w: w + 12, h: 44 });
  }
  if (gone) { const piece = note.pieces.find((q) => q.id === gone.id), g = gone.rect, x = g.x + 6 + gone.x, y = g.y + 10 + gone.y; if (!piece) return;
    slip(c, { x, y, w: g.w - 12, h }, pal, { fill: pal.white, under: pal.colour, torn: { left: true, right: true, seed: 31 }, lift: 3.4, side: 0.6 }); text("kept:gone", cap(piece.text), x + 9, y + h / 2, { layer, size: SMALL, weight: 560, her: true, line: 1, up: 0.5 }); }
}

// ---------------------------------------------------------------- the pieces, each drawn from its hand's own numbers
const flying = new Set(), lifted = new Set(), flights = new Set(), landing = new Set(); // lifted: its sentence was taken off the control itself (not the page's own row, changed)
// her words, in her own face, lighting as she says them. What she says about a limit is printed once, on the wall it makes
function words(q, z, L, pal) {
  const note = engine.note, r = q.open.words, v = q.carry.v, { list, ids } = herWords(note, q.piece), s = list.join(" ");
  // they land only when the band of colour has come to rest: never half under the sheet's torn edge while it still moves
  const down = q.down == null ? 0 : smooth((time.now - q.down) / 0.14);
  // Answered, they are gone at once (two frames, by the clock), before the sentence sets out: on its way up to the reply it
  // passes where they stood, and on a wide window it goes across them. Put back unanswered, they go as the piece does.
  const off = quick(q);
  text("words:" + q.id, s, r.x + v.dx, r.y + v.dy, { w: r.w, size: herSize(s), line: 1.18, color: CREAM, words: list, lit: ids.filter((i) => i <= q.word).length, dim: UNSAID, her: true, alpha: z * off * down * (1 - 0.3 * v.near), scale: 1 - 0.06 * v.near });
}
// Every control is sheet lying on the colour, and it grows out of the island its question was left on. Answered, it leaves the
// way it was torn: its halves apart, off the screen's edges. Put down unanswered, it goes back to being its island.
// `a` is how present it is, `k` how far in.
// What is printed on a control is on it all the way: it grows out of the island with its slip, tag or ticket, at that
// one's own scale and in that one's own place (`shows`: there by the time the thing is two fifths out), and goes back in
// with it. Nothing of sheet stands empty waiting for its words.
// What stands on the colour about it (her limit under a strip, the draft under that) lands with her question, once the
// band of colour has come to rest (`asked`, q.down).
const shows = (e) => smooth(e / 0.4);
const asked = (q) => (q.out || q.down == null ? (q.out ? 1 : 0) : smooth((time.now - q.down) / 0.14));
const stand = (q) => isles.get(q.id) ?? { x: q.controls.rect.x, y: q.open.bottom - 6, w: 60, h: 4 };
const body = (q, a, k, out) => a * (out || isles.has(q.id) ? 1 : clamp(k * 6)); // grown from its island it is there from the first frame
const gone = (q, k) => (q.out && q.piece.var && engine.sentence(q.id) != null ? 1 - k : 0); // 0..1 on its way out, once answered
// seconds since it was answered and began to leave, by the clock (0 while it stands, or goes back unanswered)
const since = (q) => { if (!(q.out && q.piece.var && engine.sentence(q.id) != null)) { q.went = null; return 0; } return time.now - (q.went ??= time.now); };
// her words about a question just answered (the question, her limit under a strip): there, then gone within two frames,
// long before the sentence sets out across where they stood (travel holds it while its control gets out of the way)
const TWO = 2 / 60, quick = (q) => 1 - clamp(since(q) / TWO);
// A strip of tickets on its way out, once answered, by the clock: `away` 0..1 for a ticket torn off (to the edge), `drop`
// px for what is left on the strip (far enough by HOLD to be behind the tag, whatever the rows), `tag` px for the tag,
// which stays HOLD seconds and then drops under the bottom strip. It goes down the way its sentence goes up (letters.js,
// `out`), fast at first: the frame the sentence is off it, the tag is on its way, and no empty tag stands there.
const HOLD = 0.14;
function leave(q, L) {
  const s = since(q), v = q.hand.v; if (q.went == null) return { s: 0, away: 0, drop: 0, tag: 0 };
  const hold = reduced ? 0.02 : HOLD, on = v.tickets.filter((t) => !t.up), top = on.length ? Math.min(...on.map((t) => t.y)) : v.tag.y, k = s / hold, late = clamp((s - hold) / 0.12), tag = (1 - Math.pow(1 - late, 3.2)) * (L.strip - v.tag.y + 24);
  return { s, away: Math.min(1.2, k * k), drop: k * k * (v.tag.y + v.tag.h - top + 6) + tag, tag };
}
// What lies on the colour over her words in a row that waits, this frame: the tickets' tag while it is drawn down, a Keep's
// slip on its way up. The words are printed on the colour, so a piece of sheet that passes over them covers them (islands).
const covers = []; let tear = null; // the hole the sheet is torn open by, this frame (paint): what the tickets' tag is seen through once it is drawn down
// The sheet's torn edge over x, as this frame will draw it: as it was last laid (person), and as far down as the sheet has
// come since. A sentence going up to the page steps over it (letters.js, `edge`).
const sheetEdge = (x) => (tear ? tear.top[clamp(Math.round(x / tear.G), 0, tear.n - 1)] + (flap.x - tear.flap) : null);
function cover(L) {
  covers.length = 0;
  for (const q of engine.panels) {
    if (q.piece.type === "Beads") { const v = q.hand.v, t = v.tag; if (t) { const fall = leave(q, L).tag; covers.push({ x: t.x - 3, y: t.y + fall - 3, w: t.w + 6, h: t.h + 8, tag: v.pull > 0.004 || !!(q.out && v.done), drop: fall > 0 }); } } // tag: it is drawn over the rows (pieces.Beads, `above`); drop: on its way down and out
    if (q.piece.type === "Keep" && !q.flew) { const r = keepBox(q, L, clamp(q.k.x)).r; covers.push({ x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 8 }); }
  }
}
// a Keep's slip: where it stands now (`r`), from its stub on her line to its place in the band, or thrown
function keepBox(q, L, k) {
  const v = q.carry.v, c = q.controls.rect, note = engine.note, kept = q.out && note.kept.includes(q.id), g = kept ? smooth(1 - k) : 0, e = kept ? 1 : smooth(k), f = engine.line.last;
  let mx = L.kept.x + L.kept.w / 2, my = L.kept.y; for (let i = 0; i < f.count; i++) { const r = f.runs[i]; if (r.part === "kept" && r.piece === q.id) { mx = f.x[(r.from + r.to) >> 1]; my = f.y[(r.from + r.to) >> 1]; } }
  const el = put.get(`kept:${note.id}:${q.id}`)?.el, sw = (el?.offsetWidth || 220) + 18, sh = Math.round(24 * big()), small = { x: clamp(mx - sw + 16, 8, L.w - sw - 8), y: my - 14 - sh, w: sw, h: sh }; // where it will lie (keeps)
  const fl = q.fling && !kept ? q.fling : null, t = fl ? time.now - fl.at : 0, full = { x: c.x + v.dx + (fl ? fl.x * t : 0), y: c.y + v.dy + (fl ? fl.y * t : 0), w: c.w, h: c.h };
  return { r: kept ? mixRect(full, small, g) : fl ? full : mixRect({ x: mx - 6, y: L.kept.y - 15, w: 12, h: 15 }, full, e), kept, g, fl, v, c, note };
}
const pieces = {
  // Two slips of sheet across the whole screen, one above the other, torn apart along the gap between them: each carries its
  // whole sentence, on one line where it fits. They stand on a thicker lower lip than anything else here, and a pressed one
  // sinks into the colour as it floods.
  // Answered, they part by the clock, both at once and both gone within HOLD: the one not chosen takes its sentence with
  // it, and the chosen one, ink by then, is drawn out from under its own, which stands that long on the colour where it
  // stood, in cream, and only then goes up to the page (travel). No slip is still on its way when the sentence sets out.
  Fork(q, a, L, pal, k) {
    const v = q.hand.v, c = q.controls, W = L.w, out = gone(q, k), e = out ? 1 : smooth(k), det = out ? 1 : smooth((k - 0.45) / 0.55), al = body(q, a, k, out);
    const full = { x: -10, y: c.rect.y, w: W + 20, h: c.rect.h }, r = mixRect(stand(q), full, e), part = Math.min(1, since(q) / (reduced ? 0.15 : HOLD - 0.02)), slide = part * part * (W + 40), g = (c.gap / 2) * det, h = Math.max(0, r.h / 2 - g);
    for (const end of ["a", "b"]) {
      const first = end === "a", info = q.piece.ends[end], on = Math.sqrt(clamp(v[end])), off = smooth(v[first ? "b" : "a"]) * (q.hand.answer ? clamp(v.press) : 1), named = NAMED[info.colour], dx = first ? -slide : slide;
      if (h < 1) continue;
      const sink = clamp(v.press) * (v.end === end && !q.hand.answer ? 1 : 0), at = { x: r.x + dx + 1.2 * sink, y: (first ? r.y : r.y + r.h - h) + 1.6 * sink, w: r.w, h };
      const torn = first ? { bottom: true, left: e < 0.98, right: e < 0.98, seed: 11 } : { top: true, left: e < 0.98, right: e < 0.98, seed: 13 };
      slip(U, at, pal, { fill: named ? blend(pal.sheet, named[0], det) : pal.sheet, torn, alpha: al, lift: mix(2.4, 4.2, det) * (1 - 0.82 * Math.max(on, sink)), side: 0.42 });
      // pressed, it floods from under the thumb: with the colour she named, or with ink
      if (on > 0.01) { U.save(); U.globalAlpha = al; tornBox(U, at, torn); U.clip(); U.fillStyle = named ? named[1] : INK; dot(U, v.x + dx, v.y, on * on * Math.hypot(at.w, at.h) * 1.05); U.fill(); U.restore(); }
      if (off > 0.01) { U.save(); U.globalAlpha = al * 0.65 * off; tornBox(U, { x: at.x - 2, y: at.y - 2, w: at.w + 4, h: at.h + 7 }, torn); U.fillStyle = pal.colour; U.fill(); U.restore(); } // the other thins to a third
      // its sentence, on it as it grows: at the slip's own scale, as far in from its end as it will stand
      const grown = Math.min(at.w / full.w, at.h / ((full.h - c.gap) / 2));
      text(`end:${q.id}:${end}`, info.says, at.x + (c.says.x - full.x) * grown, at.y + at.h / 2, { w: c.says.w, size: TEXT, up: 0.5, line: 1.2, wrap: "auto", tie: true, scale: grown, color: on > 0.5 ? CREAM : INK, alpha: lifted.has(q.id) && engine.note.answers[q.piece.var] === end ? 0 : al * shows(e) * mix(1, 0.35, off) });
    }
  },
  // A strip of sheet torn into the hours (or the days) she can have: one tag each, a thumb wide. Pressed, a tag floods with
  // ink from under the thumb and the others thin; its value stands above the thumb that hides it. Where her limit stops the
  // strip its end is torn rough, where the place's hours do it is cut clean, and whoever set that end says so under it, in
  // words on the colour: nothing there is shaped like an answer.
  Slide(q, a, L, pal, k) {
    const v = q.hand.v, c = q.controls, W = L.w, out = gone(q, k), e = out ? 1 : smooth(k), det = out ? 1 : smooth((k - 0.45) / 0.55), al = body(q, a, k, out), isle = stand(q), on = v.pick, thin = smooth(v.thin), n = v.tags.length, read = det * asked(q);
    const cap = (side) => v.caps.find((x) => x.side === side), part = Math.min(1, since(q) / (reduced ? 0.15 : HOLD - 0.02)), time = q.piece.unit === "time";
    // answered, the strip parts at the tag that was chosen and leaves by both edges: each part as one piece, as far as its
    // inner end has to go, so no tag runs in under the one before it. By the clock, as a Fork's slips part: both parts are
    // gone within HOLD, and the sentence under the strip waits that long before it goes up through where the tags stood
    const sideOf = (t) => (on >= 0 ? (t.i < on || (t.i === on && on < n / 2) ? -1 : 1) : t.i < n / 2 ? -1 : 1); let goLeft = 0, goRight = 0;
    for (const t of v.tags) if (sideOf(t) < 0) goLeft = Math.max(goLeft, t.x + t.w + 40); else goRight = Math.max(goRight, W - t.x + 40);
    for (const t of v.tags) {
      const side = sideOf(t), dx = side * part * part * (side < 0 ? goLeft : goRight), gap = 1.7 * det;
      const r = mixRect(isle, { x: t.x + (t.first ? 0 : gap), y: t.y, w: t.w - (t.first ? 0 : gap) - (t.last ? 0 : gap), h: t.h }, e); r.x += dx;
      const flood = Math.sqrt(t.flood), off = t.i === on ? 0 : thin * (1 - t.flood), rough = t.first && cap("before")?.by === "her" ? 2.1 : 1, clean = t.last && cap("after")?.by === "place" && e >= 0.98;
      const torn = { left: true, right: !clean, seed: 40 + t.i * 3, by: rough };
      slip(U, r, pal, { torn, alpha: al, lift: 2.6 * (1 - 0.8 * flood) });
      if (flood > 0.01) { U.save(); U.globalAlpha = al; tornBox(U, r, torn); U.clip(); U.fillStyle = INK; dot(U, t.fx + dx, t.fy, flood * flood * Math.hypot(r.w, r.h) * 1.05); U.fill(); U.restore(); }
      if (off > 0.01) { U.save(); U.globalAlpha = al * 0.65 * off; tornBox(U, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 6 }, torn); U.fillStyle = pal.colour; U.fill(); U.restore(); }
      // an hour as a clock shows it; a day by its name, or every day by its first three letters where the names have no room (gestures.js, Slide)
      const [hh, mm] = time ? t.value.split(":") : [], name = time ? `${+hh % 12 || 12}:${mm}` : t.label ?? t.says;
      // on its tag as the strip fans out of the island: in the part of the tag the next one does not cover, at the scale the strip has
      text(`tag:${q.id}:${t.value}`, name, mix(isle.x, t.x, e) + (t.w / 2) * e + dx, r.y + r.h / 2, { size: TEXT, weight: 600, align: "center", up: 0.5, line: 1, scale: e, color: flood > 0.5 ? CREAM : INK, alpha: al * shows(e) * mix(1, 0.35, off) });
    }
    // the two ends, each said by whoever made it: hers in her own face, as she says it; a place's as the hour it opens or shuts
    const show = al * read * (1 - out) * quick(q), rest = mix(1, 0.35, thin), both = v.caps.length > 1, R = c.rect.x + c.rect.w;
    let taken = 0;
    for (const w of [...v.caps].sort((x, y) => (x.by === "place" ? -1 : 1) - (y.by === "place" ? -1 : 1))) {
      const left = w.side === "before", key = `cap:${q.id}:${w.n}`, x = left ? c.rect.x : R, align = left ? "left" : "right";
      if (w.by === "place") { const [hh, mm] = w.at.split(":"), el = text(key, `${left ? "opens" : "shuts"} ${+hh % 12 || 12}:${mm}`, x, c.caps.y + 1, { size: TEXT, align, line: 1.12, color: CREAM, alpha: show * mix(0.8 * rest, 1, w.hit) }); taken = (el.offsetWidth || 100) + 18; continue; }
      const span = q.piece.walls?.[w.n], own = span?.from != null ? engine.note.words.slice(span.from, span.to + 1).map((y, i) => ({ t: y.t, i: span.from + i, kind: y.kind })).filter((y) => y.kind !== "sound") : null, list = own ? own.map((y) => y.t) : w.text.split(" "); if (list[0]) list[0] = list[0][0].toUpperCase() + list[0].slice(1);
      // said in the same breath as the question, it is dim until she reaches it; said somewhere else, it stands at full strength
      const withIt = own && span.from > q.piece.to && span.to <= q.last, said = q.wallSaid === w.n, lit = said || !withIt ? list.length : own.filter((y) => y.i <= q.word).length, room = both ? (taken ? c.rect.w - taken : c.rect.w / 2 - 8) : c.rect.w;
      text(key, list.join(" "), left ? x : R - room, c.caps.y, { w: room, size: TEXT, align, line: 1.12, her: true, color: CREAM, words: list, lit, dim: UNSAID, alpha: show * mix(rest, 1, Math.max(w.hit, said ? 1 : 0)) });
    }
    // its value over the thumb that hides it, only while the thumb is down
    const t = v.tags[on], says = t ? t.says : "", half = says.length * VALUE * big() * 0.27 + 6;
    text("value:" + q.id, says, clamp(t ? t.x + t.w / 2 : 0, 14 + half, W - 14 - half), (t ? t.y : 0) - 7, { size: VALUE, weight: 700, align: "center", up: 1, line: 1, color: CREAM, alpha: al * clamp(v.show * 1.6) * (v.held ? 1 : 0) });
    // The sentence it would send, in a place that never moves. Before a tag is chosen it stands as a draft with its blank, so
    // what else it says (the place, the day) is read before the hour is; only the value is heavy, and only while it is chosen.
    // Where one of its wordings is a word or so too long for the line ("... at half past four."), none is broken for that:
    // they are all set a little smaller (by a seventh at most, as the reply is), so it is one line whichever tag is under
    // the thumb, nothing moves from line to line as the thumb goes along the strip, and it leaves for the reply as the one line it lands as.
    const zs = draftFit(q.piece, v.tags, c.says.w);
    text("says:" + q.id, t ? q.piece.sentences[t.value] : q.piece.says, c.says.x, c.says.y, { w: c.says.w / zs, size: TEXT, line: 1.2, wrap: "auto", tie: true, scale: zs, color: CREAM, value: says || null, bold: v.held, blank: true, alpha: flying.has(q.id) ? 0 : al * read * (1 - out) * (t ? 1 : 0.62) });
  },
  // Who is coming: a ticket of sheet for each name on one perforated strip. A ticket torn off lies above its place, whiter
  // and a little askew: coming. Under the end of the strip hangs its loose end, and beside that the sentence it would send
  // now. Pulled, what is still on the strip drops away under the rows that wait and into the bottom strip: not coming.
  Beads(q, a, L, pal, k) {
    const v = q.hand.v, c = q.controls, W = L.w, out = gone(q, k), e = out ? 1 : smooth(k), det = out ? 1 : smooth((k - 0.45) / 0.55), al = body(q, a, k, out), isle = stand(q);
    // Answered, it leaves in an order that keeps the sentence clear: the tickets torn off go by the edge and what is left
    // on the strip drops behind the tag, both out of the way within HOLD; the tag stands that long with the sentence on
    // it, and only then does the sentence go up (travel) and the tag drop after the rest.
    const lv = leave(q, L), fall = lv.drop, tagFall = lv.tag;
    const box = mixRect(isle, { x: v.tag.x, y: v.tag.y + tagFall, w: v.tag.w, h: v.tag.h }, e), n = Math.round(TEXT * big());
    for (const t of v.tickets) {
      const up = t.lift, r = mixRect(isle, { x: t.x, y: t.y, w: t.w, h: t.h }, e); if (t.up) r.x -= lv.away * (t.x + t.w + 30); else r.y += fall;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, torn = { left: !t.left || e < 0.98, right: !t.right || e < 0.98, seed: 29 + t.i * 3 };
      U.save(); if (t.turn) { U.translate(cx, cy); U.rotate(t.turn * e); U.translate(-cx, -cy); }
      slip(U, r, pal, { fill: blend(pal.sheet, pal.white, clamp(up + 0.6 * t.press)), torn, alpha: al, lift: (2.6 + 1.4 * up) * (1 - 0.6 * clamp(t.press)) });
      // perforations: a column of small holes between two tickets still joined
      if (t.right && det > 0.01) { U.globalAlpha = al * det; U.fillStyle = pal.deep; for (let y = r.y + 7; y < r.y + r.h - 5; y += 6) U.fillRect(r.x + r.w - 1.1, y, 2.2, 2.8); }
      U.restore();
      // a ticket dropping behind the tag takes its name behind it too: only what is above the tag, or out below it, is seen
      const a0 = cy - n / 2, behind = !t.up && fall > 0, under = behind ? (a0 >= box.y ? clamp(box.y + box.h - a0, 0, n) : clamp(a0 + n - box.y, 0, n)) : 0, hid = under > 0 && under < n ? (a0 >= box.y ? `inset(${under.toFixed(1)}px 0 0 0)` : `inset(0 0 ${under.toFixed(1)}px 0)`) : "";
      // its name is on it as the strip fans out of the island, as a tag's hour is (pieces.Slide)
      const el = text(`name:${q.id}:${t.name}`, t.name, r.x + (t.w / 2) * e, cy, { size: TEXT, weight: 600, align: "center", up: 0.5, line: 1, rot: t.turn * e, scale: e, alpha: under >= n ? 0 : al * shows(e) }); if (el.hid !== hid) { el.hid = hid; el.style.clipPath = hid; }
    }
    // The loose end of the strip: a washer on a short thread, and the washer is the eyelet of a tag of sheet with the sentence
    // it would send now: the names torn off are coming, the rest are not. Untouched the sentence is a draft, in half ink.
    // Pressed, or drawn down by its washer, the tag floods with ink as a Fork's slip does, and drops with the strip.
    // Drawn down, or dropping once answered, the tag lies over the rows that wait: a row's slip never covers the sentence that
    // is about to be sent. It is still under the bottom strip, as everything on the colour is: seen through the tear only.
    // The tag grows out of the island as the tickets do, and what is on it grows with it: its eyelet and its sentence, each
    // where it will be on the tag (`ride`) and at the tag's scale (`grown`).
    const w = v.washer, flood = Math.sqrt(clamp(v.flood)), torn = { left: true, right: true, seed: 23 }, wa = al * det, on = al * shows(e), above = !!tear && (v.pull > 0.004 || (q.out && v.done)), T = above ? O : U;
    const gx = box.w / v.tag.w, gy = box.h / v.tag.h, grown = Math.min(gx, gy), ride = (x, y) => [box.x + (x - v.tag.x) * gx, box.y + (y - v.tag.y) * gy], [wx, wy] = ride(w.x, w.y), r = w.r * grown;
    if (above) { O.save(); O.beginPath(); hole(O, tear); O.clip(); }
    slip(T, box, pal, { torn, alpha: al, lift: 3.4 * (1 - 0.8 * Math.max(flood, clamp(w.press))) });
    if (flood > 0.01) { T.save(); T.globalAlpha = al; tornBox(T, box, torn); T.clip(); T.fillStyle = INK; dot(T, v.fx, v.fy + tagFall, flood * flood * Math.hypot(box.w, box.h) * 1.05); T.fill(); T.restore(); }
    if (above) { O.restore(); O.strokeStyle = pal.white; O.lineWidth = 1.8; O.lineJoin = "round"; O.beginPath(); lips(O, tear); O.stroke(); } // the lit lip of the torn edges, over what passes under them
    O.save(); if (out) { O.beginPath(); O.rect(0, 0, W, L.strip); O.clip(); }
    const tied = w.thread.on * (1 - clamp(lv.s / 0.05)); // the perforation has let go: the thread is no longer tied to anything
    if (tied > 0.01) { O.globalAlpha = wa * tied; O.strokeStyle = pal.tape; O.lineWidth = 1.6; O.beginPath(); O.moveTo(w.thread.x, w.thread.y + fall - 1); O.lineTo(wx, wy - r + 2); O.stroke(); O.globalAlpha = 1; }
    washer(O, wx, wy, { press: w.press, alpha: on, pal, r, under: flood > 0.5 ? "#000000" : pal.tape }); O.restore();
    const s = q.piece.sentences?.[v.across.join(",")] ?? null;
    const [sx, sy] = ride(c.says.x, c.says.y + (v.tag.y - c.tag.y)), el = text("says:" + q.id, s, sx, sy, { w: c.says.w, size: TEXT, line: 1.2, up: 0.5, wrap: "auto", tie: true, scale: grown, color: flood > 0.5 ? CREAM : INK, blank: true, alpha: flying.has(q.id) ? 0 : on * (1 - out) * mix(0.58, 1, v.ink) });
    // its sentence goes with it: over the sheet's canvas while the tag is (among what is in the air, not what is written on
    // the page), and cut where the bottom strip lies over it
    const lay = above ? high : low; if (el.parentNode !== lay) lay.append(el);
    const cut = above && el.style.display !== "none" ? Math.max(0, sy + el.offsetHeight / 2 - (L.strip - 1)) : 0, hid = cut > 0.5 ? `inset(0 0 ${cut.toFixed(1)}px 0)` : ""; if (el.hid !== hid) { el.hid = hid; el.style.clipPath = hid; }
  },
  // Her words on a slip of the sheet, torn at both ends. It comes up off its stub on the kept line, she says it, and it goes
  // down by itself to lie over that place, small and still readable: the slip shrinks to it and the same letters travel from
  // its two lines to the one (keepDown). Thrown, it leaves the way it was thrown.
  Keep(q, a, L, pal, k) {
    if (q.flew) return void text("keep:" + q.id, null, 0, 0); // on its way down it is the kept slip itself (keeps)
    const { r, kept, g, fl, v, c, note } = keepBox(q, L, k), s = (1 - 0.02 * v.press) * mix(1, SMALL / HERS, g), cv = kept ? O : U, grown = kept || fl ? 1 : Math.min(r.w / c.w, r.h / c.h); // coming up off its stub, her words are on it at its own scale
    slip(cv, r, pal, { fill: kept ? blend(pal.sheet, pal.white, g) : pal.sheet, under: kept ? blend(pal.deep, pal.colour, g) : pal.deep, torn: { left: true, right: true, seed: 31 }, alpha: a * (kept || fl ? 1 : clamp(k * 6)), lift: 2.6 * (1 - 0.6 * v.press) });
    // Her words a word or so too long for the slip are not broken for that: they are set a little smaller (by a seventh at
    // most, as the reply is) and stand on one line. Longer than that, they run the slip's whole width in two.
    const list = herWords(note, q.piece).list, hers = list.join(" "), room = c.w - 32 * big(), one = herWide(hers, Math.round(HERS * big())) + 1, z = one > room && room / one >= 6 / 7 ? room / one : 1;
    text("keep:" + q.id, hers, r.x + mix(16 * big(), 9, g) * grown, r.y + r.h / 2, { layer: kept ? leaf : low, w: room / z, size: HERS, line: 1.18, up: 0.5, her: true, wrap: "auto", tie: true, alpha: a * (kept ? 1 - smooth(g * 3) : fl ? 1 : shows(smooth(k))), scale: s * z * grown, words: list, lit: clamp(q.word - q.piece.from + 1, 0, list.length), dim: 0.62 });
  },
};
// Send. One strip of sheet across the band, where the thumb has been answering all along; it stands only when nothing is open. Pressed,
// it floods with ink from under the thumb, and when the reply has gone it stays ink and says so.
let inked = 0;
const sendRect = (L) => { const h = L.roomy ? 80 : 72; return { x: -10, y: L.strip - L.queue.pad - 2 - h, w: L.w + 20, h }; };
function sendStrip(L, p, pal, life) {
  const sent = life.after || !!life.sendHold || (!!life.going && !life.panel), show = Math.max(p.send.show, sent ? 1 : 0); if (show <= 0.01) { text("send", null, 0, 0); return null; } // sent: it stays as it stands until the fold has covered it
  const full = sendRect(L), e = smooth(show), r = mixRect({ x: full.x, y: L.strip - 5, w: full.w, h: 3 }, full, e), at = p.sendAt, sink = sent ? 0 : clamp(p.sendPress), cx = at?.x ?? L.w / 2;
  // once the reply has gone the ink never draws back: it runs on from under the thumb to the whole strip
  const on = (inked = sent ? Math.max(inked, Math.sqrt(clamp(p.sendPress)), smooth(afterK.x * 1.6), life.going ? 1 : 0) : 0) || Math.sqrt(clamp(p.sendPress)), reach = on * on * Math.hypot(full.w, full.h) * 1.05;
  const box = { ...r, x: r.x + 1.2 * sink, y: r.y + 1.6 * sink };
  slip(U, box, pal, { fill: pal.white, alpha: clamp(show * 6), lift: 4.2 * e * (1 - 0.82 * Math.max(on, sink)), side: 0.42 });
  if (on > 0.01) { U.save(); U.beginPath(); U.rect(box.x, box.y, box.w, box.h); U.clip(); U.fillStyle = INK; dot(U, cx, at?.y ?? box.y + box.h / 2, reach); U.fill(); U.restore(); }
  // the word is cream once the ink has reached it
  text("send", life.after || life.sendHold ? (life.sentHow === "copied" ? "Copied" : "Sent") : "Send", L.queue.x + 1.2 * sink, box.y + box.h / 2, { size: TEXT, weight: 600, up: 0.5, line: 1, color: reach > Math.abs(cx - L.queue.x) + 60 ? CREAM : INK, alpha: clamp(e * 3 - 1.6) });
  return show > 0.5 && !sent ? full : null;
}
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
  // A band that rides in above an open sheet ends under that sheet's pile, where its person's name is written again, small.
  // The band's own name gives way as the pile comes (paint: the same `away`), or half of it stood at the top edge until the sheet had settled.
  const named = mine && mine.started && p.pile ? Math.max(smooth(k * 6), smooth(p.bubble ?? 0)) : 1;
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
      const q = engine.shelfPose(l), f = l.line.frame(q); O.save(); O.translate(dx, 0); drawLine(O, f, q, pal, l.lay, 1, { shelved: true }); keeps(O, top, l, f, pal, a0, "s:", dx, dy, b.line.x - 8); O.restore();
      if (engine.voice.saying && engine.voice.note === l.note) { const at = l.line.where(engine.voice.second, "kept"); if (at) { O.fillStyle = INK; dot(O, at.x + dx, at.y, 5.4); O.fill(); O.fillStyle = pal.sheet; dot(O, at.x + dx, at.y, 2); O.fill(); } }
    }
    O.restore();
    text("who:" + l.note.id, l.note.person.name ?? "", S.m + T.dx, b.line.y - n / 2 + dy, { layer: top, size: TEXT, weight: 600, line: 1, alpha: a0 * named });
    // What became of the reply, on a tag under the name: gone, it is ink and says how; whole and still here, it is the white
    // of Send and says Send. A reply not finished has no tag: her line shows what still waits.
    const r = engine.replyOf(l), key = "reply:" + l.note.id; let tk = tags.get(l.note.id); if (!tk) tags.set(l.note.id, (tk = new Spring(r ? 1 : 0, how({ d: 0.3, b: 0 })))); const want = r && k > 0.97 ? 1 : 0; if (tk.to !== want) { tk.go(want); time.wake(); } if (k < 0.5) tk.jump(0); // it stands only on the whole shelf: never carried across a sheet that opens or folds
    if (r && tk.x > 0.01) { const word = r.state === "send" ? "Send" : r.how === "copied" ? "Copied" : "Sent", sent = r.state === "sent", fs = Math.round(13 * big()), el = text(key, word, 0, 0, { layer: top, size: 13, weight: 600, line: 1, alpha: 0.005 }), w = (el.offsetWidth || 40) + 16, h = fs + 9, x = S.m + T.dx, y = b.line.y + n / 2 + 5;
      O.save(); O.translate(0, dy); slip(O, { x, y, w, h }, pal, { fill: sent ? INK : pal.white, under: pal.colour, torn: { left: true, right: true, seed: 37 }, alpha: a0 * tk.x, lift: 1.8, side: 0.6, lip: sent ? 0 : 1 }); O.restore();
      text(key, word, x + 8, y + h / 2 + dy, { layer: top, size: 13, weight: 600, line: 1, up: 0.5, color: sent ? CREAM : INK, alpha: a0 * tk.x });
    } else text(key, null, 0, 0, { layer: top });
  });
  for (const [id, sp] of tags) if (!engine.notes.some((l) => l.note.id === id)) tags.delete(id); else if (mine && mine.note.id === id) sp.jump(0);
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

// A Keep going down onto her line: the same letters, from the slip's two lines to the one line it lies as.
const keepFlying = new Set(), downs = new Map();
function keepDown({ id, note }) {
  const l = engine.life, q = engine.panels.find((x) => x.id === id && !x.out), big = put.get("keep:" + id)?.el; if (reduced || !l || l.note.id !== note || !q || !big || big.style.display === "none") return;
  const from = read(big, stage), c = q.controls.rect, v = q.carry.v; if (!from.length) return;
  const down = { at: time.now, from: { x: c.x + v.dx, y: c.y + v.dy, w: c.w, h: c.h }, els: [] }; keepFlying.add(id); downs.set(id, down); paint(); // laid once, so the letters know where they are going
  const small = put.get(`kept:${note}:${id}`)?.el; if (!small || small.style.display === "none") { keepFlying.delete(id); downs.delete(id); return; }
  q.flew = true; const end = fly({ from, to: read(small, stage), layer: high, time, d: 0.28, ease: (x) => Math.pow(x, 2.6), set: (el) => { down.els.push(el); el.style.fontFamily = "Hers"; el.style.fontStyle = "italic"; el.style.fontWeight = 500; el.style.color = INK; el.style.lineHeight = "normal"; el.style.letterSpacing = "-0.01em"; }, done: () => { landing.delete(end); keepFlying.delete(id); l.keeps[id]?.jump(1); time.wake(); } }); landing.add(end); down.body = end.body; down.first = end.first;
}

// ---------------------------------------------------------------- the same letters, from the end you chose to the page
function travel({ piece, sentence, before, panel }) {
  if (reduced) { paint(); put.get("row:" + piece.id)?.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: "ease-out" }); return; }
  if (!panel) return; const from = put.get(source[piece.type](panel, engine.note.answers[piece.var]))?.el, was = put.get("row:" + piece.id)?.el, stand = from && from.style.display !== "none" ? read(from, stage) : []; if (!stand.length) return;
  const old = before && was && was.style.display !== "none" ? read(was, stage) : null;
  // Where it lands is read off the reply as it will stand: a longer sentence sets the whole reply smaller (replySmall), and
  // the reply takes a third of a second to get there. Laid once at that size and in those places (`aim`), so the letters
  // arrive at the size their row has by then and nothing changes size as they hand over.
  flying.add(piece.id); aim = true; try { paint(); } finally { aim = false; } if (panel.id === piece.id) panel.went = time.now; /* its control leaves by the same clock the flight keeps, from this frame (since) */ const row = put.get("row:" + piece.id)?.el; if (!row || row.style.display === "none") { flying.delete(piece.id); return; }
  // The tickets' sentence waits on its tag while the strip gets out of its way (leave), a Fork's where it stood while its
  // slips part (pieces.Fork), a Slide's under its strip while that parts (pieces.Slide): her words about it are gone by
  // then too (quick). A sentence changed on the page is its own row's letters: nothing is taken off the control, and a
  // Fork's slip leaves with its sentence on it.
  const strip = piece.type === "Beads" && !old, lift = !old; if (lift) lifted.add(piece.id);
  const end = fly({ from: old ?? stand, to: read(row, stage), layer: high, time, hold: lift ? HOLD : 0, right: engine.size.w - 10, edge: lift ? sheetEdge : null, set: (el) => { el.under = strip; el.style.fontWeight = 500; el.style.color = old ? INK : CREAM; el.style.lineHeight = "normal"; el.style.fontFamily = "Gothic"; el.style.letterSpacing = "0"; flights.add(el); }, done: () => { landing.delete(end); flying.delete(piece.id); lifted.delete(piece.id); time.wake(); } }); landing.add(end);
}
