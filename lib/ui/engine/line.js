// Her voice as one line. No drawing here: numbers in, typed arrays out.
// Loud is thick, pitch is height, a pause is a gap, and a second is 18 px of line on a phone. A wide window is the same
// object at one larger scale (layout's Z); every length of her line is read from the layout (L.second).
// The page is one unbroken thread laid back and forth, so a pull can take it out from its loose end.
import { clamp, mix, smooth, smoother } from "./motion.js";
import { allowed } from "../../contract/check.ts";

export const SECOND = 18;
export const PALE = 0, BRIGHT = 1, GOLD = 2, KEEP = 3;
const ASK = { Fork: 1, Slide: 1, Beads: 1 }, STEP = 1.2; // px of line between two samples on the page

// ---------------------------------------------------------------- where things go
// All rects are { x, y, w, h } in CSS px. Top to bottom: her name and the number; the page, her line in rows, its last row
// exactly one pull above the bottom strip; the loose end hanging under it; the strip, with the kept line.
// After the pull the page is blank sheet again, the reply builds under her name, and what still waits stands in one band
// of colour above the strip: the open piece, then the others in her order, 44 px a row.
export function layout(w, h, { duration = 60, safeTop = 0, safeBottom = 0, measure = null, says = null, word = null, wait = null } = {}) {
  const wide = w >= 760, m = wide ? Math.round(clamp(w * 0.055, 40, 96)) : 18;
  // One scale for the whole object on a wide window: a second of her, her stroke, the washer and the kept line all take Z,
  // and the number is as large a share of the window as it is of a phone.
  const Z = wide ? clamp(Math.min(w / 960, h / 600), 1.2, 1.6) : 1, num = wide ? Math.round(clamp(Math.min(w * 0.111, h * 0.178), 64, 176)) : 58, tight = wide && h < 760;
  const colW = wide ? Math.min(620, w - 2 * m) : w - 2 * m, colX = Math.round((w - colW) / 2);
  const keptY = h - safeBottom - (wide ? 68 : 60), strip = keptY - (wide ? 36 : 30), hang = wide ? 34 : 31; // parked, the washer hangs this far under the kept line
  // her name and the number stand on the same two edges as her line: the margins
  const top = wide ? { x: m, y: safeTop + 32, w: w - 2 * m, h: Math.round(num * 0.8) } : { x: colX, y: safeTop + 18, w: colW, h: 56 }, flap = top.y + top.h + (wide ? 18 : 12);
  const pageTop = top.y + top.h + (wide ? 40 : 18), least = wide ? Math.round(clamp(h * 0.245, 96, 220)) : Math.min(176, Math.round(h * 0.3)), most = wide ? Math.min(300, h * 0.34) : Math.min(240, h * 0.285);
  // rows: the fewest that hold the line, turns included. The last one lies one pull above the strip, so the sheet under it
  // comes away exactly as far as the hand moves.
  let rows = 1, rowH, second = SECOND * Z; const tall = wide ? 92 : 54, thin = wide ? 30 : 24, room = Math.max(60, strip - least - pageTop), holds = (n, hh) => n * (w - 2 * m - hh) + ((n - 1) * Math.PI * hh) / 2;
  for (; rows < 60; rows++) { rowH = Math.min(tall, room / (rows - 0.5)); if (holds(rows, rowH) >= duration * second) break; }
  // a window too low for her line at this scale: the rows stay as tall as her tape, and a second of her gives instead
  if (rowH < thin) { rows = Math.max(1, Math.round(room / thin)); rowH = Math.min(tall, room / (rows - 0.5)); second = Math.min(second, holds(rows, rowH) / duration); }
  const len = duration * second, run = w - 2 * m - rowH;
  const need = (rows - 0.5) * rowH, travel = Math.round(clamp(strip - pageTop - need, least, Math.max(least, most))), lastY = strip - travel;
  const page = { x: m, y: lastY - need, w: w - 2 * m, h: rows * rowH, rows, rowH, run };
  // the loose end hangs under where her line stops, never out at a corner
  const r = rowH / 2, unit = run + Math.PI * r, kE = Math.min(rows - 1, Math.floor(len / unit)), qE = len - kE * unit, dirE = kE % 2 ? -1 : 1;
  const endX = qE <= run ? (dirE > 0 ? m + r + qE : m + r + run - qE) : dirE > 0 ? m + r + run : m + r;
  const bead = { x: clamp(endX, wide ? m + 64 : w * 0.24, wide ? w - m - 64 : w * 0.76), y: keptY + hang - travel, travel, r: 17 * Z, park: keptY + hang };
  // a low wide window keeps the phone's rows in the band, so the reply above it has room
  const roomy = wide && !tight, pitch = roomy ? 52 : 44, pad = roomy ? 14 : 10, inset = 12, queue = { x: colX, w: colW, pitch, pad, inset, bottom: strip - pad, h: roomy ? 40 : 34 };
  // A row that waits is her voice on a slip and her question beside it, whole. wait(piece, queue, wide) says how the page
  // sets it: `h` the row's height (a pitch, or more where her question takes more than a line), `hand` the px of slip for a
  // second of her there (null: the note's own, handOf), `gap` between the slip and her words.
  queue.gap = 14; queue.row = (piece) => (wait && wait(piece, queue, wide)) || { h: pitch, hand: null, lines: 1 };
  // the sealed packet: on a wide window as much of the ground as it is of a phone's, so her folded line reads as a voice
  const bw = wide ? Math.round(clamp(w * 0.64, 640, Math.min(980, w - 2 * m))) : Math.min(w - 2 * m, 400), bh = wide ? Math.round(Math.min(bw * 0.37, h * 0.62)) : 156, bubble = { x: (w - bw) / 2, y: h * 0.5 - bh / 2, w: bw, h: bh };
  const fold = wide ? { x: bubble.x + 140, y: bubble.y + 88, w: bw - 184, h: bh - 132 } : { x: bubble.x + 72, y: bubble.y + 56, w: bw - 72 - 20, h: bh - 56 - 22 };
  // The open piece for a question with n others still waiting under it: her words, then the control, then the queue.
  const high = { Keep: roomy ? 112 : 100 };
  // A Fork is two slips of sheet, one above the other, each as tall as a thumb and as its sentence needs: one line where it fits.
  // says(text, width, wide): the height a sentence of yours takes at that width.
  const slipH = (piece) => Math.max(roomy ? 96 : 88, ...["a", "b"].map((e) => (says ? says(piece.ends[e].says, colW, wide) : 24) + (roomy ? 60 : 52))), FORK_GAP = 10;
  // `more`: how much taller than a pitch each those n rows are, in all
  function openAt(n, piece, more = 0) {
    const base = strip - pad - n * pitch - more - (n ? 12 : 2), keep = piece.type === "Keep", ch = piece.type === "Beads" ? ticketParts(piece, colW, { wide, roomy, says }).h : piece.type === "Fork" ? 2 * slipH(piece) + FORK_GAP : piece.type === "Slide" ? slideParts(piece, colW, { wide, roomy }).h : high[piece.type];
    const control = { x: colX, y: base - ch, w: colW, h: ch }, wh = keep ? 0 : measure ? measure(piece, colW, wide) : 62;
    const words = { x: colX, y: control.y - (keep ? 0 : 16) - wh, w: colW, h: wh };
    return { top: words.y - (wide ? 50 : 44), bottom: base, words, control }; // a clear row of colour over her words: they never stand under the torn edge
  }
  return {
    w, h, wide, roomy, m, Z, second, num, top, flap, strip, page, lastY, bead, queue, openAt, says, word,
    kept: { x: m, y: keptY, w: w - 2 * m, h: 44 },
    // the reply builds under her name: on the margin when wide, as on a phone. The band's own column stays centred
    column: { x: wide ? m : colX, y: flap + (wide ? 26 : 18), w: colW },
    bubble, fold, play: wide ? { x: bubble.x + 70, y: fold.y + fold.h / 2, r: 44, k: 2 } : { x: bubble.x + 34, y: bubble.y + 56 + (bh - 56 - 18) / 2, r: 22, k: 1 },
  };
}
// Where a piece's parts stand inside its control rect.
export function controls(piece, rect, L) {
  const W = L.w;
  // two slips across the whole screen, one above the other, a gap of colour between: the ends are the slips, each with half the gap
  if (piece.type === "Fork") { const gap = 10, hs = (rect.h - gap) / 2, half = rect.h / 2; return { rect: { x: 0, y: rect.y, w: W, h: rect.h }, gap, hs, says: { x: rect.x, w: rect.w }, ends: { a: { x: 0, y: rect.y, w: W, h: half }, b: { x: 0, y: rect.y + half, w: W, h: half } } }; }
  // room above for the value over a pressed tag; the strip of tags; under it whoever set its ends; then the sentence
  if (piece.type === "Slide") { const g = slideParts(piece, rect.w, L), top = rect.y + g.over, capY = top + g.rowsH + (g.capH ? 6 : 10), saysY = capY + g.capH + (g.capH ? 6 : 0); /* the ends' words keep close under the strip they are the ends of, and the sentence stands a little clear of them */ return { rect: { x: rect.x, y: top, w: rect.w, h: g.rowsH }, th: g.th, per: g.per, word: L.word ? (s) => L.word(s, L.wide) : null, clear: L.wide ? 16 : 12, hit: { x: 0, y: top - 14, w: W, h: g.rowsH + 24 + g.capH }, caps: g.capH ? { y: capY, h: g.capH } : null, says: { x: rect.x, y: saysY, w: rect.w } }; }
  // the tickets in their rows, room above each row for the ones torn off it; under the last row, on a short thread, the tag
  // with the sentence on it, the washer its eyelet
  if (piece.type === "Beads") { const g = ticketParts(piece, rect.w, L), tag = { x: rect.x, y: rect.y + g.h - g.foot + g.thread, w: rect.w, h: g.tagH }; return { rect: { x: rect.x, y: rect.y, w: rect.w, h: g.h }, tw: g.tw, th: g.th, per: g.per, rise: g.rise, r: g.r, tag, hit: { x: 0, y: rect.y - 6, w: W, h: g.h + 6 }, says: { x: tag.x + g.lead, y: tag.y + tag.h / 2, w: g.room } }; }
  return { rect };
}

