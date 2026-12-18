// One clock and one kind of spring. Everything that moves asks this clock for the time, so the rig can stop it.

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const smoother = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
// d px past an edge: gives at first, then less and less, never more than dim
export const rubber = (d, dim, c = 0.55) => (Math.sign(d) * Math.abs(d) * dim * c) / (dim + c * Math.abs(d));
// where a thing thrown at v (units a second) would come to rest
export const project = (v, rate = 0.995) => ((v / 1000) * rate) / (1 - rate);

// d is the time it seems to take in seconds, b the bounce. 0 on taps, up to 0.2 after a throw.
export const PRESS = { d: 0.15, b: 0.15 }, MOVE = { d: 0.3, b: 0 }, TRAY = { d: 0.34, b: 0 }, CARD = { d: 0.4, b: 0 },
  RELEASE = { d: 0.4, b: 0.2 }, SETTLE = { d: 0.4, b: 0.15 }, LEAVE = { d: 0.25, b: 0 }, SLOW = { d: 0.6, b: 0 };

// Solved exactly, so one long step and sixty short ones end in the same place.
export class Spring {
  constructor(x = 0, how = MOVE) { this.x = x; this.v = 0; this.to = x; this.rest = 0.001; this.how(how); }
  how({ d, b }) { this.w = (2 * Math.PI) / d; this.z = 1 - b; return this; }
  go(to, how, v) { this.to = to; if (how) this.how(how); if (v != null) this.v = v; return this; }
  jump(x) { this.x = this.to = x; this.v = 0; return this; }
  get still() { return this.x === this.to && this.v === 0; }
  tick(dt) {
    if (this.still) return false;
    const { w, z } = this, y = this.x - this.to, v = this.v;
    let n, m;
    if (z < 0.9999) {
      const q = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(q * dt), s = Math.sin(q * dt), k = (v + z * w * y) / q;
      n = e * (y * c + k * s); m = e * (v * c - ((z * w * v + w * w * y) / q) * s);
    } else {
      const e = Math.exp(-w * dt), k = v + w * y;
      n = e * (y + k * dt); m = e * (v - w * k * dt);
    }
    this.x = this.to + n; this.v = m;
    if (Math.abs(n) < this.rest && Math.abs(m) < this.rest * 12) { this.x = this.to; this.v = 0; }
    return true;
  }
}

// A move that takes exactly `time`, starts at the speed the thing already has and stops dead still. For the tap on the bead.
export class Glide {
  constructor(x, to, v, time) {
    Object.assign(this, { x, to, v, time, at: 0 });
    const d = to - x, p = v * time; // quintic with no acceleration at either end
    this.c = [x, p, 0, 10 * d - 6 * p, -15 * d + 8 * p, 6 * d - 3 * p];
  }
  tick(dt) {
    this.at = Math.min(this.time, this.at + dt);
    const u = this.at / this.time, c = this.c;
    this.x = c[0] + u * (c[1] + u * u * (c[3] + u * (c[4] + u * c[5])));
    this.v = (c[1] + u * u * (3 * c[3] + u * (4 * c[4] + u * 5 * c[5]))) / this.time;
    if (this.at >= this.time) { this.x = this.to; this.v = 0; return false; }
    return true;
  }
}

// Let go mid-pull, the tear runs on at the speed the thumb gave it and loses it as paper does (x0.995 a millisecond), never
// slower than it needs to finish, and stops dead where it was going: no spring, no bounce.
export class Run {
  constructor(x, to, v) { this.x = x; this.to = to; this.v = v; }
  tick(dt) {
    const dir = Math.sign(this.to - this.x) || 1; let v = this.v * Math.pow(0.995, dt * 1000); if (v * dir < 1.15) v = dir * 1.15;
    this.x += v * dt; this.v = v; if ((this.to - this.x) * dir <= 0) { this.x = this.to; this.v = 0; return false; } return true;
  }
}

// The loose end shows the way, once: down a little and back, twice, as a hand would try it. It ends where it began.
export class Nudge {
  constructor(far = 0.1, time = 1.7) { Object.assign(this, { x: 0, v: 0, to: 0, far, time, at: 0, shows: true }); }
  tick(dt) { this.at = Math.min(this.time, this.at + dt); const a = (2 * Math.PI * this.at) / this.time, s = Math.sin(a); this.x = this.far * s * s; this.v = (this.far * 2 * s * Math.cos(a) * 2 * Math.PI) / this.time; return this.at < this.time; }
}

// Runs only while something moves. `step` is how the rig, and the fast-forward in goto(), make time pass.
export class Clock {
  constructor() { this.now = 0; this.frozen = false; this.parts = new Set(); this.draws = new Set(); this.due = []; this.raf = 0; this.last = 0; }
  // fn(dt) returns true while it still has somewhere to go
  run(fn) { this.parts.add(fn); this.wake(); return () => this.parts.delete(fn); }
  draw(fn) { this.draws.add(fn); this.wake(); return () => this.draws.delete(fn); }
  after(s, fn, group = "") { const job = { at: this.now + s, fn, group }; this.due.push(job); this.wake(); return job; }
  drop(group) { this.due = this.due.filter((j) => j.group !== group); }
  wake() {
    if (this.frozen || this.raf || typeof requestAnimationFrame === "undefined") return;
    this.last = 0;
    // one frame that throws is reported and the next one still comes: a stopped clock would stop the whole page
    const loop = (ms) => {
      const dt = this.last ? Math.min(0.05, (ms - this.last) / 1000) : 1 / 60;
      this.last = ms;
      let busy = true;
      try { busy = this.advance(dt); this.paint(); } catch (e) { (globalThis.reportError ?? console.error)(e); }
      this.raf = busy && !this.frozen ? requestAnimationFrame(loop) : 0;
    };
    this.raf = requestAnimationFrame(loop);
  }
  advance(dt) {
    this.now += dt;
    let busy = false;
    for (const j of this.due.filter((j) => j.at <= this.now).sort((a, b) => a.at - b.at)) if (this.due.includes(j)) { this.due.splice(this.due.indexOf(j), 1); j.fn(); busy = true; }
    for (const fn of [...this.parts]) busy = fn(dt) || busy;
    return busy || this.due.length > 0;
  }
  paint() { for (const fn of this.draws) fn(); }
  freeze(on = true) { this.frozen = on; if (on && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } if (!on) this.wake(); }
  step(ms, paint = true) { for (let left = ms / 1000; left > 1e-6; left -= 1 / 60) this.advance(Math.min(left, 1 / 60)); if (paint) this.paint(); }
}
