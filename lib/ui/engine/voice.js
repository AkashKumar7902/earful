// Her voice and three made sounds. The whole note plays from an <audio> element, the short pieces from their own WAVs through
// Web Audio, over a loop of her own room. `mute` (set before the first tap) keeps time by the engine's clock and only writes the log.

// ---------------------------------------------------------------- tick, thud, pluck: plain samples, so the rig can write them to a file too
const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
export const made = {
  // two small dry notes of wood; an answer is the same wood, lower and longer
  tick(rate, { full = 0 } = {}) {
    const n = Math.round(rate * (full ? 0.09 : 0.035)), out = new Float32Array(n), a = full ? 940 : 1850, b = full ? 1490 : 2930, d = full ? 0.016 : 0.0055, r = rnd(7);
    for (let i = 0; i < n; i++) { const t = i / rate; out[i] = Math.min(1, t / 0.0006) * (0.34 * Math.sin(6.2832 * a * t) * Math.exp(-t / d) + 0.16 * Math.sin(6.2832 * b * t) * Math.exp(-t / (d * 0.6)) + 0.08 * r() * Math.exp(-t / 0.0012)); }
    return out;
  },
  // a bead on a solid edge: a low body, a knock a phone can play, a little of the surface
  thud(rate) {
    const n = Math.round(rate * 0.24), out = new Float32Array(n), r = rnd(11); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / rate, f = 62 + 46 * Math.exp(-t / 0.02); lp += 0.12 * (r() - lp); out[i] = Math.min(1, t / 0.0012) * (0.62 * Math.sin(6.2832 * f * t) * Math.exp(-t / 0.055) + 0.36 * Math.sin(6.2832 * 214 * t) * Math.exp(-t / 0.021) + 0.5 * lp * Math.exp(-t / 0.011)); }
    return out;
  },
  // one string, tuned to the middle of the voice it belongs to
  pluck(rate, hz) {
    const n = Math.round(rate * 1.3), out = new Float32Array(n), len = rate / hz, N = Math.floor(len - 0.5), frac = len - 0.5 - N, line = new Float32Array(N + 1), r = rnd(23); let lp = 0, at = 0, last = 0;
    for (let i = 0; i <= N; i++) { lp += 0.42 * (r() - lp); line[i] = lp * Math.min(1, i / 6); }
    for (let i = 0; i < n; i++) { const a = line[at], b = line[(at + 1) % (N + 1)], v = a + (b - a) * (1 - frac); const y = 0.5 * (v + last) * 0.9965; last = v; line[at] = y; at = (at + 1) % (N + 1); const t = i / rate; out[i] = v * 0.95 * Math.exp(-t / 0.42) * Math.min(1, (n - i) / (rate * 0.05)); }
    return out;
  },
};