// A Slide's open stops as a strip of tags: as few rows as hold them with every tag a thumb wide and wide enough for its hour
// or its day. `over`: room above the strip for the value; capH: the line under it where the strip's ends are said.
export function slideParts(piece, w, { wide, roomy }) {
  const n = Math.max(1, piece.rail.filter((v) => allowed(piece.walls, v, piece.rail)).length), least = (piece.unit === "day" ? 48 : 56) * (wide ? 1.34 : 1), per = Math.ceil(n / Math.ceil(n / Math.max(1, Math.floor(w / least)))), rows = Math.ceil(n / per);
  const u = roomy ? 1.3 : 1, th = roomy ? 66 : 60, rowsH = rows * th + (rows - 1) * 6, over = Math.round(38 * u), capH = piece.walls.some((x) => x.side !== "on") ? Math.round(32 * u) : 0;
  return { n, per, rows, th, rowsH, over, capH, h: over + rowsH + 10 + capH + Math.round(52 * u) };
}

// Who is coming, as tickets on a strip: each wide enough for its name, in as few rows as hold them.
// rise: how far up a ticket torn off lies, each over its own place: the rows torn off stand above the rows of the strip.
// foot: the room under the last row for the thread and the tag that hangs on it. The tag is as tall as the longest sentence
// it can carry needs (says), the washer at its left end (lead: where the sentence starts, room: how wide it may run).
export function ticketParts(piece, w, { wide, roomy, says = null }) {
  const s = wide ? 1.34 : 1, n = piece.names.length, long = Math.max(1, ...piece.names.map((x) => x.text.length)), least = Math.max(76 * s, long * 12 * s + 30), rows = Math.ceil(n / Math.max(1, Math.floor(w / least))), per = Math.ceil(n / rows);
  const tw = Math.min(Math.max(118 * s, least), w / per), th = roomy ? 58 : 52, grid = rows * th + (rows - 1) * 6, rise = grid + 8, r = 17 * (wide ? 1.2 : 1), thread = roomy ? 18 : 14;
  const lead = 14 + 2 * r + 12, room = w - lead - 14, lines = Math.max(24, ...Object.values(piece.sentences ?? {}).map((t) => (says ? says(t, room, wide) : 48))), tagH = Math.max(2 * r + 16, lines + (roomy ? 28 : 22)), foot = thread + tagH + (roomy ? 14 : 10);
  return { per, rows, tw, th, rise, r, thread, lead, room, tagH, foot, h: rise + grid + foot };
}

