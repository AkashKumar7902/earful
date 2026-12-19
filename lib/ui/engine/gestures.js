// One rule for the hand: press shows, slide refines, lift commits, slide off cancels.
// No DOM, no drawing, no clock of its own. down/move/up take { x, y, t } in CSS px and seconds; tick(dt) lets springs run and
// says whether anything still moves; `v` holds continuous values a direction draws however it likes.
import { clamp, mix, smooth, rubber, project, Spring, Glide, Run, Nudge, PRESS, MOVE, RELEASE, SETTLE, LEAVE, TRAY } from "./motion.js";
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
  constructor({ rect, th = 60, per = 6, caps = null, word = null, clear = 12, piece, answer = null, calm = false, onCommit = none, onShow = none, onTick = none, onThud = none, onWall = none }) {
    super(); Object.assign(this, { rect, th, per, capBox: caps, word, clear, piece, calm, onCommit, onShow, onTick, onThud, onWall, answer });
    this.thin = this.spring(0, { d: 0.2, b: 0 }); this.show = this.spring(0, PRESS); this.v = { tags: [], caps: [], pick: -1, thin: 0, show: 0, held: false, value: null };
    this.pick = -1; this.layout(); this.write();
  }
  layout(walls = this.piece.walls) {
    const { rail } = this.piece, { rect, th, per } = this, open = rail.filter((v) => allowed(walls, v, rail)), n = open.length, rows = Math.max(1, Math.ceil(n / per)), w = rect.w / Math.max(1, Math.min(per, n)), old = this.v.tags;
    this.w = w; this.n = n; this.rows = rows;
    // Days: a tag is as wide as its name needs, so every name has the same clear room on either side of it (Wednesday is
    // not Friday). Where the whole names do not all stand that way with `clear` px a side, every day is its first three
    // letters and the tags are equal again: never one name cut short beside whole ones. Hours are all one width.
    const names = open.map(say), day = this.piece.unit === "day" && !!this.word, wide = day ? names.map(this.word) : null, each = day ? (rect.w - wide.reduce((a, b) => a + b, 0)) / Math.max(1, n) : 0;
    const whole = day && (rows === 1 && n > 1 ? each >= 2 * this.clear : wide.every((x) => x <= w - 2 * this.clear)), own = whole && rows === 1 && n > 1; let left = rect.x;
    this.v.tags = open.map((value, i) => { const row = Math.floor(i / per), col = i % per, tw = own ? wide[i] + each : w, x = own ? left : rect.x + col * w, y = rect.y + row * (th + 6), was = old.find((t) => t.value === value); left += tw;
      return { value, says: names[i], label: day ? (whole ? names[i] : names[i].slice(0, 3)) : null, i, row, x, y, w: tw, h: th, first: col === 0, last: col === per - 1 || i === n - 1, flood: 0, fx: was?.fx ?? x + tw / 2, fy: was?.fy ?? y + th / 2, s: was?.s ?? this.spring(0, { d: 0.22, b: 0 }) }; });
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
    const row = clamp(Math.floor((p.y - r.y + 3) / (this.th + 6)), 0, this.rows - 1), last = Math.min(this.n, (row + 1) * this.per) - 1; let i = row * this.per; while (i < last && p.x >= this.v.tags[i].x + this.v.tags[i].w) i++; return i;
  }
  aim(p) {
    const r = this.rect, i = this.under(p), past = i < 0 ? 0 : p.x < r.x - 10 ? -1 : p.x > r.x + r.w + 10 ? 1 : 0;
    // past an end of the strip: a knuckle on card, and whoever set that end says so
    if (past && this.armed) { this.armed = false; this.knock(past, clamp(0.3 + Math.abs(this.speed.read().x) / 1100)); } if (!past) this.armed = true;
    const t = this.v.tags[i]; if (t && (i !== this.pick || t.s.x < 0.3)) { t.fx = clamp(p.x, t.x, t.x + t.w); t.fy = clamp(p.y, t.y, t.y + t.h); }
    // the tag the thumb has left drains towards the thumb, out by the edge it left by: never to a dot in its middle
    const o = this.v.tags[this.pick]; if (o && i !== this.pick) { o.fx = clamp(p.x, o.x, o.x + o.w); o.fy = clamp(p.y, o.y, o.y + o.h); }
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
    const t = this.v.tags[i], o = this.v.tags[from]; t.fx = t.x + t.w / 2; t.fy = t.y + t.h / 2; if (o && o.row === t.row) o.fx = d > 0 ? o.x + o.w : o.x; this.pick = i; this.onTick(i); this.onShow(t.value); return true;
  }
  // an answer already given stays flooded until another tag is under the thumb
  get on() { return this.held || this.keyed ? this.pick : this.chosen; }
  tick(dt) { const on = this.on; this.v.tags.forEach((t, i) => t.s.go(i === on ? 1 : 0)); this.thin.go((this.held || this.keyed) && on >= 0 ? 1 : 0); this.show.go(this.held && !this.cap && this.pick >= 0 ? 1 : 0); return super.tick(dt); }
  write() { const v = this.v, on = this.on; for (const t of v.tags) t.flood = clamp(t.s.x); for (const c of v.caps) c.hit = clamp(c.flash.x); v.pick = on; v.thin = clamp(this.thin.x); v.show = clamp(this.show.x); v.held = this.held && !this.cap; v.value = on >= 0 ? v.tags[on]?.value ?? null : null; }
}

