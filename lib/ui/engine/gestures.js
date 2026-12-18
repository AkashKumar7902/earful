// One rule for the hand: press shows, slide refines, lift commits, slide off cancels.
// No DOM, no drawing, no clock of its own. down/move/up take { x, y, t } in CSS px and seconds; tick(dt) lets springs run and
// says whether anything still moves; `v` holds continuous values a direction draws however it likes.
import { clamp, mix, smooth, rubber, project, Spring, PRESS, MOVE, RELEASE, SETTLE, LEAVE, TRAY } from "./motion.js";
import { allowed, minutes } from "../../contract/check.ts";
import { say } from "../../contract/library.ts";

// A thumb rolls as it lands: under 12 px it is still a press, unless it is plainly on its way (6 px at 300 px/s).
export const SLOP = 12, QUICK = 6, FAST = 300, EASE = 24;
const far = (p, r, pad = 0) => Math.hypot(Math.max(r.x - pad - p.x, 0, p.x - r.x - r.w - pad), Math.max(r.y - pad - p.y, 0, p.y - r.y - r.h - pad));
const none = () => {};

// How fast the thumb was going: the last 90 ms, so a pause before lifting reads as a stop.
class Speed {
  start(p) { this.a = [p]; }
  add(p) { this.a.push(p); while (this.a.length > 2 && p.t - this.a[0].t > 0.09) this.a.shift(); }
  read(t) { const a = this.a[0], b = this.a[this.a.length - 1], d = b.t - a.t; return d < 0.004 || (t != null && t - b.t > 0.08) ? { x: 0, y: 0 } : { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; }
}
export class Hand {
  constructor() { this.held = false; this.moved = false; this.speed = new Speed(); this.springs = []; this.v = {}; }
  spring(x, how) { const s = new Spring(x, how); this.springs.push(s); return s; }
  begin(p) { this.held = true; this.moved = false; this.from = p; this.at = p; this.s0 = 0; this.speed.start(p); }
  go(p) {
    this.at = p; this.speed.add(p); if (this.moved) return;
    const d = Math.hypot(p.x - this.from.x, p.y - this.from.y), v = this.speed.read();
    if (d > SLOP || (d > QUICK && Math.hypot(v.x, v.y) > FAST)) { this.moved = true; this.s0 = d; }
  }
  // How far the thing has been carried. The slop is given back over the next 24 px, so nothing jumps when a press becomes a slide.
  lead(p) { const dx = p.x - this.from.x, dy = p.y - this.from.y, d = Math.hypot(dx, dy); if (!this.moved || d < 1e-6) return { x: 0, y: 0 }; const k = Math.max(0, d - this.s0 * (1 - clamp((d - this.s0) / EASE))) / d; return { x: dx * k, y: dy * k }; }
  // A press that rolled a little and came straight back up is still a tap.
  tapped(p) { return !this.moved || (!!p && Math.hypot(p.x - this.from.x, p.y - this.from.y) < SLOP && p.t - this.from.t < 0.35); }
  tick(dt) { let busy = false; for (const s of this.springs) busy = s.tick(dt) || busy; this.write(); return busy || this.held; }
  write() {}
  key() { return false; }
}

// ---------------------------------------------------------------- a plain press: the bubble's mark, a row, Send, a name
// v: press 0..1, off 0..1 (how far the thumb has slid away)
export class Press extends Hand {
  constructor({ rect, onTap = none, pad = 10 }) { super(); Object.assign(this, { rect, onTap, pad }); this.p = this.spring(0, PRESS); this.v = { press: 0, off: 0 }; }
  down(p) { this.begin(p); this.p.go(1, PRESS); }
  move(p) { this.go(p); this.v.off = clamp(far(p, this.rect, this.pad) / 40); this.p.go(1 - this.v.off); }
  up() { const ok = this.held && this.v.off < 0.5; this.held = false; this.v.off = 0; this.p.go(0, PRESS); if (ok) this.onTap(); }
  cancel() { this.held = false; this.v.off = 0; this.p.go(0); }
  write() { this.v.press = clamp(this.p.x, 0, 1.1); }
}

// ---------------------------------------------------------------- Fork: the pressed end floods, the other drains
// v: a, b 0..1 (how flooded each end is), lean -1..1 (which way the seam is pushed), press, off, x, y (where the flood starts), end (what a lift would choose)
export class Fork extends Hand {
  constructor({ rect, ends, answer = null, onCommit = none, onShow = none }) {
    super(); Object.assign(this, { rect, ends, answer, onCommit, onShow });
    this.p = this.spring(0, PRESS); this.side = this.spring(answer === "a" ? -1 : answer === "b" ? 1 : 0, { d: 0.2, b: 0 });
    this.v = { a: 0, b: 0, lean: 0, press: 0, off: 0, x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, end: answer }; this.write();
  }
  seam() { const { a, b } = this.ends; return a.x + a.w <= b.x + 1 ? { k: "x", at: (a.x + a.w + b.x) / 2 } : { k: "y", at: (a.y + a.h + b.y) / 2 }; }
  aim(p) {
    const s = this.seam(), off = clamp((far(p, this.rect, 14) - 4) / 52), lean = clamp((p[s.k] - s.at) / 20, -1, 1), end = off >= 0.5 ? null : lean < 0 ? "a" : "b";
    this.v.off = off; this.v.x = clamp(p.x, this.rect.x, this.rect.x + this.rect.w); this.v.y = clamp(p.y, this.rect.y, this.rect.y + this.rect.h);
    this.side.go(end || !this.answer ? lean : this.answer === "a" ? -1 : 1, { d: this.answer ? 0.2 : 0.12, b: 0 });
    if (end !== this.v.end) { this.v.end = end; this.onShow(end); }
  }
  down(p) { this.begin(p); this.p.go(1, { d: 0.22, b: 0 }); if (!this.answer) this.side.jump(p[this.seam().k] < this.seam().at ? -1 : 1); this.v.end = undefined; this.aim(p); }
  move(p) { this.go(p); this.aim(p); }
  up() { if (!this.held) return; this.held = false; const end = this.v.end; if (!end) return this.cancel(); this.commit(end); }
  commit(end) { this.answer = end; this.v.end = end; this.v.off = 0; this.side.go(end === "a" ? -1 : 1, { d: 0.2, b: 0 }); this.p.go(0, MOVE); this.onCommit(end); }
  cancel() { this.held = false; this.v.off = 0; this.p.go(0, MOVE); this.side.go(this.answer === "a" ? -1 : this.answer === "b" ? 1 : 0, MOVE); this.v.end = this.answer; this.onShow(this.answer); }
  key(k) {
    if (k === "Enter") { if (this.v.end) this.commit(this.v.end); return !!this.v.end; }
    const end = k === "ArrowLeft" || k === "ArrowUp" ? "a" : k === "ArrowRight" || k === "ArrowDown" ? "b" : null; if (!end) return false;
    const r = this.ends[end]; this.v.x = r.x + r.w / 2; this.v.y = r.y + r.h / 2; if (!this.p.to) this.side.jump(end === "a" ? -1 : 1);
    this.p.go(1, { d: 0.22, b: 0 }); this.side.go(end === "a" ? -1 : 1, { d: 0.2, b: 0 }); this.v.end = end; this.onShow(end); return true;
  }
  // an end already chosen stays flooded; pressing the other one runs the flood across the seam
  write() { const v = this.v, on = this.answer ? 1 : clamp(this.p.x) * (1 - smooth(v.off)); v.press = clamp(this.p.x); v.lean = this.side.x * on; v.a = on * clamp(-this.side.x); v.b = on * clamp(this.side.x); }
}

// ---------------------------------------------------------------- Slide: a bead on a rail, between walls that push back
// v: x, lift (0 on the rail, 1 off its end), press, off, stop (index), value, show 0..1 (the value above the finger), push -1..1,
//    walls [{ x (its face now), rest (its face untouched), give, hit 0..1, from, to, ...wall }], stops [{ x, value, open }], y
export class Slide extends Hand {
  constructor({ rect, hit = null, piece, answer = null, r = 15, y = null, fit = null, calm = false, onCommit = none, onShow = none, onTick = none, onThud = none, onWall = none }) {
    super(); Object.assign(this, { rect, hit, piece, r, fit, calm, onCommit, onShow, onTick, onThud, onWall });
    this.b = this.spring(0, PRESS); this.kick = this.spring(0, { d: 0.2, b: 0.35 }); this.p = this.spring(0, PRESS); this.show = this.spring(0, { d: 0.2, b: 0 }); this.up_ = this.spring(0, { d: 0.26, b: 0 });
    this.v = { x: 0, lift: 1, press: 0, off: 0, stop: -1, value: null, show: 0, push: 0, walls: [], stops: [], y: y ?? rect.y + rect.h * 0.5, x0: 0, x1: 0 };
    this.answer = answer; this.layout();
    const k = answer != null ? piece.rail.indexOf(answer) : -1; this.stop = k; this.b.jump(k >= 0 ? this.X(k) : this.rest); this.up_.jump(k >= 0 ? 0 : 1); this.v.stop = k; this.v.value = k >= 0 ? answer : null; this.write();
  }
  X(i) { return this.first + i * this.gap; }
  layout(walls = this.piece.walls) {
    const { rail } = this.piece, { rect, r } = this, before = walls.some((w) => w.side === "before"), after = walls.some((w) => w.side === "after");
    // it waits off the end no wall stands at; with a wall at both, off the far end, and it is lifted over
    this.side = after && !before ? -1 : 1;
    const edge = r + 2; this.x0 = rect.x + edge; this.x1 = rect.x + rect.w - edge; this.gap = (this.x1 - this.x0) / Math.max(1, rail.length - 1); this.first = this.x0;
    this.open = rail.map((v) => allowed(walls, v, rail)); this.lo = this.open.indexOf(true); this.hi = this.open.lastIndexOf(true);
    // Her words stand on a wall's flap, between its face and the screen's edge. A wall near the end it closes ("before
    // Wednesday" on a week that ends on Thursday) would leave them no room, so the stops close up away from it. fit: the
    // first stop a "before" wall may stand at, the last an "after" wall may. On a wide window (capLo, capHi) it is the other way
    // round: a wall may not stand further in than a third of the rail, and the closed stops close up behind it.
    if (this.fit && this.hi > this.lo) {
      const a0 = this.X(this.lo), b0 = this.X(this.hi), f = this.fit; let a = before && a0 < f.lo ? f.lo : a0, b = after && b0 > f.hi ? f.hi : b0;
      if (f.capLo != null) { if (before) a = Math.min(a, f.capLo); if (after) b = Math.max(b, f.capHi); }
      if ((a !== a0 || b !== b0) && b - a >= (this.hi - this.lo) * 12) { this.gap = (b - a) / (this.hi - this.lo); this.first = a - this.lo * this.gap; }
    }
    // parked over the rail's end, lifted clear of it. With a wall at each end it waits lifted over the last open stop, so it
    // covers neither wall's words
    this.rest = before && after ? this.X(this.hi) : this.side > 0 ? this.x1 : this.x0;
    this.v.x0 = this.x0; this.v.x1 = this.x1; this.v.stops = rail.map((value, i) => ({ x: this.X(i), value, open: this.open[i], says: say(value) }));
    // One wall stands on each side: the one that binds. A place that opens at nine stands behind her "not before three";
    // where they agree, hers. n is the wall's place in piece.walls, where its words and its sound are.
    const at = (v) => (/:/.test(v) ? minutes(v) : rail.indexOf(v)), more = (x, w) => (w.side === "before" ? at(x.at) > at(w.at) : at(x.at) < at(w.at));
    const beats = (x, j, w, i) => x.side === w.side && (more(x, w) || (at(x.at) === at(w.at) && ((x.by === "her") !== (w.by === "her") ? x.by === "her" : j < i)));
    const binds = (w, i) => w.side !== "on" && !walls.some((x, j) => j !== i && beats(x, j, w, i));
    const old = this.v.walls;
    this.v.walls = walls.map((w, n) => [w, n]).filter(([w, n]) => binds(w, n)).map(([w, n]) => {
      const i = this.piece.rail.indexOf(w.at), k = w.side === "before" ? (i >= 0 ? i : this.lo) : i >= 0 ? i : this.hi, rest = w.side === "before" ? this.X(k) - r : this.X(k) + r, tight = w.side === "before" ? k === this.lo : k === this.hi;
      return { ...w, rest, x: rest, from: w.side === "before" ? rect.x : rest, to: w.side === "before" ? rest : this.x1 + edge, dir: w.side === "before" ? -1 : 1, tight, give: 0, hit: 0, n, flash: old.find((o) => o.n === n)?.flash ?? this.spring(0, { d: 0.5, b: 0 }) };
    });
  }
  // the hours arrived: the wall is there, and a bead that stood behind it has to move
  rewall(piece) { this.piece = piece; this.layout(piece.walls); if (this.answer != null && !allowed(piece.walls, this.answer, piece.rail)) { this.answer = null; this.stop = -1; this.b.go(this.rest, SETTLE); this.up_.go(1, MOVE); this.v.stop = -1; this.v.value = null; } }
  nearest(x) { let best = this.lo, d = 1e9; for (let i = 0; i < this.open.length; i++) if (this.open[i] && Math.abs(this.X(i) - x) < d) { d = Math.abs(this.X(i) - x); best = i; } return best; }
  aim(p, fx = p.x) {
    const lo = this.X(this.lo), hi = this.X(this.hi), off = clamp((far(p, this.hit ?? this.rect, 24) - 4) / 64), was = this.over ?? 0; this.v.off = off;
    const want = fx, over = want < lo ? want - lo : want > hi ? want - hi : 0; this.over = over;
    const wall = over ? this.v.walls.find((w) => w.tight && Math.sign(over) === w.dir) : null;
    let x;
    if (over) x = (over < 0 ? lo : hi) + (wall ? rubber(over, 15, 0.42) : rubber(over, 10, 0.3));
    else { // soft notches: it leans towards each stop and runs between them
      const i = (want - this.first) / this.gap, k = Math.round(i), f = i - k, soft = Math.min(1, this.gap / 14); x = this.first + (k + mix(f, Math.sign(f) * 0.5 * Math.pow(2 * Math.abs(f), 2), 0.7 * soft)) * this.gap;
    }
    // meeting the wall: a thud as hard as the thumb was fast, and the bead is knocked back
    if (wall && off < 0.5 && (!was || this.armed)) { const fast = Math.abs(this.speed.read().x), force = clamp(0.3 + fast / 1100); this.armed = false; this.kick.v -= wall.dir * (110 + 260 * force); this.kick.to = 0; if (this.kick.x === 0) this.kick.x = 1e-4; this.calm ? wall.flash.jump(0) : wall.flash.jump(1).go(0); this.onThud(force, wall); }
    if (!over || Math.abs(over) < 3) this.armed = true;
    const stop = off >= 0.5 ? -1 : this.nearest(over ? (over < 0 ? lo : hi) : want);
    if (stop !== this.stop) { const first = this.stop < 0; this.stop = stop; if (stop >= 0) { this.v.value = this.piece.rail[stop]; if (!first || off === 0) this.onTick(stop, first); } this.onShow(stop >= 0 ? this.piece.rail[stop] : null); }
    this.target = mix(x, this.rest, smooth(off));
    this.up_.go(smooth(off), { d: 0.24, b: 0 });
  }
  down(p) {
    this.begin(p); this.over = 0; this.armed = true; this.target = this.b.x; this.slip = null;
    // the closed side of a wall, untouched by a slide, is the wall itself
    this.onWallAt = this.v.walls.find((w) => (w.dir < 0 ? p.x < w.rest - 4 : p.x > w.rest + 4)) ?? null;
    if (this.onWallAt && Math.abs(p.x - this.b.x) > 30) { if (!this.calm) this.onWallAt.flash.jump(0.6).go(0); return; }
    this.onWallAt = null; this.grab(p);
  }
  grab(p) { this.grabbed = true; this.fx = this.lx = p.x; this.p.go(1, PRESS); this.show.go(1); this.slip = this.b.x; this.aim(p); this.catch = this.catch ?? this.spring(0, { d: 0.17, b: 0 }); this.catch.jump(this.b.x - this.target); this.catch.go(0, { d: 0.17, b: 0 }); }
  move(p) {
    this.go(p); if (this.onWallAt) { if (!this.moved) return; this.onWallAt = null; this.grab(p); return; } if (!this.grabbed) return;
    // a deliberate crawl moves it half as far as the thumb: one stop for every 25 px or so
    const slow = mix(0.5, 1, smooth((Math.abs(this.speed.read().x) - 120) / 120)); this.fx += (p.x - this.lx) * slow; this.lx = p.x; this.aim(p, this.fx);
  }
  up(p) {
    if (!this.held) return; this.held = false;
    if (this.onWallAt) { const w = this.onWallAt; this.onWallAt = null; return this.onWall(w); }
    const was = this.b.x; this.grabbed = false; if (this.catch) this.catch.jump(0); this.p.go(0, PRESS);
    if (this.stop < 0 || (!this.moved && Math.abs(this.from.y - this.v.y) > 28)) return this.cancel(); // a tap commits only on the rail itself
    const v = clamp(this.speed.read(p?.t).x, -900, 900); this.b.x = was; this.over = 0; this.commit(this.stop, v);
  }
  commit(k, v = 0) { this.stop = k; this.answer = this.piece.rail[k]; this.v.value = this.answer; this.v.stop = k; this.v.off = 0; this.b.go(this.X(k), { d: 0.24, b: 0.12 }, v * 0.5); this.up_.go(0); this.show.go(0, { d: 0.4, b: 0 }); this.onCommit(this.answer); }
  cancel() {
    this.held = this.grabbed = false; this.onWallAt = null; if (this.catch) this.catch.jump(0); const k = this.answer != null ? this.piece.rail.indexOf(this.answer) : -1;
    this.stop = k; this.v.off = 0; this.over = 0; this.b.go(k >= 0 ? this.X(k) : this.rest, SETTLE); this.up_.go(k >= 0 ? 0 : 1, MOVE); this.p.go(0); this.show.go(0); this.v.value = k >= 0 ? this.answer : null; this.onShow(this.v.value);
  }
  key(k) {
    if (k === "Enter") { if (this.stop >= 0) this.commit(this.stop); return this.stop >= 0; }
    const d = k === "ArrowLeft" || k === "ArrowDown" ? -1 : k === "ArrowRight" || k === "ArrowUp" ? 1 : 0; if (!d) return false;
    let n = this.stop < 0 ? (this.side > 0 && !this.v.walls.some((w) => w.dir < 0) && d < 0 ? this.hi : this.lo) : this.stop + d; while (n >= 0 && n < this.open.length && !this.open[n] && n > this.lo && n < this.hi) n += d;
    this.show.go(1); this.up_.go(0); this.p.go(0.6);
    if (n < this.lo || n > this.hi) { const w = this.v.walls.find((w) => w.tight && w.dir === d); this.kick.x = this.kick.x || 1e-4; this.kick.v += d * 170; this.kick.to = 0; if (w) { if (!this.calm) w.flash.jump(1).go(0); this.onThud(0.6, w); } return true; }
    this.stop = n; this.v.value = this.piece.rail[n]; this.b.go(this.X(n), { d: 0.14, b: 0 }); this.onTick(n, false); this.onShow(this.v.value); return true;
  }
  write() {
    const v = this.v; if (this.grabbed) { this.b.x = this.b.to = this.target + (this.catch?.x ?? 0); this.b.v = 0; }
    v.x = this.b.x + this.kick.x; v.press = clamp(this.p.x, 0, 1.1); v.show = clamp(this.show.x); v.lift = clamp(this.up_.x); v.stop = this.stop; v.push = this.grabbed && this.over ? Math.sign(this.over) * (1 - Math.exp(-Math.abs(this.over) / 55)) * (1 - v.off) : 0;
    const on = v.lift < 0.5; // a wall gives exactly as far as the bead leans into it, so they never overlap
    for (const w of v.walls) { const lean = w.tight && on ? (w.dir < 0 ? Math.min(0, v.x - this.r - w.rest) : Math.max(0, v.x + this.r - w.rest)) : 0; w.give = lean; w.x = w.rest + lean; w.hit = clamp(w.flash.x); }
  }
}

// ---------------------------------------------------------------- Beads: a wire for each name, three places on it
// v.beads [{ name, x, y, at -1..1 (continuous), place -1|0|1, press, left, mid, right }], v.across [names], v.all (every name has moved)
export class Beads extends Hand {
  constructor({ rect, names, answer = null, r = 48, onCommit = none, onShow = none, onTick = none }) {
    super(); Object.assign(this, { rect, names, r, onCommit, onShow, onTick, pick: 0 });
    const h = rect.h / names.length; this.left = rect.x + r; this.right = rect.x + rect.w - r; this.mid = (this.left + this.right) / 2;
    this.v = { beads: names.map((name, i) => { const place = answer ? (answer[name] ? 1 : -1) : 0; return { name, place, at: place, x: 0, y: rect.y + h * (i + 0.5), press: 0, left: this.left, mid: this.mid, right: this.right, s: this.spring(this.spot(place), RELEASE), p: this.spring(0, PRESS) }; }), across: [], all: !!answer, held: -1 };
    this.write(); this.count();
  }
  spot(place) { return place < 0 ? this.left : place > 0 ? this.right : this.mid; }
  count() { const b = this.v.beads; this.v.across = b.filter((q) => q.place > 0).map((q) => q.name); this.v.all = b.every((q) => q.place); }
  place(x, b) { const s = (this.right - this.left) / 2; return x < this.mid - s * 0.34 ? -1 : x > this.mid + s * 0.34 ? 1 : 0; }
  down(p) { this.begin(p); const h = this.rect.h / this.names.length, i = clamp(Math.floor((p.y - this.rect.y) / h), 0, this.names.length - 1), b = (this.b = this.v.beads[i]); this.pick = i; this.v.held = i; b.p.go(1, PRESS); this.x0 = b.s.x; this.was = b.place; b.s.go(b.s.x, null, 0); this.away = 0; }
  move(p) {
    this.go(p); if (!this.b || !this.moved) return; const b = this.b, want = this.x0 + this.lead(p).x; this.away = clamp((far(p, this.rect, 28) - 4) / 60);
    let x = want < this.left ? this.left + rubber(want - this.left, 22) : want > this.right ? this.right + rubber(want - this.right, 22) : want;
    x = mix(x, this.spot(this.was), smooth(this.away)); b.s.x = b.s.to = x; b.s.v = 0;
    const n = this.away > 0.5 ? this.was : this.place(x); if (n !== b.place) { b.place = n; this.count(); this.onTick(this.pick, n); this.onShow(this.v.across, this.v.all); }
  }
  up(p) {
    if (!this.held) return; this.held = false; const tap = this.tapped(p), b = this.b, v = tap ? 0 : this.speed.read(p?.t).x; b.p.go(0, PRESS); this.v.held = -1;
    const n = tap ? (this.was > 0 ? -1 : 1) : this.away > 0.5 ? this.was : this.place(b.s.x + project(v, 0.994)); this.send(b, n, v);
  }
  send(b, n, v = 0) { const hop = n !== b.place; b.place = n; b.s.go(this.spot(n), RELEASE, clamp(v, -2600, 2600)); if (hop) this.onTick(this.v.beads.indexOf(b), n); this.count(); this.onShow(this.v.across, this.v.all); if (this.v.all) this.onCommit(Object.fromEntries(this.v.beads.map((q) => [q.name, q.place > 0]))); }
  cancel() { if (!this.held) return; this.held = false; this.v.held = -1; this.b.p.go(0); this.b.place = this.was; this.b.s.go(this.spot(this.was), SETTLE); this.count(); this.onShow(this.v.across, this.v.all); }
  key(k) {
    const b = this.v.beads; if (k === "ArrowUp" || k === "ArrowDown") { this.pick = clamp(this.pick + (k === "ArrowDown" ? 1 : -1), 0, b.length - 1); b.forEach((q, i) => q.p.go(i === this.pick ? 0.6 : 0)); return true; }
    if (k !== "ArrowLeft" && k !== "ArrowRight" && k !== "Enter") return false;
    if (k === "Enter" && this.v.all) { this.send(b[this.pick], b[this.pick].place); return true; }
    const q = b[this.pick]; this.send(q, k === "ArrowLeft" ? -1 : 1); q.p.go(0); if (!this.v.all) { this.pick = b.findIndex((w) => !w.place); b[this.pick].p.go(0.6); } return true;
  }
  write() { for (const b of this.v.beads) { b.x = b.s.x; b.at = clamp((b.x - this.mid) / (this.right - this.mid), -1.1, 1.1); b.press = clamp(b.p.x, 0, 1.1); } }
}

// ---------------------------------------------------------------- Carry: Keep, and putting an open piece back on her line
// v: press, dx, dy, near 0..1 (how close to the kept line), armed (a lift would drop it), moved
export class Carry extends Hand {
  constructor({ rect, goal, onTap = none, onDrop = none, onArm = none }) {
    super(); Object.assign(this, { rect, goal, onTap, onDrop, onArm }); this.x = this.spring(0, SETTLE); this.y = this.spring(0, SETTLE); this.p = this.spring(0, PRESS); this.n = this.spring(0, { d: 0.22, b: 0 });
    this.v = { press: 0, dx: 0, dy: 0, near: 0, armed: false, moved: false };
  }
  down(p) { this.begin(p); this.p.go(1, PRESS); this.ox = this.x.x; this.oy = this.y.x; this.x.go(this.ox, null, 0); this.y.go(this.oy, null, 0); this.v.moved = false; }
  move(p) {
    this.go(p); if (!this.moved) return; this.v.moved = true; const d = this.lead(p), dx = d.x + this.ox, dy = d.y + this.oy;
    this.x.x = this.x.to = dx; this.y.x = this.y.to = dy < 0 ? rubber(dy, 60) : dy; this.x.v = this.y.v = 0;
    const gap = this.goal - p.y, armed = gap < (this.v.armed ? 84 : 62); this.n.go(clamp(1 - (gap - 50) / 130)); if (armed !== this.v.armed) { this.v.armed = armed; this.onArm(armed); }
  }
  up(p) {
    if (!this.held) return; this.held = false; this.p.go(0, PRESS); if (this.tapped(p)) { this.v.armed = false; this.n.go(0); this.x.go(0, SETTLE); this.y.go(0, SETTLE); return this.onTap(); }
    const v = this.speed.read(p?.t), lands = this.v.armed || (v.y > 500 && p.y + project(v.y) > this.goal - 40); this.v.armed = false;
    if (lands) return this.onDrop(v); this.n.go(0); this.x.go(0, SETTLE, v.x); this.y.go(0, SETTLE, v.y);
  }
  cancel() { this.held = false; this.v.armed = false; this.p.go(0); this.n.go(0); this.x.go(0, SETTLE); this.y.go(0, SETTLE); }
  key(k) { if (k !== "Enter") return false; this.onTap(); return true; }
  write() { const v = this.v; v.press = clamp(this.p.x, 0, 1.1); v.dx = this.x.x; v.dy = this.y.x; v.near = clamp(this.n.x); }
}

// ---------------------------------------------------------------- Toss: a tap plays the bubble, a throw is gone
// v: press, dx, dy, turn (radians), armed, gone
export class Toss extends Hand {
  constructor({ rect, bounds, axis = null, calm = false, onTap = none, onGone = none }) { super(); Object.assign(this, { rect, bounds, axis, calm, onTap, onGone }); this.x = this.spring(0, SETTLE); this.y = this.spring(0, SETTLE); this.p = this.spring(0, PRESS); this.r = this.spring(0, SETTLE); this.v = { press: 0, dx: 0, dy: 0, turn: 0, armed: false, gone: false }; }
  down(p) { if (this.fly) return; this.begin(p); this.p.go(1, PRESS); this.ox = this.x.x; this.oy = this.y.x; this.arm = clamp((p.y - this.rect.y) / this.rect.h - 0.5, -0.5, 0.5); }
  move(p) {
    if (!this.held) return; this.go(p); if (!this.moved) return; const d = this.lead(p), dx = d.x + this.ox, dy = this.axis === "x" ? 0 : d.y + this.oy; this.x.x = this.x.to = dx; this.y.x = this.y.to = dy; this.x.v = this.y.v = 0;
    this.r.x = this.r.to = this.axis ? 0 : clamp(-dx * 0.0011 * (this.arm < 0 ? -1 : 1), -0.3, 0.3); this.v.armed = Math.hypot(dx, dy) > 200; // by distance only
  }
  up(p) {
    if (!this.held) return; this.held = false; this.p.go(0, PRESS); if (this.tapped(p)) { this.v.armed = false; this.x.go(0, SETTLE); this.y.go(0, SETTLE); this.r.go(0, SETTLE); return this.onTap(); }
    const v = this.speed.read(p?.t); if (this.axis === "x") v.y = 0; const s = Math.hypot(v.x, v.y), away = v.x * this.x.x + v.y * this.y.x > 0;
    if ((this.v.armed && (away || s < 200)) || (s > 1400 && away)) {
      if (this.calm) { this.v.gone = true; this.onGone(); return; } const d = Math.hypot(this.x.x, this.y.x) || 1, k = Math.max(s, 1500); this.fly = s > 400 ? { x: (v.x / s) * k, y: (v.y / s) * k, r: this.r.x * 4 } : { x: (this.x.x / d) * k, y: (this.y.x / d) * k, r: this.r.x * 4 }; return; }
    this.v.armed = false; this.x.go(0, SETTLE, v.x); this.y.go(0, SETTLE, v.y); this.r.go(0, SETTLE);
  }
  cancel() { this.held = false; this.v.armed = false; this.p.go(0); this.x.go(0); this.y.go(0); this.r.go(0); }
  tick(dt) {
    if (this.fly) { for (const [s, k] of [[this.x, "x"], [this.y, "y"], [this.r, "r"]]) s.x = s.to = s.x + this.fly[k] * dt; this.write(); const b = this.rect, c = this.bounds; if (b.x + this.x.x > c.w + 60 || b.x + b.w + this.x.x < -60 || b.y + this.y.x > c.h + 60 || b.y + b.h + this.y.x < -60) { this.fly = null; this.v.gone = true; this.onGone(); return false; } return true; }
    return super.tick(dt);
  }
  key(k) { if (k !== "Enter") return false; this.onTap(); return true; }
  write() { const v = this.v; v.press = clamp(this.p.x, 0, 1.1); v.dx = this.x.x; v.dy = this.y.x; v.turn = this.r.x; }
}

// ---------------------------------------------------------------- Hold: the empty bubble. Press and it listens, lift and it plays back.
// v: press, held 0..1, level 0..1 (how loud you are), shake (px)
export class Hold extends Hand {
  constructor({ rect, onStart = none, onStop = none, onTap = none }) { super(); Object.assign(this, { rect, onStart, onStop, onTap }); this.p = this.spring(0, PRESS); this.h = this.spring(0, TRAY); this.s = this.spring(0, { d: 0.16, b: 0.72 }); this.v = { press: 0, held: 0, level: 0, shake: 0 }; this.time = 0; }
  down(p) { this.begin(p); this.time = 0; this.p.go(1, PRESS); }
  move(p) { this.go(p); }
  up() { if (!this.held) return; this.held = false; this.p.go(0, PRESS); this.h.go(0, MOVE); this.v.level = 0; this.live ? this.onStop(this.time) : this.onTap(); this.live = false; }
  cancel() { this.held = false; this.live = false; this.p.go(0); this.h.go(0); this.onStop(0); }
  refuse() { this.s.x = 0.01; this.s.go(0, null, 340); this.held = this.live = false; this.p.go(0); this.h.go(0); }
  tick(dt) { if (this.held) { this.time += dt; if (!this.live && this.time > 0.22) { this.live = true; this.h.go(1); this.onStart(); } } return super.tick(dt); }
  write() { this.v.press = clamp(this.p.x, 0, 1.1); this.v.held = clamp(this.h.x); this.v.shake = this.s.x; }
}