// The shelf: each person's kept line on a band of their sheet, name and line on one line; then the empty bubble under the thumb.
export function shelfLayout(w, h, n, { safeTop = 0, safeBottom = 0 } = {}) {
  const wide = w >= 760, m = wide ? Math.round(clamp(w * 0.055, 40, 96)) : 18, head = safeTop + (wide ? 104 : 84), name = wide ? 150 : 100, foot = (wide ? 148 : 132) + safeBottom;
  // wide: the bands share the height (three people fill a laptop), and the empty packet is the next place in the stack
  const bandH = wide ? clamp(Math.floor((h - head - foot - (n - 1) * 10 - 40) / Math.max(1, n)), 72, 176) : 96, sw = wide ? 300 : 156, sh = wide ? Math.min(104, bandH - 32) : 64;
  const gap = Math.max(4, Math.min(10, (h - head - foot - n * bandH) / Math.max(1, n)));
  return {
    w, h, wide, m, bandH, name, head: { x: m, y: safeTop + (wide ? 40 : 26), w: w - 2 * m, h: 36 },
    bands: Array.from({ length: n }, (_, i) => { const y = head + i * (bandH + gap); return { x: 0, y, w, h: bandH, line: { x: m + name, y: y + bandH * 0.58, w: w - 2 * m - name }, bubble: { x: m + name, y: y + (bandH - sh) / 2, w: sw, h: sh } }; }),
    empty: wide ? { x: m + name, y: Math.min(h - safeBottom - sh - 28, head + n * (bandH + gap) + (bandH - sh) / 2), w: sw, h: sh } : { x: w / 2 - 110, y: h - foot + (foot - safeBottom - 64) / 2, w: 220, h: 64 },
  };
}

// ---------------------------------------------------------------- her voice, at three sizes
function blur(a, sigma, weight) {
  const r = Math.ceil(sigma * 2.6), k = new Float32Array(r + 1), n = a.length, out = new Float32Array(n);
  for (let i = 0; i <= r; i++) k[i] = Math.exp((-i * i) / (2 * sigma * sigma));
  for (let i = 0; i < n; i++) {
    let v = 0, t = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { const q = k[Math.abs(j - i)] * (weight ? weight[j] : 1); v += q * a[j]; t += q; }
    out[i] = t > 1e-4 ? v / t : NaN;
  }
  return out;
}
// The same stroke at any size: what is smoothed away is a fixed few px, so a line pulled larger shows more of her.
function voiceOf(note) {
  const { loud, pitch, fps } = note, n = loud.length, on = new Uint8Array(n), sorted = Float32Array.from(loud).sort(), floor = sorted[Math.floor(n * 0.1)], gate = floor + 0.24 * (sorted[Math.floor(n * 0.9)] - floor);
  for (let i = 0; i < n; i++) on[i] = loud[i] > gate ? 1 : 0;
  const close = (v, len) => { for (let i = 0; i < n; ) { if (on[i] === v) { i++; continue; } let j = i; while (j < n && on[j] !== v) j++; if (j - i < len && i > 0 && j < n) on.fill(v, i, j); i = j; } };
  close(1, 0.16 * fps); close(0, 0.07 * fps); // a stop inside a word is not a pause, a click is not a word
  const parts = []; for (let i = 0; i < n; ) { if (!on[i]) { i++; continue; } let j = i; while (j < n && on[j]) j++; parts.push([i, j]); i = j; }
  const mid = note.voice.mid || 180, semi = Float32Array.from(pitch, (f) => (f ? clamp(12 * Math.log2(f / mid), -11, 11) : 0)), said = Float32Array.from(pitch, (f) => (f ? 1 : 0)), amp = Float32Array.from(loud, (l) => l / 100);
  return {
    n, fps, on,
    size({ loudness, melody, contrast, cap }) {
      const W = new Float32Array(n), P = new Float32Array(n).fill(NaN), sl = loudness * fps, sp = melody * fps;
      let last = 0;
      for (const [a, b] of parts) { // inside one phrase only, so a pause never bends its neighbours
        const e = blur(amp.subarray(a, b), sl), p = blur(semi.subarray(a, b), sp, said.subarray(a, b)), len = b - a;
        last = p.find((x) => !Number.isNaN(x)) ?? last;
        for (let i = 0; i < len; i++) {
          const edge = Math.min(1, (Math.min(i, len - 1 - i) + 0.5) / Math.max(1, Math.min(cap * fps, len / 2)));
          W[a + i] = Math.pow(e[i], contrast) * Math.sqrt(edge * (2 - edge));
          P[a + i] = last = Number.isNaN(p[i]) ? last : p[i];
        }
      }
      for (let i = 0, q = 0; i < n; i++) { if (Number.isNaN(P[i])) P[i] = q; else q = P[i]; }
      return { W, P };
    },
  };
}
const lerpAt = (a, i) => { const k = Math.floor(i), f = i - k, n = a.length; return k < 0 ? a[0] : k >= n - 1 ? a[n - 1] : a[k] + (a[k + 1] - a[k]) * f; };

