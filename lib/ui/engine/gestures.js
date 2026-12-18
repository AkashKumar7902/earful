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

// ---------------------------------------------------------------- Slide: a strip of tags, one for each time or day still open
// It is the Fork with as many ends as there are open stops: press floods the tag under the thumb, sliding moves the flood,
// lift answers. A stop her limit or a place's hours close is not on the strip at all. Where the strip stops for one is its
// torn end, and whoever set that end says so under it (caps): never a thing shaped like an answer.
// v: tags [{ value, says, x, y, w, h, row, first, last (of its row), flood 0..1, fx, fy (where its flood starts) }], pick (the tag
//    flooded now, or -1), thin 0..1 (the others give way), show 0..1 (the value over the thumb), held,
//    caps [{ side, by, text, at, n (its place in piece.walls), rect, hit 0..1 }]
export class Slide extends Hand {
  constructor({ rect, th = 60, per = 6, caps = null, piece, answer = null, calm = false, onCommit = none, onShow = none, onTick = none, onThud = none, onWall = none }) {
    super(); Object.assign(this, { rect, th, per, capBox: caps, piece, calm, onCommit, onShow, onTick, onThud, onWall, answer });
    this.thin = this.spring(0, { d: 0.2, b: 0 }); this.show = this.spring(0, PRESS); this.v = { tags: [], caps: [], pick: -1, thin: 0, show: 0, held: false, value: null };
    this.pick = -1; this.layout(); this.write();
  }
  layout(walls = this.piece.walls) {
    const { rail } = this.piece, { rect, th, per } = this, open = rail.filter((v) => allowed(walls, v, rail)), n = open.length, rows = Math.max(1, Math.ceil(n / per)), w = rect.w / Math.max(1, Math.min(per, n)), old = this.v.tags;
    this.w = w; this.n = n; this.rows = rows;
    this.v.tags = open.map((value, i) => { const row = Math.floor(i / per), col = i % per, x = rect.x + col * w, y = rect.y + row * (th + 6), was = old.find((t) => t.value === value);
      return { value, says: say(value), i, row, x, y, w, h: th, first: col === 0, last: col === per - 1 || i === n - 1, flood: 0, fx: was?.fx ?? x + w / 2, fy: was?.fy ?? y + th / 2, s: was?.s ?? this.spring(0, { d: 0.22, b: 0 }) }; });
    this.chosen = this.answer != null ? open.indexOf(this.answer) : -1; if (this.chosen < 0) this.answer = null;
    // One end is said on each side: by the wall that binds there. A place that opens at nine stands behind her "not before
    // three"; where they agree, hers. n is the wall's place in piece.walls, where its words and its sound are.
    const at = (v) => (/:/.test(v) ? minutes(v) : rail.indexOf(v)), more = (x, y) => (y.side === "before" ? at(x.at) > at(y.at) : at(x.at) < at(y.at));
    const beats = (x, j, y, i) => x.side === y.side && (more(x, y) || (at(x.at) === at(y.at) && ((x.by === "her") !== (y.by === "her") ? x.by === "her" : j < i)));
    const C = this.capBox, both = ["before", "after"].every((side) => walls.some((x) => x.side === side)), was = this.v.caps;
    this.v.caps = !C ? [] : walls.map((x, k) => [x, k]).filter(([x, k]) => x.side !== "on" && !walls.some((y, j) => j !== k && beats(y, j, x, k))).map(([x, k]) => {
      const left = x.side === "before", cut = both ? rect.x + rect.w * 0.6 : left ? rect.x + rect.w + 20 : rect.x - 20;
      return { ...x, n: k, hit: 0, rect: left ? { x: 0, y: C.y - 4, w: cut, h: C.h + 6 } : { x: cut, y: C.y - 4, w: rect.x * 2 + rect.w - cut, h: C.h + 6 }, flash: was.find((o) => o.n === k)?.flash ?? this.spring(0, { d: 0.5, b: 0 }) }; });
  }
  // the hours arrived: the strip stops where the place does, and an answer past that is no answer
  rewall(piece) { this.piece = piece; this.layout(piece.walls); this.pick = -1; }
  // the tag under a point, or -1 when the thumb has slid away from the strip
  under(p) {
    const r = this.rect, h = this.rows * (this.th + 6) - 6; if (!this.n || far(p, { x: r.x, y: r.y, w: r.w, h }, 14) > 30) return -1;
    const row = clamp(Math.floor((p.y - r.y + 3) / (this.th + 6)), 0, this.rows - 1), last = Math.min(this.n, (row + 1) * this.per) - 1; return clamp(row * this.per + Math.floor((p.x - r.x) / this.w), row * this.per, last);
  }
  aim(p) {
    const r = this.rect, i = this.under(p), past = i < 0 ? 0 : p.x < r.x - 10 ? -1 : p.x > r.x + r.w + 10 ? 1 : 0;
    // past an end of the strip: a knuckle on card, and whoever set that end says so
    if (past && this.armed) { this.armed = false; this.knock(past, clamp(0.3 + Math.abs(this.speed.read().x) / 1100)); } if (!past) this.armed = true;
    const t = this.v.tags[i]; if (t && (i !== this.pick || t.s.x < 0.3)) { t.fx = clamp(p.x, t.x, t.x + t.w); t.fy = clamp(p.y, t.y, t.y + t.h); }
    if (i !== this.pick) { this.pick = i; if (t) this.onTick(i); this.onShow(t ? t.value : null); }
  }
  knock(dir, force = 0.5) { const c = this.v.caps.find((x) => (x.side === "before") === dir < 0) ?? null; if (c && !this.calm) c.flash.jump(1).go(0); this.onThud(force, c); }
  // a touch under the strip, on the words of whoever set an end, is that end: she says it. It never chooses the tag above it
  down(p) { this.begin(p); this.armed = true; this.cap = p.y > this.rect.y + this.rows * (this.th + 6) - 2 ? this.v.caps.find((c) => far(p, c.rect) < 1) ?? null : null; if (this.cap) return; this.keyed = false; this.pick = -1; this.aim(p); }
  move(p) { this.go(p); if (!this.cap) this.aim(p); }
  up(p) {
    if (!this.held) return; this.held = false;
    if (this.cap) { const c = this.cap; this.cap = null; if (!p || far(p, c.rect, 8) < 1) { if (!this.calm) c.flash.jump(1).go(0); this.onWall(c); } return; }
    if (this.pick < 0) return this.cancel(); this.commit(this.pick);
  }
  commit(i) { const t = this.v.tags[i]; if (!t) return; this.answer = t.value; this.chosen = i; this.pick = -1; this.keyed = false; this.onCommit(t.value); }
  cancel() { this.held = false; this.cap = null; this.keyed = false; if (this.pick !== -1) { this.pick = -1; this.onShow(this.answer); } }
  key(k) {
    if (k === "Enter") { if (!this.keyed || this.pick < 0) return false; this.commit(this.pick); return true; }
    const d = k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : this.rows > 1 ? (k === "ArrowUp" ? -this.per : k === "ArrowDown" ? this.per : 0) : k === "ArrowDown" ? -1 : k === "ArrowUp" ? 1 : 0; if (!d || !this.n) return false;
    const from = this.keyed ? this.pick : this.chosen, i = from < 0 ? (d > 0 ? 0 : this.n - 1) : from + d; this.keyed = true;
    if (i < 0 || i >= this.n) { this.pick = from; this.knock(Math.sign(d), 0.6); return true; }
    const t = this.v.tags[i]; t.fx = t.x + t.w / 2; t.fy = t.y + t.h / 2; this.pick = i; this.onTick(i); this.onShow(t.value); return true;
  }
  // an answer already given stays flooded until another tag is under the thumb
  get on() { return this.held || this.keyed ? this.pick : this.chosen; }
  tick(dt) { const on = this.on; this.v.tags.forEach((t, i) => t.s.go(i === on ? 1 : 0)); this.thin.go(on >= 0 ? 1 : 0); this.show.go(this.held && !this.cap && this.pick >= 0 ? 1 : 0); return super.tick(dt); }
  write() { const v = this.v, on = this.on; for (const t of v.tags) t.flood = clamp(t.s.x); for (const c of v.caps) c.hit = clamp(c.flash.x); v.pick = on; v.thin = clamp(this.thin.x); v.show = clamp(this.show.x); v.held = this.held && !this.cap; v.value = on >= 0 ? v.tags[on]?.value ?? null : null; }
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