export function createVoice(clock) {
  let ctx = null, out = null, room = null, note = null, base = "", song = null, piece = null, open = false;
  const el = typeof Audio === "undefined" ? null : new Audio(), clips = new Map(), cache = new Map(), log = [];
  if (el) { el.preload = "auto"; el.playsInline = true; }
  const self = { mute: false, blocked: false, log, get note() { return note; } };
  const write = () => {}; // the design's rig rebuilt its films' sound from this log; the page keeps none

  // Call it inside the release of the first tap, and again on any later one: a call or a lock can stop the sound.
  self.unlock = () => {
    if (self.mute) return;
    if (!ctx) {
      if ("audioSession" in navigator) navigator.audioSession.type = "playback"; // or the silent switch lets her talk and swallows her questions
      ctx = new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: "interactive" }); out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination);
      for (const [url] of clips) decode(url);
    }
    if (ctx.state !== "running") ctx.resume();
    open = true;
  };
  // a clip is fetched when the note is put in use, or when it is first wanted: a note still arriving gets its pieces later
  const decode = (url) => { let c = clips.get(url); if (!c) clips.set(url, (c = { bytes: fetch(url).then((r) => r.arrayBuffer()), buffer: null, ready: null })); if (!ctx || c.buffer || c.ready) return c.ready; c.ready = c.bytes.then((b) => ctx.decodeAudioData(b.slice(0))).then((b) => (c.buffer = b)); c.ready.catch(() => { c.ready = null; }); return c.ready; };
  const fetchClip = (url) => { if (!clips.has(url)) decode(url); };

  self.use = (n, b) => {
    if (note === n) return; self.pause(); self.hush(); self.room(false); note = n; base = b; song = null; // another note: where the last one had got to is not where this one is
    if (self.mute || !el) return;
    el.src = new URL(n.audio.url, b).href; el.load();
    for (const p of n.pieces ?? []) { if (p.clip) fetchClip(new URL(p.clip.url, b).href); for (const w of p.walls ?? []) if (w.clip) fetchClip(new URL(w.clip.url, b).href); }
    if (n.tone) fetchClip(new URL(n.tone.url, b).href);
  };

  // ---- the whole line
  self.play = (from = song?.second ?? 0) => {
    self.hush(); if (note.duration && from >= note.duration - 0.05) from = 0; song = { from, at: clock.now, second: from, on: true, level: 1 }; write("note", { id: note.id, from });
    // Safari may refuse a play() it does not count as the thumb's own: say so, and the next touch tries again (engine.attach)
    if (!self.mute && el) { el.volume = 1; el.currentTime = from; const mine = song; el.play().then(() => { self.blocked = false; }, () => { if (song === mine) { song.on = false; self.blocked = true; } }); }
    clock.wake();
  };
  self.pause = () => { if (song?.on) { song.on = false; write("note-end"); el?.pause(); } };
  self.level = (k) => { if (song && !self.mute && el) el.volume = Math.max(0, Math.min(1, k)); if (song) song.level = k; };

  // ---- one piece of it
  self.say = (clip, done) => {
    self.pause(); self.hush(); const url = new URL(clip.url, base).href, p = (piece = { clip, at: clock.now, t: 0, dur: clip.b - clip.a, done, src: null, started: self.mute }); write("clip", { url, dur: p.dur });
    if (!self.mute && ctx) decode(url)?.then((buffer) => { if (piece !== p) return; const g = ctx.createGain(); p.src = ctx.createBufferSource(); p.src.buffer = buffer; p.gain = g; p.src.connect(g).connect(out); p.t0 = ctx.currentTime + 0.01; p.src.start(p.t0); p.started = true; });
    clock.wake(); return p;
  };
  self.hush = () => { if (!piece) return; const p = piece; piece = null; write("clip-end"); if (p.src) { p.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.015); p.src.stop(ctx.currentTime + 0.09); } };

  // ---- her room, so the gaps between pieces are not dead. Short overlapping grains in no order: nothing repeats to the ear.
  self.room = (on) => {
    if (on === !!self.inRoom) return; self.inRoom = on; write(on ? "room" : "room-end", { url: on ? new URL(note.tone.url, base).href : undefined });
    if (self.mute || !ctx) return;
    if (!on) { if (room) { const r = room; room = null; r.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12); r.src.stop(ctx.currentTime + 0.8); } return; }
    decode(new URL(note.tone.url, base).href)?.then((b) => {
      if (!self.inRoom || room) return; const src = ctx.createBufferSource(), gain = ctx.createGain(); src.buffer = grains(b); src.loop = true; gain.gain.value = 0; gain.gain.setTargetAtTime(1, ctx.currentTime, 0.2); src.connect(gain).connect(out); src.start(); room = { src, gain };
    });
  };
  function grains(b) {
    const rate = b.sampleRate, a = b.getChannelData(0), len = Math.round(rate * 4), o = ctx.createBuffer(1, len, rate), d = o.getChannelData(0), g = Math.min(a.length, Math.round(rate * 0.22)), hop = g / 2, n = Math.floor(len / hop), r = rnd(31);
    for (let k = 0; k < n; k++) { const at = Math.round((k * len) / n), off = Math.floor(((r() + 1) / 2) * (a.length - g)); for (let i = 0; i < g; i++) d[(at + i) % len] += a[off + i] * Math.sin((Math.PI * i) / g); }
    return o;
  }

  // ---- the three made sounds
  function strike(key, make, gain, rate = 1) {
    write(key.split(":")[0], { key, gain, rate }); if (self.mute || !ctx || !open) return;
    let b = cache.get(key); if (!b) { const s = make(ctx.sampleRate); b = ctx.createBuffer(1, s.length, ctx.sampleRate); b.getChannelData(0).set(s); cache.set(key, b); }
    const src = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = gain; src.buffer = b; src.playbackRate.value = rate; src.connect(g).connect(out); src.start();
  }
  let lastTick = -1;
  self.tick = (step = 0) => { if (clock.now - lastTick < 0.035) return; lastTick = clock.now; strike("tick:step", (r) => made.tick(r), 0.42, 1 + step * 0.012); };
  // a row counted as the tear lands (the page's number, 1, 2, 3 ...): the same tick, lower and much quieter than a strip's
  self.count = (i = 0) => strike("tick:step", (r) => made.tick(r), 0.2, 0.8 * (1 + i * 0.012));
  self.done = () => strike("tick:full", (r) => made.tick(r, { full: 1 }), 0.6);
  self.thud = (force = 1) => strike("thud:one", (r) => made.thud(r), 0.35 + 0.6 * force, 1.06 - 0.12 * force);
  self.pluck = (hz, gain = 0.7) => strike("pluck:" + Math.round(hz), (r) => made.pluck(r, Math.round(hz)), gain);

  // ---- where she is
  self.tickOver = () => {
    if (song?.on) {
      const guess = song.from + (clock.now - song.at); // the element only says so a few times a second, so the clock runs between
      if (self.mute || !el) song.second = guess; else { const real = el.currentTime; if (Math.abs(real - guess) > 0.07 || el.paused) { song.from = real; song.at = clock.now; song.second = real; } else song.second = guess; }
      // a note still arriving has no length yet: it plays until the element says it has ended
      const end = note.duration || Infinity; if (song.second >= end - 0.02 || (!self.mute && el?.ended)) { song.second = Math.min(song.second, end); self.pause(); }
    }
    if (piece) {
      const p = piece; if (self.mute) p.t = clock.now - p.at; else if (p.started) p.t = Math.max(0, ctx.currentTime - p.t0 - (ctx.outputLatency || 0));
      if (p.t >= p.dur) { piece = null; write("clip-end"); p.done?.(); }
    }
    return !!(song?.on || piece);
  };
  Object.defineProperties(self, {
    talking: { get: () => !!(song?.on || piece) }, playing: { get: () => !!song?.on }, saying: { get: () => piece?.clip ?? null },
    // the second of the note being heard now, or where she was stopped
    second: { get: () => (piece ? Math.min(piece.clip.b, piece.clip.a + piece.t) : song ? song.second : 0) }, at: { get: () => song?.second ?? 0, set: (s) => { if (song) song.second = s; else song = { from: s, at: clock.now, second: s, on: false, level: 1 }; } },
  });
  self.reset = () => { self.pause(); self.hush(); self.room(false); song = null; log.length = 0; lastTick = -1; };
  return self;
}

// The word being said at a second of the note: lit from its first sound until the next word starts.
export function wordAt(words, s) { let lo = 0, hi = words.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (words[m].a <= s + 0.02) { k = m; lo = m + 1; } else hi = m - 1; } return k; }