// ---------------------------------------------------------------- the line of one note
// Hand size: the px of slip for a second of her in a row that waits, at most. The longest thing she says there still fits its row.
export function handOf(pieces, queue, wide) {
  const longest = Math.max(0.5, ...pieces.filter((p) => ASK[p.type] || p.type === "Keep").map((p) => p.voice[1] - p.voice[0] + 0.1));
  return Math.min(wide ? 170 : 112, (queue.w - 2 * queue.inset - 4) / longest);
}
export function createLine(note) {
  const voice = voiceOf(note), dur = note.duration, small = voice.size({ loudness: 0.13, melody: 0.3, contrast: 3, cap: 0.17 }), large = voice.size({ loudness: 0.045, melody: 0.11, contrast: 2, cap: 0.05 });
  const pieces = note.pieces, byId = Object.fromEntries(pieces.map((p) => [p.id, p]));
  let L, N, base, kept, strands = {}, asks = null;
  const f = { n: 0, x: null, y: null, w: null, s: null, runs: [], count: 0, rows: [], end: { x: 0, y: 0 }, still: 0, ring: 0 };

  // a point of the page's path at l px from its start: position and how level it runs
  const spot = { x: 0, y: 0, tx: 1, ty: 0 };
  function path(l) {
    const { x, y, rowH, run } = L.page, r = rowH / 2, unit = run + Math.PI * r, row = Math.max(0, Math.floor(l / unit)), q = l - row * unit, dir = row % 2 ? -1 : 1;
    if (q <= run) { spot.x = dir > 0 ? x + r + q : x + r + run - q; spot.y = y + r + row * rowH; spot.tx = dir; spot.ty = 0; }
    else { const a = (q - run) / r; spot.x = (dir > 0 ? x + r + run : x + r) + dir * Math.sin(a) * r; spot.y = y + r + row * rowH + r - Math.cos(a) * r; spot.tx = dir * Math.cos(a); spot.ty = Math.sin(a); }
    return spot;
  }
  function onPage(s, out, i) {
    const p = path(s * L.second), k = s * voice.fps, size = Math.min(L.page.rowH, 44 * L.Z), lift = lerpAt(small.P, k) * size * 0.04, lim = size * 0.34;
    out.x[i] = p.x; out.y[i] = p.y - lim * Math.tanh(lift / lim) * Math.abs(p.tx);
    out.w[i] = lerpAt(small.W, k) * size * 0.17 * (L.wide ? 1.15 : 1);
    return p.ty !== 0; // on a turn
  }
  const arrays = (n) => ({ x: new Float32Array(n), y: new Float32Array(n), w: new Float32Array(n) });

  function resize(l) {
    L = l; N = Math.ceil((dur * L.second) / STEP);
    base = { n: N, s: new Float32Array(N), kind: new Uint8Array(N), ...arrays(N) };
    const turn = new Uint8Array(N); for (let i = 0; i < N; i++) { base.s[i] = Math.min(dur, (i * STEP) / L.second); turn[i] = onPage(base.s[i], base, i) ? 1 : 0; }
    // a turn means nothing, so it is never the heaviest mark on the page: no thicker there than her usual
    const inked = Array.from(base.w).filter((v) => v > 0.12).sort((x, y) => x - y), usual = inked[inked.length >> 1] ?? 1; for (let i = 0; i < N; i++) if (turn[i] && base.w[i] > usual) base.w[i] = usual;
    const M = Math.round(L.kept.w / 1.25), perPx = dur / L.kept.w;
    const soft = blur(small.W, Math.max(2, perPx * 1.3 * voice.fps)), tune = blur(small.P, Math.max(2, perPx * 5 * voice.fps));
    let top = 0.01; for (const v of soft) top = Math.max(top, v);
    kept = { n: M, s: new Float32Array(M), u: new Float32Array(M), w: new Float32Array(M), p: new Float32Array(M), kind: new Uint8Array(M), piece: new Array(M), mark: new Float32Array(M) };
    for (let i = 0; i < M; i++) { const u = i / (M - 1), k = u * dur * voice.fps; kept.s[i] = u * dur; kept.u[i] = u; kept.w[i] = Math.pow(lerpAt(soft, k) / top, 1.15); kept.p[i] = lerpAt(tune, k); }
    const hand0 = handOf(pieces, L.queue, L.wide);
    strands = {};
    for (const p of pieces) {
      if (p.type === "Gold") continue;
      const hand = (ASK[p.type] ? L.queue.row(p).hand : null) ?? hand0; // a row that waits: as the page sets it, her question whole beside it
      const a = p.voice[0] - 0.05, b = p.voice[1] + 0.05, n = Math.max(8, Math.ceil(((b - a) * hand) / 1.5)), t = { id: p.id, a, b, n, hand, s: new Float32Array(n), big: new Float32Array(n), tune: new Float32Array(n), ...arrays(n) };
      let cx = 0, cy = 0; for (let i = 0; i < n; i++) { const s = a + ((b - a) * i) / (n - 1); t.s[i] = s; onPage(s, t, i); cx += t.x[i] / n; cy += t.y[i] / n; const edge = Math.min(1, (Math.min(i, n - 1 - i) + 0.4) / 6); t.big[i] = lerpAt(large.W, s * voice.fps) * 11 * Math.sqrt(edge * (2 - edge)); t.tune[i] = 15 * Math.tanh((lerpAt(large.P, s * voice.fps) * 1.9) / 15); }
      t.cx = cx; t.cy = cy; strands[p.id] = t;
    }
    asks = null;
    const cap = N + 160 + M + Object.values(strands).reduce((t, p) => t + p.n, 0);
    for (const k of ["x", "y", "w", "s"]) f[k] = new Float32Array(cap);
  }

  // Which pieces are lifted now decides what is missing from the page and marked on the kept line.
  function lift(ids) {
    const key = ids.join(); if (asks === key) return; asks = key;
    const of = (s, grow) => { for (const p of pieces) { const a = p.voice[0] - 0.05 - grow(p), b = p.voice[1] + 0.05 + grow(p); if (s >= a && s <= b && (p.type === "Gold" || p.type === "Keep" || ids.includes(p.id))) return p; } return null; };
    const kind = (p) => (!p ? PALE : p.type === "Gold" ? GOLD : p.type === "Keep" ? KEEP : BRIGHT), perPx = dur / L.kept.w;
    for (let i = 0; i < N; i++) base.kind[i] = kind(of(base.s[i], () => 0));
    // a question is a speck on the whole note: marks are never thinner than a fingertip can see
    const least = (p) => Math.max(0, ((p.type === "Gold" ? 5 : 6) * perPx - (p.voice[1] - p.voice[0])) / 2);
    const order = [...pieces].sort((a, b) => (ASK[b.type] ?? 0) - (ASK[a.type] ?? 0));
    for (let i = 0; i < kept.n; i++) { const s = kept.s[i]; const p = order.find((p) => (p.type === "Gold" || p.type === "Keep" || ids.includes(p.id)) && s >= p.voice[0] - least(p) && s <= p.voice[1] + least(p)) ?? null; kept.kind[i] = kind(p); kept.piece[i] = p?.id ?? null; }
    // each mark is a small bead on the thread, whatever she sounded like there
    for (let i = 0; i < kept.n; ) { const p = kept.piece[i]; let j = i; while (j < kept.n && kept.piece[j] === p) j++; for (let k = i; k < j; k++) { const e = Math.min(1, (Math.min(k - i, j - 1 - k) + 0.35) / 2.6); kept.mark[k] = p ? Math.sqrt(e * (2 - e)) : 0; } i = j; }
  }

  const put = (x, y, w, s) => { const i = f.n++; f.x[i] = x; f.y[i] = y; f.w[i] = w; f.s[i] = s; };
  function run(from, kind, part, piece, lit) { if (f.n - from < 2) return; const r = (f.runs[f.count] ??= {}); r.from = from; r.to = f.n; r.kind = kind; r.part = part; r.piece = piece; r.lit = lit; f.count++; }

  // How much of the line is out at t: the slack goes first, then it runs.
  // The last of her leaves the page as the bead seats, so the cord stays pinned to the tear until then.
  const TAIL = 1e-4, spent = (t) => (1 + TAIL) * (0.3 * t + 0.7 * t * t);

  // The whole line for one pose. See README for the fields; every one has a resting value.
  function frame(pose) {
    const { pour = 1, t = 0, hold = 0, wave = null, ring = 0, cord = 1, sway = 0, drawn = dur, lights = {}, bead = L.bead, asks: list = [], fold = L.fold, band = 0, bandRect = null, page = 1, keeps = {}, strands: lifted = true, squash = null, thin: slim = 1, shown: upTo = null } = pose;
    lift(list.map((a) => a.id));
    f.n = f.count = 0; f.still = 0;
    const out = clamp(spent(clamp(t)), 0, 1 + TAIL), rest0 = spent(pose.gap ?? 0.07), D = dur * (1 - out), Ds = Math.max(0, D), K = mixRect(L.kept, bandRect, band), amp = mix(4.2 * L.Z, (L.wide ? 7.4 : 5.5) * L.Z, band);
    // folded small, a short note keeps its own shape: its one row is not pulled as tall as the packet
    const sy = Math.min(fold.h / L.page.h, (fold.w / L.page.w) * 1.6), my = L.page.y + L.page.h / 2;
    const cx = (s) => fold.x + ((s - L.page.x) / L.page.w) * fold.w, cy = (s) => fold.y + fold.h / 2 + (s - my) * sy, thin = Math.min(1, (fold.w / L.page.w) * 0.8);
    const landed = (s) => smoother((pour * 1.3 - s / dur) / 0.3);
    // a held line: the loose end is dragged towards the hand, less and less up the page
    const endL = dur * L.second, e = path(endL), ex = e.x, ey = e.y, pullX = (bead.x - ex) * 0.2 * hold, pullY = 44 * hold, reach = L.page.run * 0.7;
    const bend = (i, s, o) => {
      const d = (dur - s) * L.second;
      if (hold) { const k = Math.exp(-d / reach), r = (f.y[i] - L.page.y) / L.page.h; f.x[i] += pullX * k; f.y[i] += pullY * k + hold * (8 + 22 * r * r); f.w[i] *= 1 - 0.4 * clamp(Math.abs(hold)) * k; }
      if (wave && wave.a) { const q = (d - wave.at) / 84; if (q > -3 && q < 3) { const g = Math.exp(-q * q); f.y[i] += wave.a * g * Math.cos(q * 2.6) * o; f.w[i] *= 1 + 0.085 * wave.a * g; } } // it swells where the wave is, so the wave is seen even on a line that is never still
    };

    // 1. the page, from its first word to where the thread leaves it
    if (page > 0 && Ds > 0) {
      const stop = Math.min(drawn, Ds); let from = 0, kind = -1, piece = null;
      const still = pour >= 1 && !hold && !wave?.a;
      for (let i = 0; i < N && base.s[i] <= stop; i++) {
        const k = base.kind[i];
        if (k !== kind) { if (kind !== BRIGHT && kind !== -1) run(from, kind, "page", piece, 1); from = f.n; kind = k; piece = k ? pieceAt(base.s[i]) : null; }
        if (k === BRIGHT) continue;
        if (still) put(base.x[i], base.y[i], base.w[i], base.s[i]);
        else { const q = landed(base.s[i]); put(mix(cx(base.x[i]), base.x[i], q), mix(cy(base.y[i]), base.y[i], q), base.w[i] * mix(thin, 1, q), base.s[i]); if (q === 1) bend(f.n - 1, base.s[i], 1); }
      }
      if (kind !== BRIGHT && kind !== -1) run(from, kind, "page", piece, 1);
      f.still = still ? f.count : 0;
    }

    // 2. the thread between the page, the hand and the kept line
    const p0 = path(Ds * L.second), x0 = p0.x + pullX, y0 = p0.y + pullY + hold * 30, tx = p0.tx, ty = p0.ty;
    f.end.x = x0; f.end.y = y0;
    if (cord > 0 && pour >= 1 && page > 0) {
      const from = f.n, by = mix(y0 + 8, bead.y, cord), bx = mix(x0, bead.x, smooth(cord)), drop = by - y0, slack = (1 - smooth(Math.max(t * 9, hold * 1.6))) * cord, live = smooth(out * 14);
      const gone = smooth((out - 1) / TAIL), tipX = mix(x0, bx, gone), tipY = mix(y0, by, gone), reachX = clamp(drop * 0.3, 14, 90) * (1 - Math.min(1, hold));
      const c1x = tipX + tx * reachX * (1 - gone), c1y = tipY + (ty * reachX + drop * 0.18) * (1 - gone), c2x = bx + slack * 26 * (ex > bead.x ? 1 : -1) + sway * 30, c2y = by - Math.max(26, drop * 0.42) * (1 - gone);
      const turns = ring * 5, n = 72;
      // While her first question stands in the opening (pose.lane), the thread keeps one lane clear of her words: what has
      // come off her last row lies along it where it lay, and comes down to the washer straight, in the lane the washer
      // hangs in. As her words go (lane.k to 0) it hangs free again, from where it leaves the page to the hand.
      const lane = pose.lane && pose.lane.k > 0.002 && gone === 0 ? pose.lane : null, way = lane ? route(Ds, tipX, tipY, mix(x0, lane.x, smooth(cord)), bx, by, bead.r ?? L.bead.r, pose.gap ?? 0.07, n) : null, free = lane ? 1 - lane.k : 1;
      for (let i = 0; i <= n; i++) {
        const u = i / n, q = 1 - u, s = Ds + TAIL * dur * u * 0.8, wob = turns ? turns * Math.sin(Math.PI * u) : 0;
        let x = q * q * q * tipX + 3 * q * q * u * c1x + 3 * q * u * u * c2x + u * u * u * bx, y = q * q * q * tipY + 3 * q * q * u * c1y + 3 * q * u * u * c2y + u * u * u * by;
        if (way) { x = mix(way.x[i], x, free); y = mix(way.y[i], y, free); }
        put(x + wob, y, mix(1.15, 1.1 + 1.5 * keptW(s), live * smooth(u * 3)), Math.min(dur, s));
      }
      if (gone < 0.98) run(from, PALE, "cord", null, 1 - gone); else f.n = from;
      if (out > 0) { // out of the hand, down, and along the edge: it has reached her kept line by the time the tear stands as it rests
        const at = f.n, enter = K.x + clamp((Ds + TAIL * dur * Math.min(1, out / TAIL)) / dur) * K.w, down = Math.max(0, K.y - by), side = Math.min(60, Math.abs(enter - bx) * 0.5 + 8);
        const tail = out > 1 ? 1 - gone : smooth((out / rest0) * 1.46 - 0.4), ax = mix(bx, enter, 1), ex2 = mix(bx, ax, tail), ky = mix(by, K.y, smooth((out / rest0) * 3.2)); // rest0: how much of her is out where the tear rests // down to her kept line first, then along it
        for (let i = 0; i <= 40; i++) { const u = i / 40, q = 1 - u; put(q * q * q * bx + 3 * q * q * u * bx + 3 * q * u * u * (ex2 - side * tail) + u * u * u * ex2, q * q * q * by + 3 * q * q * u * (by + (ky - by) * 0.62) + 3 * q * u * u * ky + u * u * u * ky, 1.1 + 0.6 * live, Ds); }
        if (gone < 0.98) run(at, PALE, "cord", null, 1 - gone); else f.n = at;
      }
    }

    // 3. the kept line: every second of her in one row
    // `shown` in the pose: a line never pulled runs out along its band from there on, as a pull would lay it (a note that
    // asked nothing, going back to the shelf)
    const shown = Math.min(upTo ?? Infinity, out <= 0 ? dur + 1 : Math.max(0, Ds + TAIL * dur * Math.min(1, out / TAIL) * (1 - smooth((out - 1) / TAIL))));
    if (shown <= dur || band > 0) {
      let from = f.n, kind = -1, piece = null;
      const close = () => { if (kind === -1) return; const a = list.find((q) => q.id === piece); run(from, kind, "kept", piece, kind === BRIGHT ? (a ? 1 - a.home : 0) : kind === KEEP ? keeps[piece] ?? 0 : 1); };
      for (let i = 0; i < kept.n; i++) {
        if (kept.s[i] < shown && (band === 0 || upTo != null)) continue;
        if (kept.kind[i] !== kind || kept.piece[i] !== piece) { close(); if (f.n > from) { from = f.n; const j = f.n - 1; if (j >= 0) put(f.x[j], f.y[j], f.w[j], f.s[j]); } else from = f.n; kind = kept.kind[i]; piece = kept.piece[i]; }
        const u = kept.u[i]; // a plucked string: three halves of a wave, its ends fixed
        put(K.x + u * K.w, K.y - kept.p[i] * amp * 0.1 + ring * 9 * Math.sin(Math.PI * u) * Math.cos(Math.PI * 2 * (u - 0.5)), kept.mark[i] ? (0.5 + amp * 1.15) * kept.mark[i] : 0.6 + amp * kept.w[i], kept.s[i]);
      }
      close();
    }

    // 4. the stretches that need something. Each has its place in the queue (a.y); it is left where it lay until the tear has
    // passed and its place is open (a.fall), then it comes down to hand size. Answered, it goes into the kept line.
    for (const a of list) {
      const g = strands[a.id], { grow = 1, fall = 1, y: rowY = 0, x: ox = 0 } = a, home = Math.max(a.home ?? 0, a.tuck ?? 0); // tucked: it waits as its mark on the kept line
      if (!g || !lifted || drawn < g.b) continue;
      const q = clamp(fall), from = f.n, mx = K.x + ((g.a + g.b) / 2 / dur) * K.w, span = Math.max(3, ((g.b - g.a) / dur) * K.w), still = q === 0 && pour >= 1 && !hold && !wave?.a;
      for (let i = 0; i < g.n; i++) {
        const u = i / (g.n - 1); let px = g.x[i], py = g.y[i], pw = g.w[i];
        if (!still && q === 0) { const k = landed(g.s[i]); px = mix(cx(px), px, k); py = mix(cy(py), py, k); pw *= mix(thin, 1, k); }
        if (q === 0) { put(px, py, pw, g.s[i]); if (!still) bend(f.n - 1, g.s[i], 1); continue; }
        // It comes down as one piece: its hand-size shape, small at first, about its own middle. Only at the very start does
        // it still hold the shape it had on the page, so nothing jumps as it lets go.
        const k = smoother(q), size = mix(L.second / g.hand, 1, k), x0 = L.queue.x + L.queue.inset + 2 + ox, mid = x0 + ((g.b - g.a) * g.hand) / 2, hold = 1 - smooth(q * 5);
        const rx = mix(g.cx, mid, k) + (x0 + (g.s[i] - g.a) * g.hand - mid) * size, ry = mix(g.cy, rowY, k) - g.tune[i] * 0.5 * size, rw = mix(pw, g.big[i] * 0.72 * grow, k);
        px = mix(rx, px, hold); py = mix(ry, py, hold); pw = mix(rw, pw, hold);
        let X = x0 + (g.s[i] - g.a) * g.hand, Y = rowY - g.tune[i] * 0.5, W = g.big[i] * 0.72 * grow;
        if (home > 0) { const zx = smoother(home * 1.6), zy = smoother(home * 1.25 - 0.25 + 0.08 * Math.abs(u - 0.5)); X = mix(X, mx + (u - 0.5) * span, zx); Y = mix(Y, K.y, zy); W = mix(W, 0.7 + amp * 0.8, Math.max(zx * 0.6, zy)); }
        if (home > 0) { const h = smooth(home * 4); px = mix(px, X, h); py = mix(py, Y, h); pw = mix(pw, W, h); }
        put(px, py, pw, g.s[i]);
      }
      if (home >= 1 && q >= 1) f.n = from; else run(from, BRIGHT, "ask", a.id, lights[a.id] ?? 1);
    }

    // 5. folded with its page: the whole frame laid into a rect, as a packet holds it, `thin` times as heavy. A sheet going
    // back to its slip on the shelf is this at every frame. f.fit is the same map for what else stands on the page; f.end
    // stays where the page has it.
    f.fit = null;
    if (squash) {
      const kx = squash.w / L.page.w, ky = Math.min(squash.h / L.page.h, kx * 1.6), ox = squash.x - L.page.x * kx, oy = squash.y + squash.h / 2 - my * ky;
      for (let i = 0; i < f.n; i++) { f.x[i] = ox + f.x[i] * kx; f.y[i] = oy + f.y[i] * ky; f.w[i] *= slim; }
      f.fit = { ox, oy, kx, ky, slim };
    }
    return f;
  }
  // The thread's way down while her words stand in the opening: from where it leaves the page (tx, ty), back along her last
  // row as far as the tear had come at rest, across to the lane (lx) just under that row, straight down it, and to the
  // washer (bx, by). n + 1 points, evenly along it, its one corner rounded.
  const way = { x: new Float32Array(0), y: new Float32Array(0) }, one = { x: [0], y: [0], w: [0] };
  function route(Ds, tx, ty, lx, bx, by, r, gap, n) {
    const px = [tx], py = [ty], add = (x, y) => { if (Math.hypot(x - px[px.length - 1], y - py[py.length - 1]) > 0.5) { px.push(x); py.push(y); } };
    const rest = dur * (1 - spent(gap)), under = L.Z; let ex = tx, ey = ty;
    if (rest - Ds > 1e-3) for (let k = 1, m = Math.ceil(((rest - Ds) * L.second) / 3); k <= m; k++) { onPage(Ds + ((rest - Ds) * k) / m, one, 0); ex = one.x[0]; ey = one.y[0] + under * Math.min(1, k / 3); add(ex, ey); }
    const low = by - r - 2; if (Math.abs(lx - ex) > 1) add(lx, Math.min(ey + 5 * L.Z, low)); if (low > py[py.length - 1] + 2) add(lx, low); add(bx, by);
    if (way.x.length !== n + 1) { way.x = new Float32Array(n + 1); way.y = new Float32Array(n + 1); }
    const m = px.length, at = new Float32Array(m); for (let i = 1; i < m; i++) at[i] = at[i - 1] + Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1]);
    for (let i = 0, j = 0; i <= n; i++) { const d = (at[m - 1] * i) / n; while (j < m - 2 && at[j + 1] < d) j++; const k = at[j + 1] > at[j] ? clamp((d - at[j]) / (at[j + 1] - at[j])) : 0; way.x[i] = mix(px[j], px[j + 1] ?? px[j], k); way.y[i] = mix(py[j], py[j + 1] ?? py[j], k); }
    for (let pass = 0; pass < 3; pass++) { let ax = way.x[0], ay = way.y[0]; for (let i = 1; i < n; i++) { const x = (ax + 2 * way.x[i] + way.x[i + 1]) / 4, y = (ay + 2 * way.y[i] + way.y[i + 1]) / 4; ax = way.x[i]; ay = way.y[i]; way.x[i] = x; way.y[i] = y; } }
    return way;
  }
  const keptW = (s) => lerpAt(kept.w, (clamp(s / dur) * (kept.n - 1))), pieceAt = (s) => pieces.find((p) => s >= p.voice[0] - 0.06 && s <= p.voice[1] + 0.06 && (p.type === "Gold" || p.type === "Keep"))?.id ?? null;
  const mixRect = (a, b, k) => (b && k ? { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k) } : a);

  // Where a second of her is drawn right now, in the last frame: the open stretch first, then the page, then the kept line.
  function where(s, part) {
    let best = null, d = 0.4;
    for (let r = f.count - 1; r >= 0; r--) { const q = f.runs[r]; if (part ? q.part !== part : q.part === "cord") continue; if (s < f.s[q.from] - 0.4 || s > f.s[q.to - 1] + 0.4) continue; for (let i = q.from; i < q.to; i++) { const e = Math.abs(f.s[i] - s); if (e < d - 1e-6) { d = e; best = i; } } if (best != null && d < 0.2) break; }
    return best == null ? null : { x: f.x[best], y: f.y[best], w: f.w[best] };
  }
  // What lies under a point: the second of the note, the part it is on and the piece it belongs to.
  function hit(x, y, reach = 22) {
    let best = null, d = reach;
    for (let r = 0; r < f.count; r++) { const q = f.runs[r]; if (q.part === "cord") continue; for (let i = q.from; i < q.to; i += 2) { const e = Math.hypot(f.x[i] - x, (f.y[i] - y) * 0.8) - (q.kind ? 4 : 0); if (e < d) { d = e; best = { second: f.s[i], part: q.part, piece: q.piece, kind: q.kind, x: f.x[i], y: f.y[i] }; } } }
    return best;
  }
  const xOf = (s) => L.kept.x + (s / dur) * L.kept.w, secondAt = (x, rect = L.kept) => clamp((x - rect.x) / rect.w) * dur;
  // how much of her has left the page at pull t, and whether the tear has passed a stretch
  const gone = (t) => clamp(spent(clamp(t)), 0, 1), left = (id, t) => { const g = strands[id]; return !!g && gone(t) >= 1 - g.a / dur - 1e-6; };
  // where her line stops on the page at pull t: the loose end hangs from there
  const endAt = (t) => { const p = path(dur * (1 - gone(t)) * L.second); return { x: p.x, y: p.y }; };
  // which row of the page the tear is on at pull t: a tick as it crosses each
  const rowAt = (t) => { const r = L.page.rowH / 2; return Math.floor((dur * (1 - gone(t)) * L.second) / (L.page.run + Math.PI * r)); };
  return { resize, frame, where, hit, xOf, secondAt, gone, left, rowAt, endAt, get layout() { return L; }, get last() { return f; }, strands: () => strands, piece: (id) => byId[id] };
}