// ---------------------------------------------------------------- Beads: who is coming, as tear-off tickets
// A ticket for each name on one perforated strip. From the strip hangs its loose end, the same as the page's: a washer on a
// short thread, and the washer is the eyelet of a tag that carries the sentence that would be sent now. Tap a ticket and it
// tears off and goes up (by `rise`, the same for all, to its own place above the strip): coming. Tap it there and it goes
// back. Tap the tag, or pull it down a ticket's height by its washer, and what is still on the strip drops away: not
// coming. So "not coming" is one touch on a sentence, as "coming" is one touch on a name. Every ticket keeps its own place,
// up or down, so nothing else ever moves under the thumb. When the last ticket is torn off there is a beat to take one back.
// v: tickets [{ name, x, y (where it is now), w, h, home { x, y } on the strip, up, lift 0..1 (0 on the strip, 1 torn off),
//    turn (radians), press, left, right (joined to the ticket on that side) }], pull 0..1 (the strip drawn down),
//    tag { x, y, w, h } as it hangs now, washer { x, y, press, r, thread { x, y, on } (where it is tied to the strip) },
//    ink 0..1 (the sentence: a draft until something has been touched), flood 0..1 and fx, fy (the tag inked from under the
//    thumb, or as it is pulled), across [names coming], pick (a key's choice, or -1)
export class Beads extends Hand {
  constructor({ rect, names, answer = null, tag = null, tw = 112, th = 52, per = 3, rise = 52, r = 17, calm = false, onCommit = none, onShow = none, onTick = none }) {
    super(); Object.assign(this, { rect, names, tw, th, per, lift: rise, r, calm, onCommit, onShow, onTick, pick: -1, done: false, wait: 0 });
    this.box0 = tag ?? { x: rect.x, y: rect.y + rise + th + 14, w: rect.w, h: 2 * r + 16 };
    this.pull = { x: 0, v: 0, how: null, held: false }; this.wp = this.spring(0, PRESS); this.tx = this.spring(0, { d: 0.3, b: 0 }); this.won = this.spring(1, { d: 0.2, b: 0 }); this.ink = this.spring(answer ? 1 : 0, { d: 0.25, b: 0 });
    const rows = Math.ceil(names.length / per), pitch = th + 6; this.travel = th + 6; // the thumb's pull is one ticket tall: then the perforation lets go
    this.t = names.map((name, i) => { const row = Math.floor(i / per), col = i % per, home = { x: rect.x + col * tw, y: rect.y + rise + row * pitch }, on = !!(answer && answer[name]);
      return { name, i, row, col, home, up: on, w: tw, h: th, l: this.spring(on ? 1 : 0, { d: 0.3, b: 0 }), p: this.spring(0, PRESS), x: home.x, y: home.y }; });
    this.wx = this.box0.x + 14 + r; this.fx = this.wx; this.fy = this.box0.y + this.box0.h / 2;
    this.rows = rows; this.v = { tickets: this.t, pull: 0, washer: null, tag: null, ink: 0, flood: 0, across: [], pick: -1 }; this.place(true); if (!this.end()) this.won.jump(0); this.write(); this.count();
  }
  attached() { return this.t.filter((t) => !t.up); }
  count() { this.v.across = this.t.filter((t) => t.up).map((t) => t.name); }
  // the thread is tied under the strip's last row, to the ticket nearest the tag's eyelet
  end() { const a = this.attached(), row = Math.max(-1, ...a.map((t) => t.row)); return a.find((t) => t.row === row) ?? null; }
  place(jump = false) { const e = this.end(); if (!e) { this.won.go(0); return; } const x = clamp(this.wx, e.home.x + 16, e.home.x + e.w - 16); this.ty = e.home.y + e.h; this.won.go(1); jump || this.won.x < 0.05 ? this.tx.jump(x) : this.tx.go(x); }
  drawn() { return clamp(this.pull.x, -0.1, 1.2) * this.travel; }
  spot() { return { x: this.wx, y: this.box0.y + this.box0.h / 2 + this.drawn() }; }
  tag() { return { ...this.box0, y: this.box0.y + this.drawn() }; }
  box(t) { return t.up ? { x: t.home.x, y: t.home.y - this.lift, w: t.w, h: t.h } : { x: t.home.x, y: t.home.y + clamp(this.pull.x) * this.travel, w: t.w, h: t.h }; }
  onTag(p) { const w = this.spot(); return Math.hypot(p.x - w.x, p.y - w.y) < this.r + 14 ? "washer" : far(p, this.tag(), 4) < 1 ? "tag" : null; }
  // what a touch here would take hold of, for the arrow
  cursorAt(p) { const on = this.done ? null : this.onTag(p); return on === "washer" ? "grab" : on || this.t.some((t) => far(p, this.box(t)) < 1) ? "pointer" : "default"; }
  // She has asked: the loose end shows what it is for, as the page's does. Down a little and back, twice.
  hint() { const p = this.pull; if (this.calm || this.done || this.held || p.how || p.x !== 0 || !this.end()) return; p.how = new Nudge(0.2, 1.7); }
  down(p) {
    this.begin(p); this.mode = null; const q = this.pull; this.pickKey(-1); if (this.done) return;
    const t = this.t.find((t) => far(p, this.box(t), 3) < 1);
    if (!t && this.onTag(p)) { this.mode = "washer"; this.wait = 0; this.x0 = q.x; q.how = null; q.held = true; q.v = 0; this.wp.go(1, PRESS); this.ink.go(1); this.fx = p.x; this.fy = p.y - this.drawn(); return; }
    this.wait = 0; if (t) { this.mode = t; t.p.go(1, PRESS); this.off = 0; }
  }
  move(p) {
    this.go(p); const m = this.mode, q = this.pull; if (!m) return;
    if (m === "washer") { if (!this.moved || this.done) return; const x = this.x0 + this.lead(p).y / this.travel; q.x = x < 0 ? -rubber(-x * this.travel, 18) / this.travel : x; if (q.x >= 1) this.drop(); return; }
    this.off = clamp(far(p, this.box(m), 10) / 40); m.p.go(1 - this.off); // slide off cancels
  }
  up(p) {
    if (!this.held) return; this.held = false; const m = this.mode, q = this.pull; this.mode = null; if (!m) return;
    if (m === "washer") { q.held = false; if (this.done) return;
      if (this.tapped(p)) { q.x = this.x0; q.how = this.calm ? new Glide(q.x, 1, 0, 0.12) : new Glide(q.x, 1, 0, 0.3); return; } // the ink stays under the thumb's place until it has dropped
      this.wp.go(0, PRESS); const v = this.speed.read(p?.t).y / this.travel, on = v > 4 || (v > -4 && q.x + v * 0.1 > 0.5); q.v = clamp(v, -12, 12); q.how = on ? new Run(q.x, 1, Math.max(q.v, 3)) : new Glide(Math.max(0, q.x), 0, 0, 0.2); if (!on) this.rest(); return; }
    m.p.go(0, PRESS); if (this.off < 0.5) this.flip(m);
  }
  cancel() { this.held = false; const m = this.mode; this.mode = null; if (m === "washer") { this.pull.held = false; this.wp.go(0); if (!this.done) { this.pull.how = new Glide(Math.max(0, this.pull.x), 0, 0, 0.2); this.rest(); } } else if (m) m.p.go(0); }
  // let go without dropping: with nothing torn off the sentence is a draft again, and a strip with no ticket left goes on waiting its beat
  rest() { if (!this.t.some((t) => t.up)) this.ink.go(0); else if (!this.end()) this.wait = this.calm ? 0.3 : 0.7; }
  // a ticket torn off (coming), or put back on the strip
  flip(t) {
    if (this.done) return; t.up = !t.up; t.l.go(t.up ? 1 : 0); this.onTick(t.i, t.up ? 1 : -1); this.count(); this.place(); this.onShow(this.v.across, false); this.ink.go(this.t.some((x) => x.up) ? 1 : 0);
    this.wait = t.up && !this.end() ? (this.calm ? 0.3 : 0.7) : 0; // the last one torn off: a beat to take one back, then all of them are coming
  }
  // the perforation lets go: what is left on the strip is not coming
  drop() { if (this.done) return; this.done = true; this.wait = 0; this.pull.how = null; this.pull.held = false; this.pull.x = Math.max(this.pull.x, this.end() ? 1 : 0); this.wp.go(0, PRESS); this.ink.jump(1); this.pickKey(-1); this.onShow(this.v.across, true); this.onCommit(Object.fromEntries(this.t.map((t) => [t.name, t.up]))); }
  pickKey(i) { if (this.pick >= 0 && this.t[this.pick]) this.t[this.pick].p.go(0); this.pick = i; if (i >= 0) this.t[i].p.go(0.6); }
  // Left and Right choose a ticket, Up tears it off, Down puts it back, Enter sends what is written: the rest are not coming
  key(k) {
    if (this.done) return false; const n = this.t.length;
    if (k === "Enter") { this.wait = 0; this.ink.go(1); if (!this.end()) this.drop(); else this.pull.how = new Glide(this.pull.x, 1, 0, this.calm ? 0.12 : 0.32); return true; }
    if (k === "ArrowLeft" || k === "ArrowRight") { this.pickKey(this.pick < 0 ? (k === "ArrowRight" ? 0 : n - 1) : clamp(this.pick + (k === "ArrowRight" ? 1 : -1), 0, n - 1)); return true; }
    if (k !== "ArrowUp" && k !== "ArrowDown") return false; if (this.pick < 0) this.pickKey(0);
    const t = this.t[this.pick]; if (t.up !== (k === "ArrowUp")) this.flip(t); return true;
  }
  tick(dt) {
    const q = this.pull;
    if (q.how && !q.held) { const more = q.how.tick(dt); q.x = q.how.x; q.v = q.how.v; if (!more) { q.x = q.how.to; q.how = null; } if (q.x >= 1 && !this.done) this.drop(); }
    if (this.wait > 0 && !this.held) { this.wait -= dt; if (this.wait <= 0) this.drop(); }
    return super.tick(dt) || !!q.how || this.wait > 0;
  }
  write() {
    const v = this.v, pull = clamp(this.pull.x, -0.1, 1.2), by = (r, c) => this.t.find((t) => t.row === r && t.col === c && !t.up), shows = !!this.pull.how?.shows;
    for (const t of this.t) { t.lift = clamp(t.l.x); t.press = clamp(t.p.x, 0, 1.1); t.x = t.home.x; t.y = t.home.y - this.lift * t.l.x + (t.up ? 0 : pull * this.travel * (1 - t.lift)); t.turn = (t.i % 2 ? 1 : -1) * 0.035 * t.lift; t.left = !t.up && !!by(t.row, t.col - 1); t.right = !t.up && !!by(t.row, t.col + 1); }
    const w = this.spot(); v.pull = pull; v.pick = this.pick; v.done = this.done; v.tag = this.tag(); v.fx = this.fx; v.fy = this.fy + this.drawn();
    v.washer = { x: w.x, y: w.y, press: clamp(this.wp.x, 0, 1.1), r: this.r, on: 1, thread: { x: this.tx.x, y: (this.ty ?? this.box0.y) + pull * this.travel, on: clamp(this.won.x) } };
    // the tag inks as it is pressed or drawn down (never for the loose end's own try), and stays ink once it has dropped
    v.flood = this.done ? 1 : shows ? 0 : clamp(Math.max(this.wp.x, pull)); v.ink = clamp(Math.max(this.ink.x, v.flood));
  }
}

