// Three made sounds, all paper: a perforation letting go, a knuckle on card, a short rip ending in one pitched snap.
// Plain samples with a fixed seed, so the page and the rig's film mixer make the very same sound.
// The engine calls voice.tick / done / thud / pluck, and the page voice.count as the number counts her rows; install() puts
// these behind those names and logs them the engine's way.

const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const TAU = 6.283185307;

// one resonant band, run over a buffer in place (RBJ band-pass, constant peak)
function band(x, rate, f0, q) {
  const w = (TAU * f0) / rate, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, b2 = -al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}
function low(x, k) { let y = 0; for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); x[i] = y; } return x; }
function peak(x, to) { let m = 1e-6; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= to / m; return x; }

// a fibre giving way: a few hundred microseconds of noise
function snap(out, rate, at, gain, decay, r) { const o = Math.round(at * rate), n = Math.round(decay * 7 * rate); for (let i = 0; i < n && o + i < out.length; i++) out[o + i] += gain * r() * Math.exp(-i / (decay * rate)); }

export const made = {
  // one perforation letting go: two fibres, 2.4 ms apart. An answer is a short run of them, lower, as a stamp tears off
  tick(rate, { full = 0 } = {}) {
    const r = rnd(full ? 19 : 7), n = Math.round(rate * (full ? 0.085 : 0.024)), out = new Float32Array(n);
    if (!full) { snap(out, rate, 0, 1, 0.0007, r); snap(out, rate, 0.0024, 0.55, 0.0006, r); band(out, rate, 3300, 1.1); }
    else { [0, 0.011, 0.024, 0.04].forEach((t, i) => snap(out, rate, t, 1 - i * 0.16, 0.0009 + i * 0.0002, r)); band(out, rate, 2300, 0.9); }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, (n - i) / (rate * 0.003));
    return peak(out, full ? 0.62 : 0.55);
  },
  // a knuckle on card: a short hollow body and the click of the surface
  thud(rate) {
    const n = Math.round(rate * 0.13), out = new Float32Array(n), r = rnd(11), grit = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / rate, f = 150 + 70 * Math.exp(-t / 0.012); out[i] = Math.min(1, t / 0.0008) * (0.8 * Math.sin(TAU * f * t) * Math.exp(-t / 0.026) + 0.32 * Math.sin(TAU * 610 * t) * Math.exp(-t / 0.009)); grit[i] = r() * Math.exp(-t / 0.004); }
    low(grit, 0.35); for (let i = 0; i < n; i++) out[i] += 0.5 * grit[i];
    return peak(out, 0.8);
  },
  // 50 ms of rip, then one snap pitched in her voice (the engine sends it an octave up until it is at least 180 Hz). Most of
  // it is in the second and third harmonics, so a phone or a laptop speaker plays it. A note that holds (hz < 0) only flexes:
  // the same snap with no rip, and it rings a little longer.
  pluck(rate, hz) {
    const hold = hz < 0, f0 = Math.abs(hz) || 180, rip = hold ? 0 : 0.05, n = Math.round(rate * (rip + (hold ? 0.34 : 0.26))), out = new Float32Array(n), r = rnd(23);
    if (!hold) { // fibres going faster and faster, like a sheet giving way
      const crackle = new Float32Array(Math.round(rate * rip) + 64); let t = 0;
      while (t < rip) { const u = t / rip; snap(crackle, rate, t, 0.35 + 0.65 * u * u, 0.00035 + 0.0003 * Math.abs(r()), r); t += 0.0035 * (1 - 0.75 * u) * (0.6 + 0.8 * Math.abs(r())); }
      band(crackle, rate, 2600, 0.7); peak(crackle, 0.55); out.set(crackle.subarray(0, Math.min(crackle.length, n)));
    }
    const o = Math.round(rip * rate), body = new Float32Array(n - o), long = hold ? 1.5 : 1;
    for (let i = 0; i < body.length; i++) { const t = i / rate, e = Math.min(1, t / 0.0006); body[i] = e * (0.55 * Math.sin(TAU * f0 * t) * Math.exp(-t / (0.075 * long)) + 0.8 * Math.sin(TAU * 2 * f0 * t) * Math.exp(-t / (0.06 * long)) + 0.55 * Math.sin(TAU * 3.01 * f0 * t) * Math.exp(-t / (0.045 * long)) + 0.22 * Math.sin(TAU * 4.03 * f0 * t) * Math.exp(-t / (0.03 * long))); }
    const click = new Float32Array(body.length); snap(click, rate, 0, hold ? 0.7 : 1, 0.0005, r); band(click, rate, hold ? 2400 : 3800, 0.8);
    for (let i = 0; i < body.length; i++) out[o + i] += 0.8 * body[i] + 0.9 * click[i];
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, (n - i) / (rate * 0.02));
    return peak(out, 0.85);
  },
};

// Puts the three behind the engine's voice. Each is built once, ahead of its first use, when the page is idle after a note
// opens: the first pluck lands on the frame the pull does, and building it then would cost that frame.
export function install(engine) {
  const v = engine.voice, clock = engine.time, cache = new Map(); let ctx = null, out = null, last = -1;
  const unlock = v.unlock.bind(v);
  v.unlock = () => {
    unlock(); if (v.mute) return;
    if (!ctx) { ctx = new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: "interactive" }); out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination); }
    if (ctx.state !== "running") ctx.resume();
  };
  const build = (key, make) => { let b = cache.get(key); if (!b) { const s = make(ctx.sampleRate); b = ctx.createBuffer(1, s.length, ctx.sampleRate); b.getChannelData(0).set(s); cache.set(key, b); } return b; };
  function strike(key, make, gain, rate = 1) {
    if (v.mute || !ctx) return; const b = build(key, make);
    const src = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = gain; src.buffer = b; src.playbackRate.value = rate; src.connect(g).connect(out); src.start();
  }
  v.tick = (step = 0) => { if (clock.now - last < 0.035) return; last = clock.now; strike("tick:step", (r) => made.tick(r), 0.5, 1 + step * 0.012); };
  // a row counted as the tear lands: the same perforation, a major third lower (rate 0.8) and well under half as loud as a strip's tick
  v.count = (i = 0) => strike("tick:step", (r) => made.tick(r), 0.2, 0.8 * (1 + i * 0.012));
  v.done = () => strike("tick:full", (r) => made.tick(r, { full: 1 }), 0.6);
  v.thud = (force = 1) => strike("thud:one", (r) => made.thud(r), 0.35 + 0.6 * force, 1.06 - 0.12 * force);
  v.pluck = (hz, gain = 0.7) => { const h = (engine.note?.holds ? -1 : 1) * Math.round(Math.abs(hz)); strike("pluck:" + h, (r) => made.pluck(r, h), gain); };
  // the pluck is pitched in her voice, an octave up until a phone's speaker carries it (engine.js, heard())
  const ahead = () => { if (!ctx || v.mute) return; const n = engine.note; let f = n?.voice?.mid || 180; while (f < 180) f *= 2; const h = (n?.holds ? -1 : 1) * Math.round(f);
    for (const [key, make] of [["tick:step", (r) => made.tick(r)], ["tick:full", (r) => made.tick(r, { full: 1 })], ["thud:one", (r) => made.thud(r)], ["pluck:" + h, (r) => made.pluck(r, h)]]) build(key, make); };
  engine.on("open", () => (window.requestIdleCallback ?? setTimeout)(ahead, { timeout: 1500 }));
  const reset = v.reset.bind(v); v.reset = () => { reset(); last = -1; };
}