// ---------------------------------------------------------------- an outline for canvas, Path2D or an SVG string
// Adds the stroke from..to as one closed shape. `more` thickens it all over, `least` keeps a thread through the pauses.
export function trace(p, f, from, to, more = 0, least = 0) {
  const { x, y, w } = f; let i = from;
  while (i < to) {
    while (i < to && w[i] <= 0.12 && least <= 0) i++;
    let j = i; while (j < to && (w[j] > 0.12 || least > 0)) j++;
    if (j - i > 1) {
      const side = (k, dir, first) => { const a = Math.max(i, k - 3), b = Math.min(j - 1, k + 3); let dx = x[b] - x[a], dy = (y[b] - y[a]) * 0.6; /* nearer a broad nib than a tube */ const l = Math.hypot(dx, dy) || 1, r = Math.max(least, w[k] > 0.12 ? w[k] + more : w[k]) * dir; const px = x[k] - (dy / l) * r, py = y[k] + (dx / l) * r; first ? p.moveTo(px, py) : p.lineTo(px, py); };
      for (let k = i; k < j; k++) side(k, 1, k === i);
      for (let k = j - 1; k >= i; k--) side(k, -1, false);
      p.closePath();
    }
    i = j + 1;
  }
}
export class SvgPath { constructor() { this.d = ""; } moveTo(x, y) { this.d += `M${x.toFixed(1)} ${y.toFixed(1)}`; } lineTo(x, y) { this.d += `L${x.toFixed(1)} ${y.toFixed(1)}`; } closePath() { this.d += "Z"; } }