// ---------------------------------------------------------------- Carry: Keep, and putting an open piece back on her line
// A Keep needs no touch: it is kept by itself. A tap keeps it at once, carried down to her line it is kept there, thrown away it is not.
// v: press, dx, dy, near 0..1 (how close to the kept line), armed (a lift would drop it), moved
export class Carry extends Hand {
  constructor({ rect, goal, onTap = none, onDrop = none, onArm = none, onAway = null }) {
    super(); Object.assign(this, { rect, goal, onTap, onDrop, onArm, onAway }); this.x = this.spring(0, SETTLE); this.y = this.spring(0, SETTLE); this.p = this.spring(0, PRESS); this.n = this.spring(0, { d: 0.22, b: 0 });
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
    if (lands) return this.onDrop(v);
    // thrown away (onAway: only a Keep can be): let go 90 px off, or flicked. It keeps going the way it went
    const d = Math.hypot(this.x.x, this.y.x), s = Math.hypot(v.x, v.y);
    if (this.onAway && (d > 90 || (d > 24 && s > 900 && v.x * this.x.x + v.y * this.y.x > 0))) { const k = Math.max(s, 1300); this.n.go(0); return this.onAway(s > 300 ? { x: (v.x / s) * k, y: (v.y / s) * k } : { x: (this.x.x / d) * k, y: (this.y.x / d) * k }); }
    this.n.go(0); this.x.go(0, SETTLE, v.x); this.y.go(0, SETTLE, v.y);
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
