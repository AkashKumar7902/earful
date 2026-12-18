// Earful's engine: notes, the two state machines, the pull, every touch and key. It draws nothing.
// A page calls createEngine(), attaches its stage, and on every draw reads engine.pose, engine.panels and engine.line.frame(engine.pose).
import { Clock, Spring, Glide, Run, clamp, mix, smooth, rubber, PRESS, MOVE, TRAY, LEAVE, SETTLE } from "./motion.js";
import { ASKS, seconds, clock as digits, isOpen, isAnswered, lineFor, reply, addHours, say } from "./check.js";
import { createLine, layout as baseLayout, shelfLayout as baseShelf, controls as baseControls, SECOND } from "./line.js";
import { createVoice, wordAt } from "./voice.js";
import { Hand, Press, Fork, Slide, Beads, Carry, Toss, Hold } from "./gestures.js";

const copy = (o) => JSON.parse(JSON.stringify(o)), isAsk = (p) => ASKS.includes(p.type);
const inside = (p, r, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
const mixRect = (a, b, k) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k) });
// A pluck is pitched in the speaker's own voice, an octave up until a phone's speaker can carry it.
const heard = (hz) => { let f = hz || 180; while (f < 180) f *= 2; return f; };
const WAVE = 1500; // px of line a second: how fast a refusal runs back up a note that asked nothing

// measure(piece, width, wide): the height her words need. where(): { send, rows } as the page last drew them. reduced: no motion of its own.
export async function createEngine({ base = new URL("../../../notes/", import.meta.url).href, people = ["mum", "landlord", "grandad"], layout = baseLayout, shelfLayout = baseShelf, controls = baseControls, share = null, safe = () => ({}), measure = null, where = () => ({}), reduced = false } = {}) {
  const time = new Clock(), voice = createVoice(time), subs = new Map(), lives = [], fresh = new Map();
  const on = (type, fn) => { (subs.get(type) ?? subs.set(type, new Set()).get(type)).add(fn); return () => subs.get(type).delete(fn); };
  const tell = (type, data = {}) => { for (const fn of subs.get(type) ?? []) fn(data); if (type !== "change") for (const fn of subs.get("*") ?? []) fn(type, data); };
  const change = () => { tell("change"); time.wake(); };
  const quick = { d: 0.15, b: 0 }, how = (h) => (reduced ? quick : h);
  let size = { w: 390, h: 844 }, shelf = null, cur = null, active = null, touching = false, pending = null, cursor = "default";

  // ---------------------------------------------------------------- one note and everything that moves in it
  class Life {
    constructor(note, url) {
      Object.assign(this, { note, url, line: null, lay: null, started: false, landed: false, settled: false, after: false, offered: new Set(), asks: new Map(), keeps: {}, lights: {}, panels: [], glow: {}, gold: {}, sentText: null, rowWas: null });
      this.pour = new Spring(0, { d: 0.5, b: 0 }); this.pouring = null; this.bub = new Spring(1, { d: 0.5, b: 0 }); this.cord = new Spring(0, { d: 0.62, b: 0.2 }); this.sway = new Spring(0, { d: 1.25, b: 0.78 });
      this.pull = { x: 0, v: 0, how: null, held: false }; this.beadX = new Spring(0, SETTLE); this.beadP = new Spring(0, PRESS); this.stretch = new Spring(0, { d: 0.3, b: 0.5 }); this.rest = new Spring(0, { d: 0.55, b: 0 });
      this.ring = null; this.wave = null; this.sendK = new Spring(0, TRAY); this.sendC = new Spring(0, { d: 0.45, b: 0 }); this.drawn = new Spring(note.duration ?? 0, { d: 0.9, b: 0 });
      this.begin();
    }
    begin() { const n = this.note; if (n.loud) this.line = createLine(n); if (n.pieces) for (const p of n.pieces) if (isAsk(p) && !n.back.includes(p.id) && isOpen(p, n.answers)) this.ask(p, isAnswered(p, n.answers)); this.rest.jump(this.owed()); this.fit(); }
    ask(p, home = false, grown = true) {
      const a = { id: p.id, piece: p, grow: new Spring(grown ? 1 : 0, { d: 0.42, b: 0 }), open: new Spring(0, { d: 0.42, b: 0 }), home: new Spring(home ? 1 : 0, { d: 0.5, b: 0 }), slot: new Spring(0, how({ d: 0.36, b: 0 })), sx: new Spring(0, how({ d: 0.4, b: 0 })), fall: new Spring(this.landed ? 1 : 0, how({ d: 0.46, b: 0 })), left: false, out: false, pose: { id: p.id } };
      this.asks.set(p.id, a); return a;
    }
    fit() { const n = this.note; this.lay = layout(size.w, size.h, { duration: n.duration ?? 20, measure: measure && ((p, w, wide) => measure(p, w, wide, n)), ...safe() }); this.line?.resize(this.lay); for (const q of this.panels) this.equip(q); this.place(true); }
    // her pieces that count now, in her order
    get live() { const n = this.note; return (n.pieces ?? []).filter((p) => !n.back.includes(p.id) && isOpen(p, n.answers)); }
    owed() { return seconds(this.live, this.note.answers); }
    get text() { return reply(this.live, this.note.answers); }
    get isNew() { return !this.started || (!this.landed && !this.note.holds && !this.note.sentAt && this.pull.x < 1); }
    get panel() { const p = this.panels.at(-1); return p && !p.out ? p : null; }
    get phase() { const n = this.note; return !this.started ? "closed" : n.stage !== "ready" ? n.stage : !this.landed ? "playing" : n.sentAt && this.text === this.sentText ? "sent" : this.rest.to <= 0 ? "clear" : "pulled"; }
    ordered() { const rank = new Map((this.note.pieces ?? []).map((p, i) => [p.id, i])); return [...this.asks.values()].sort((a, b) => rank.get(a.id) - rank.get(b.id)); }
    // what still waits and is not the open piece, in her order: the queue above the bottom strip
    waiting(skip = null) { return this.ordered().filter((a) => !a.out && a.home.to !== 1 && a.id !== skip); }
    // Each waiting question has a row in the queue, counted up from the strip. The open one keeps the place just above them,
    // so nothing under it moves when it opens.
    place(jump = false) {
      if (!this.lay) return; const Q = this.lay.queue, open = this.panel && isAsk(this.panel.piece) ? this.panel.id : null, list = this.waiting(open), n = list.length, set = (a, y) => (jump || a.slot.x === 0 ? a.slot.jump(y) : a.slot.go(y));
      list.forEach((a, i) => set(a, Q.bottom - (n - i - 0.5) * Q.pitch)); const o = open && this.asks.get(open); if (o) set(o, Q.bottom - (n + 0.5) * Q.pitch);
    }

    // ---- tap: the bubble opens, she speaks, her line pours
    start() {
      const n = this.note; if (this.started) return; this.started = true; voice.use(n, this.url);
      // on a touch screen her voice starts from touchend, which every browser counts as the thumb's own (attach)
      if (touching) { pending = this; time.after(0.2, () => { if (pending === this) { pending = null; voice.unlock(); voice.play(0); } }); } else { voice.unlock(); voice.play(0); }
      this.bub.go(0, how({ d: 0.5, b: 0 })); this.unfold(); tell("open", { id: n.id }); change();
    }
    unfold() {
      const n = this.note, long = clamp(0.8 + (n.duration ?? 20) * 0.0068, 0.9, 2.4); time.drop("light");
      if (reduced) { this.pouring = null; this.pour.jump(1); if (n.stage === "ready") this.light(0); else this.drawn.jump(0); return; }
      this.pouring = { at: 0, long }; if (n.stage === "ready") this.light(long - 0.35); else this.drawn.jump(0);
    }
    light(after) {
      const brights = this.ordered().filter((a) => !a.piece.when); for (const a of brights) this.lights[a.id] ??= new Spring(0, how({ d: 0.4, b: 0 }));
      const sway = () => { if (reduced || this.pull.held || this.pull.x !== 0 || cur !== this || view !== "note") return; this.sway.x = this.sway.x || 1e-3; this.sway.v = 5.2; this.sway.to = 0; time.wake(); };
      brights.forEach((a, i) => time.after(reduced ? 0 : after + i * 0.11, () => { this.lights[a.id].go(1); tell("lit", { id: a.id }); }, "light"));
      // the loose end drops and sways once; once more if six seconds pass and nothing has touched it. Never a loop.
      time.after(reduced ? 0 : after + brights.length * 0.11 + 0.12, () => { reduced ? this.cord.jump(1) : this.cord.go(1); time.after(0.3, sway, "light"); time.after(6.3, sway, "idle"); change(); }, "light");
    }

    // ---- the pull: one value, whoever moves it
    get canPull() { return this.note.stage === "ready" && this.cord.to === 1; }
    drive(to, quickly) {
      if (!this.canPull) return; time.drop("light"); time.drop("idle"); for (const l of Object.values(this.lights)) l.go(1);
      if (this.note.holds) return this.tug();
      const p = this.pull; p.held = false; this.sway.go(0, SETTLE);
      p.how = reduced ? new Glide(p.x, to, 0, 0.15) : quickly ? new Run(p.x, to, p.v) : new Glide(p.x, to, p.v, Math.max(0.35, 0.9 * Math.abs(to - p.x))); time.wake();
    }
    tug() { this.stretch.go(0.62, how({ d: 0.36, b: 0 })); time.drop("tug"); time.after(reduced ? 0.15 : 0.3, () => this.let(), "tug"); }
    // A note that asked nothing lets go. One pluck, and it gives something back: a wave runs up her line from the loose end,
    // every laugh turns to foil as it passes, and the nearest one is heard.
    let() {
      const s = this.stretch.x; if (s < 0.04) { this.stretch.go(0, SETTLE); return; } const k = clamp(s), n = this.note, golds = n.pieces.filter((p) => p.type === "Gold"); this.stretch.go(0, how({ d: 0.3, b: 0.5 }));
      voice.pluck(heard(n.voice.mid), 0.45 + 0.45 * k); tell("pluck", { force: k, low: true });
      if (reduced) for (const g of golds) this.foil(g.id); else { this.ring = { a: 1.5 * k, t: 0, hz: 8.5, fade: 0.3 }; this.wave = { a: 11 + 9 * k, at: 0, t: 0 }; }
      const near = golds.at(-1); time.drop("tug");
      if (near) time.after(reduced ? 0.15 : ((n.duration - near.voice[1]) * SECOND) / WAVE, () => { const was = voice.playing, at = voice.at; this.laugh(near, () => { if (was && cur === this && view === "note") voice.play(at); }); }, "tug");
    }
    foil(id, swell = true) { (this.gold[id] ??= new Spring(0, how({ d: 0.5, b: 0 }))).go(1); if (swell && !reduced) (this.glow[id] ??= new Spring(0, { d: 0.9, b: 0 })).jump(1).go(0, { d: 1.3, b: 0 }); time.wake(); }
    land() {
      this.landed = true; if (!reduced) this.ring = { a: 1, t: 0, hz: 9.5, fade: 0.2 }; voice.pause(); voice.pluck(heard(this.note.voice.mid), 0.6); voice.room(true); tell("land", { id: this.note.id }); tell("pluck", { force: 1, low: false });
      time.drop("flow"); time.after(1, () => { if (this.landed && !this.panel) this.next(null); }, "flow"); change();
    }
    unland() { this.landed = false; this.settled = false; time.drop("flow"); voice.hush(); this.shut(); voice.room(false); change(); }

    // ---- pieces
    order() { const n = this.note; return this.live.filter((p) => (isAsk(p) && !isAnswered(p, n.answers)) || (p.type === "Keep" && !n.kept.includes(p.id) && !this.offered.has(p.id))); }
    // the next thing she needs, on from the one just answered; a Keep is offered once, when you come to it
    next(after) {
      const all = this.note.pieces, at = after ? all.findIndex((p) => p.id === after) : -1, wait = this.order(), on = (p) => all.indexOf(p) > at;
      const p = after ? wait.find(on) ?? wait.find(isAsk) : wait.find(isAsk); if (p) this.show(p.id); else { this.shut(); this.settled = true; } change(); // settled: nothing more is coming, so the reply may stand at full size
    }
    show(id, ask = true) {
      const p = this.note.pieces.find((q) => q.id === id); if (!p || !this.landed || this.panel?.id === id) return; this.shut(); time.drop("flow"); this.settled = false;
      if (p.type === "Keep") this.offered.add(id); else { const a = this.asks.get(id); a.open.jump(a.home.x > 0.5 ? 1 : a.open.x); a.open.go(1); a.home.go(0); }
      // `at`: a piece takes no touch for its first half second, nor before she has begun to ask it (take)
      const q = { id, piece: p, k: new Spring(0, how({ d: 0.36, b: 0 })), word: p.from - 1, out: false, at: time.now, heard: !ask, touched: false }; q.k.go(1); this.equip(q); this.panels.push(q); this.place();
      if (ask) time.after(0.26, () => this.hear(q), "flow"); tell("show", { piece: p }); change();
    }
    hear(q) {
      q.word = q.piece.from - 1; q.heard = true;
      q.saying = voice.say(q.piece.clip, () => {
        q.word = q.piece.to; q.saying = null;
        // a Keep nobody touched is set aside when she has said it: its mark stays on the kept line, and a tap there brings it back
        if (q.piece.type === "Keep") time.after(0.8, () => { if (this.panel === q && !q.touched && !q.carry.held) this.aside(q.id); }, "flow");
      });
    }
    equip(q) {
      const p = q.piece, n = this.note, L = this.lay, O = (q.open = L.openAt(this.waiting(p.id).length, p)), c = controls(p, O.control, L), done = p.var && isAnswered(p, n.answers) ? n.answers[p.var] : null;
      const onCommit = (v) => this.answer(p.id, v), onShow = (v) => { q.shows = v; tell("shows", { piece: p, value: v }); };
      q.controls = c;
      if (p.type === "Fork") q.hand = new Fork({ ...c, answer: done, onCommit, onShow });
      if (p.type === "Slide") q.hand = new Slide({ ...c, calm: reduced, piece: p, answer: done, onCommit, onShow, onTick: (i) => { voice.tick(i); tell("tick", { piece: p, stop: i }); }, onThud: (force, wall) => { voice.thud(force); tell("thud", { piece: p, force, wall }); if (wall.clip && !q.warned) { q.warned = true; time.after(0.14, () => this.wall(q, wall), "flow"); } }, onWall: (w) => { voice.thud(0.25); this.wall(q, w); } });
      if (p.type === "Beads") q.hand = new Beads({ ...c, names: p.names.map((x) => x.text), answer: done, onCommit, onShow: (names, all) => onShow(all ? names.join(",") : null), onTick: (i) => { voice.tick(i); tell("tick", { piece: p, stop: i }); } });
      // her words, or a Keep's slip: a tap says them again (or keeps it), a drag onto the kept line puts the piece back
      const keep = p.type === "Keep", drop = keep ? () => this.keep(p.id) : () => this.back(p.id), rect = keep ? c.rect : { x: O.words.x, y: O.words.y - 8, w: O.words.w, h: O.words.h + 16 };
      q.carry = new Carry({ rect, goal: L.kept.y, onTap: () => { q.touched = true; keep ? this.keep(p.id) : this.hear(q); }, onDrop: drop, onArm: (v) => { if (v) voice.tick(0); } });
      if (keep) q.hand = q.carry;
    }
    wall(q, w) { if (w.clip) { const i = w.n; q.wallSaid = i; voice.say(w.clip, () => { q.wallSaid = null; }); tell("wall", { piece: q.piece, wall: w }); } }
    shut() { for (const q of this.panels) if (!q.out) { q.out = true; q.k.go(0, how(LEAVE)); q.saying = null; const a = this.asks.get(q.id); if (a && !isAnswered(a.piece, this.note.answers)) a.open.go(0); else if (a) a.home.go(1); } voice.hush(); this.place(); }

    // ---- what you did with one
    recount(h) { this.rest.go(this.owed(), h); }
    answer(id, value) {
      const n = this.note, p = n.pieces.find((q) => q.id === id), before = lineFor(p, n.answers); n.answers = { ...n.answers, [p.var]: value }; voice.hush(); voice.done();
      const q = this.panel, a = this.asks.get(id); tell("answer", { piece: p, value, sentence: lineFor(p, n.answers), before, panel: q });
      a.home.go(1); this.branch(q, value); this.recount(); this.shut(); time.drop("flow"); time.after(0.44, () => this.next(id), "flow"); this.offer(); tell("save", n); change();
    }
    // a Fork's end may grow a question, or take one away. A new one tears free under the half that was chosen
    branch(q = null, value = null) {
      for (const p of this.note.pieces) if (isAsk(p) && p.when) {
        const open = isOpen(p, this.note.answers) && !this.note.back.includes(p.id), a = this.asks.get(p.id);
        if (open && (!a || a.out)) {
          const b = a ?? this.ask(p, true, false), done = isAnswered(p, this.note.answers), e = q?.hand?.ends?.[value]; b.out = false; b.grow.go(1); b.fall.jump(1); this.lights[p.id] = new Spring(1);
          if (e) { b.slot.jump(e.y + e.h / 2); b.sx.jump(Math.max(0, e.x - this.lay.queue.x)); b.sx.go(0); }
          if (!done) time.after(0.12, () => b.home.go(0, { d: 0.62, b: 0 }), "grow"); tell("grow", { piece: p });
        }
        if (!open && a && !a.out) { a.out = true; a.home.go(1); a.grow.go(0); }
      }
    }
    keep(id) { const n = this.note; if (!n.kept.includes(id)) n.kept = [...n.kept, id]; voice.hush(); voice.done(); (this.keeps[id] ??= new Spring(0, how({ d: 0.5, b: 0 }))).go(1); tell("keep", { id, piece: n.pieces.find((p) => p.id === id) }); this.shut(); time.drop("flow"); time.after(0.4, () => this.next(id), "flow"); tell("save", n); change(); }
    aside(id) { tell("aside", { id }); this.shut(); time.drop("flow"); time.after(0.3, () => this.next(id), "flow"); change(); }
    // back onto her line: it stops asking, and the number counts again
    back(id) {
      const n = this.note, p = n.pieces.find((q) => q.id === id), a = this.asks.get(id); if (!p) return; n.back = [...n.back, id]; if (p.var && p.var in n.answers) { const { [p.var]: _, ...more } = n.answers; n.answers = more; }
      voice.hush(); voice.tick(0); tell("back", { piece: p }); this.shut(); if (a) { a.out = true; a.home.go(1, { d: 0.36, b: 0 }); a.grow.go(0); } this.branch(); this.recount(); this.offer(); time.drop("flow"); time.after(0.42, () => this.next(id), "flow"); tell("save", n); change();
    }
    unback() { const id = this.note.back.at(-1); if (!id) return; this.note.back = this.note.back.slice(0, -1); const p = this.note.pieces.find((q) => q.id === id); if (isAsk(p)) { const a = this.asks.get(id) ?? this.ask(p, true, false); a.out = false; a.grow.go(1); a.fall.jump(1); a.home.go(0); this.lights[id] ??= new Spring(1); this.recount(); } this.show(id); change(); }
    offer() { const ready = this.landed && !!this.text && this.text !== this.sentText; this.sendK.go(ready ? 1 : 0); }
    laugh(p, done) { if (!reduced) (this.glow[p.id] ??= new Spring(0, { d: 0.9, b: 0 })).jump(1).go(0, { d: 1.6, b: 0 }); voice.use(this.note, this.url); voice.say(p.clip, done); tell("laugh", { id: this.note.id, piece: p }); time.wake(); }

    // ---- every frame
    tick(dt) {
      let busy = false; const p = this.pull, L = this.lay, go = (s) => { busy = s.tick(dt) || busy; };
      if (this.pouring) { const q = this.pouring; q.at += dt; const u = clamp(q.at / q.long); this.pour.x = this.pour.to = 1 - Math.pow(1 - u, 1.7); this.pour.v = 0; if (u >= 1) this.pouring = null; busy = true; } else go(this.pour);
      for (const s of [this.bub, this.cord, this.sway, this.beadX, this.beadP, this.rest, this.sendK, this.sendC, this.drawn]) go(s);
      if (!p.held || !this.note.holds) go(this.stretch);
      for (const s of [...Object.values(this.lights), ...Object.values(this.keeps), ...Object.values(this.glow), ...Object.values(this.gold)]) go(s);
      if (p.how && !p.held) { const more = p.how.tick(dt); p.x = p.how.x; p.v = p.how.v; busy = true; if (!more) { p.x = p.how.to; p.v = 0; p.how = null; } }
      if (p.held) busy = true;
      if (!this.note.holds && this.started) {
        if (!this.landed && p.x >= 0.999) this.land(); else if (this.landed && p.x < 0.97) this.unland();
        if (cur === this && !this.landed && voice.playing) { voice.level(1 - smooth((p.x - 0.02) / 0.2)); if (p.x > 0.24) { voice.pause(); this.cut = true; } }
        if (cur === this && this.cut && p.x <= 0.02) { this.cut = false; if (!p.held || p.x <= 0) voice.play(voice.at); }
        // the pull is counted: a tick as the tear crosses each row of her line, a little higher every time
        if (cur === this && this.line && this.canPull) { const row = this.line.rowAt(p.x); if (this.rowWas != null && row !== this.rowWas && !this.landed) voice.tick((L.page.rows - row) * 1.3); this.rowWas = row; }
      }
      if (this.ring) { this.ring.t += dt; if (this.ring.t > this.ring.fade * 5) this.ring = null; busy = true; }
      if (this.wave) {
        const w = this.wave, dur = this.note.duration ?? 0; w.t += dt; w.at = w.t * WAVE; busy = true;
        for (const g of this.note.pieces) if (g.type === "Gold" && !this.gold[g.id] && w.at >= (dur - g.voice[1]) * SECOND) this.foil(g.id);
        if (w.at > dur * SECOND + 300) this.wave = null;
      }
      this.place(); const lip = L.lastY + (L.strip - L.lastY) * clamp(p.x);
      for (const a of [...this.asks.values()]) {
        // left behind by the tear, a stretch comes down to its row once the sheet under the page has cleared that row
        a.left = this.landed || !!this.line?.left(a.id, p.x); a.fall.go(this.landed || (a.left && (p.x > 0.78 || lip >= a.slot.to + L.queue.pitch / 2 - 6)) ? 1 : 0);
        go(a.grow); go(a.open); go(a.home); go(a.slot); go(a.sx); go(a.fall); if (a.home.x >= 1 && a.home.to === 1) a.open.jump(0); if (a.out && a.grow.still && a.home.still) this.asks.delete(a.id);
      }
      for (const q of this.panels) { go(q.k); if (q.hand !== q.carry) busy = q.hand.tick(dt) || busy; busy = q.carry.tick(dt) || busy; if (q.saying) q.word = Math.min(q.piece.to, Math.max(q.piece.from - 1, wordAt(this.note.words, voice.second))); }
      this.panels = this.panels.filter((q) => !(q.out && q.k.still));
      this.sendC.go(this.landed && this.settled && !this.panel && this.rest.to <= 0 && !!this.text ? 1 : 0);
      return busy;
    }
    // what line.frame() and the drawing read
    pose(fold, bandRect) {
      const L = this.lay, p = this.pull, held = this.note.holds ? this.stretch.x * 84 : 0, r = this.ring, over = p.x > 1 ? rubber((p.x - 1) * L.bead.travel, 16) : p.x < 0 ? -rubber(-p.x * L.bead.travel, 22) : 0, rings = r ? r.a * Math.exp(-r.t / r.fade) * Math.sin(6.2832 * r.hz * r.t) : 0;
      const bead = { x: L.bead.x + this.beadX.x + this.sway.x * 22 * (1 - clamp(p.x * 4)), y: L.bead.y + clamp(p.x) * L.bead.travel + over + held, press: clamp(this.beadP.x, 0, 1.1), r: L.bead.r };
      const asks = this.ordered().map((a) => { const o = a.pose; o.grow = clamp(a.grow.x); o.open = clamp(a.open.x); o.home = clamp(a.home.x); o.y = a.slot.x; o.x = a.sx.x; o.fall = clamp(a.fall.x); o.left = a.left; return o; });
      const Q = L.queue, queue = this.landed ? this.waiting(this.panel?.id).map((a) => ({ id: a.id, x: Q.x, y: a.slot.x - Q.pitch / 2, w: Q.w, h: Q.pitch })) : [];
      const values = (m) => Object.fromEntries(Object.entries(m).map(([k, s]) => [k, clamp(s.x)]));
      const drawn = this.note.stage === "ready" ? this.note.duration : Math.max(this.drawn.x, cur === this ? voice.at : 0);
      return {
        t: clamp(p.x), raw: p.x, pour: clamp(this.pour.x), cord: this.cord.x, sway: this.sway.x, hold: this.note.holds ? this.stretch.x : 0, ring: rings, wave: this.wave && { a: this.wave.a * Math.exp(-this.wave.t / 1.4), at: this.wave.at }, bead, asks, queue, keeps: values(this.keeps), lights: Object.fromEntries([...this.asks.keys()].map((id) => [id, this.lights[id] ? clamp(this.lights[id].x) : this.landed ? 1 : 0])), glow: values(this.glow), gold: values(this.gold), drawn, page: 1, fold: L.fold,
        bubble: clamp(this.bub.x), band: this.started && (this.landed || this.note.holds) ? fold : 0, bandRect, after: this.after,
        seconds: this.line ? this.line.waiting(clamp(p.x), this.rest.x) : this.note.duration, send: { show: clamp(this.sendK.x), clear: clamp(this.sendC.x) },
      };
    }
  }

  // ---------------------------------------------------------------- the shelf around them
  const fold = new Spring(0, { d: 0.52, b: 0 }), blank = { x: 0, y: 0, w: 0, h: 0 }, nameP = new Press({ rect: blank, onTap: () => toShelf() }), sendP = new Press({ rect: blank, pad: 16, onTap: () => send() });
  const afterP = new Press({ rect: blank, pad: 1e4, onTap: () => cur?.fold?.() }), ghostP = new Press({ rect: blank, onTap: () => untoss() });
  let view = "note", hold = null, tosses = new Map(), done = null, pick = -1, rowP = null, ghost = null; // ghost: a note just thrown. Its place stays open six seconds, and a tap there brings it back
  function sized() { shelf = shelfLayout(size.w, size.h, lives.length + (ghost ? 1 : 0), safe()); lives.forEach((l) => l.fit()); hold = new Hold({ rect: shelf.empty, onStart: listen, onStop: hush, onTap: choose }); tosses = new Map(); for (const l of lives) tosses.set(l, makeToss(l)); }
  const bandOf = (l) => { const i = lives.indexOf(l); return i < 0 ? null : shelf.bands[ghost && i >= ghost.i ? i + 1 : i]; };
  // any note can be thrown: an unheard one by its packet, any by its name. On the shelf a heard one leaves sideways
  const makeToss = (l) => { const field = view === "note" && l === cur, b = bandOf(l); return new Toss({ rect: field ? l.lay.bubble : l.isNew ? b.bubble : b, axis: field || l.isNew ? null : "x", calm: reduced, bounds: size, onTap: () => { if (view === "shelf") openNote(l.note.id); else l.start(); }, onGone: () => throwAway(l.note.id) }); };
  function toShelf() { if (view === "shelf") return; view = "shelf"; time.drop("flow"); time.drop("idle"); time.drop("tug"); voice.pause(); voice.hush(); voice.room(false); if (cur) cur.after = false; if (cur && cur.isNew) { time.drop("light"); cur.pouring = null; cur.pour.go(0, { d: 0.4, b: 0 }); cur.bub.go(1); cur.cord.go(0, LEAVE); cur.pull.how = null; cur.pull.x = 0; } cur?.shut(); reduced ? fold.jump(1) : fold.go(1); if (cur) tosses.set(cur, makeToss(cur)); tell("shelf"); change(); }
  function openNote(id, start = true) {
    const l = lives.find((q) => q.note.id === id); if (!l) return; cur = l; view = "note"; voice.use(l.note, l.url); reduced ? fold.jump(0) : fold.go(0); tosses.set(l, makeToss(l));
    if (l.isNew) { l.started = false; if (start) l.start(); } else if (l.landed) { voice.unlock(); voice.room(true); time.drop("flow"); if (l.rest.to > 0) time.after(0.5, () => l.next(null), "flow"); else l.settled = true; l.offer(); } else if (start) { voice.unlock(); voice.play(voice.at); }
    tell("note", { id }); change();
  }
  function throwAway(id) {
    const i = lives.findIndex((q) => q.note.id === id); if (i < 0) return; const [l] = lives.splice(i, 1); voice.pause(); voice.hush(); tosses.delete(l); tell("thrown", { id, note: l.note });
    ghost = { l, i }; time.drop("ghost"); time.after(6, () => { ghost = null; sized(); change(); }, "ghost");
    if (cur === l) { const was = view; cur = null; view = "shelf"; if (was === "note") { fold.jump(reduced ? 1 : 0); fold.go(1); } }
    sized(); change();
  }
  const untoss = () => { if (!ghost) return; time.drop("ghost"); lives.splice(ghost.i, 0, ghost.l); ghost = null; sized(); tell("untoss"); change(); };

  // ---- Send, inside the release of the thumb. Then her laugh: the note folds away when she has finished, or at the next touch
  async function send() {
    const l = cur, text = l?.text; if (!text || l.after) return; let by = "copied";
    try { if (share) by = (await share(text)) ?? "shared"; else if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ text }); by = "shared"; } else await navigator.clipboard.writeText(text); } catch { return; } // the sheet was closed: nothing was sent
    const golds = l.note.pieces.filter((p) => p.type === "Gold"); l.note.sentAt = new Date().toISOString(); l.sentText = text; done = { how: by, at: time.now }; voice.done(); l.shut(); for (const g of golds) l.foil(g.id, false);
    l.after = true; l.fold = () => { if (!l.after) return; l.after = false; time.drop("flow"); l.offer(); if (view === "note" && cur === l) toShelf(); time.after(0.9, () => (done = null)); };
    tell("sent", { text, how: by }); tell("save", l.note); time.drop("flow");
    if (golds[0]) time.after(0.5, () => { if (l.after) l.laugh(golds[0], () => time.after(0.4, l.fold, "flow")); }, "flow"); else time.after(1.5, l.fold, "flow");
    change();
  }

  // ---- a new note: held, picked or dropped
  let recorder = null, mic = null, micOff = 0;
  // One stream, kept thirty seconds past its last use. The permission prompt takes the touch away, so the first hold records
  // nothing; with the stream still open, the hold after it starts at once.
  function stream() {
    if (!mic) { const m = (mic = { ready: null, stream: null }); m.ready = navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => (m.stream = s)); m.ready.catch(() => { if (mic === m) mic = null; }); }
    clearTimeout(micOff); micOff = setTimeout(function off() { if (recorder) { micOff = setTimeout(off, 5000); return; } mic?.stream?.getTracks().forEach((t) => t.stop()); mic = null; }, 30000); return mic.ready;
  }
  async function listen() {
    try {
      const s = await stream(); if (!hold.held) return;
      const parts = [], rec = new MediaRecorder(s); rec.ondataavailable = (e) => parts.push(e.data); rec.onstop = () => { if (rec.keep) arrive(new Blob(parts, { type: rec.mimeType }), "hold", rec.long); }; rec.start(); recorder = rec;
    } catch { hold.refuse(); time.wake(); }
  }
  function hush(long) { if (!recorder) return; recorder.keep = long > 0.6; recorder.long = long; recorder.stop(); recorder = null; }
  function choose() { const i = document.createElement("input"); i.type = "file"; i.accept = "audio/*,.opus,.m4a,.ogg"; i.onchange = () => i.files[0] && arrive(i.files[0], "file"); i.click(); }
  // The app posts `blob` and passes each line of the answer to feed(). Until then it is a bubble that plays.
  function arrive(blob, source = "file", duration = null) {
    const id = "n" + Math.round(Date.now()).toString(36), note = { v: 1, id, person: { id, name: null }, source, receivedAt: new Date().toISOString(), stage: duration ? "sounding" : "arriving", audio: { url: URL.createObjectURL(blob), type: blob.type, bytes: blob.size }, duration, words: [], answers: {}, back: [], kept: [], sentAt: null, hours: null };
    add(note, location.href); openNote(id, source === "hold"); tell("arrive", { id, blob }); return id;
  }
  function add(note, url) { const l = new Life(note, url); lives.push(l); sized(); return l; }
  // The first machine: one JSON object per line of POST /api/note
  function feed(id, e) {
    const l = lives.find((q) => q.note.id === id), n = l?.note; if (!n) return;
    if (e.e === "sound") { n.audio = typeof e.audio === "object" ? e.audio : n.audio; n.duration = e.duration; n.stage = "sounding"; }
    if (e.e === "line") { Object.assign(n, { fps: e.fps, loud: e.loud, pitch: e.pitch, voice: e.voice, tone: e.tone, pieces: n.pieces ?? [] }); n.stage = "hearing"; l.begin(); }
    if (e.e === "heard") { n.words = e.words; n.stage = "writing"; }
    if (e.e === "screen") { const from = Math.max(l.drawn.x, voice.at); Object.assign(n, { program: e.program, pieces: e.pieces, holds: e.holds, seconds: e.seconds }); l.begin(); l.drawn.jump(from); n.stage = "writing"; l.drawn.go(n.duration, { d: 1, b: 0 }); time.after(0.9, () => { n.stage = "ready"; if (l.started) l.light(0); tell("stage", { id, stage: n.stage }); change(); }, "stage"); }
    if (e.e === "plain") n.stage = "plain";
    if (e.e === "hours" && e.hours) {
      n.hours = e.hours; n.pieces = n.pieces.map((p) => (p.id === e.hours.piece ? addHours(p, e.hours) : p)); const p = n.pieces.find((q) => q.id === e.hours.piece), a = l.asks.get(p.id);
      if (a) { a.piece = p; const owes = !isAnswered(p, n.answers); if (owes && a.home.to === 1) a.home.go(0); } for (const q of l.panels) if (q.id === p.id) { q.piece = p; q.hand.rewall(p); } l.recount(); l.offer();
    }
    tell("stage", { id, stage: n.stage }); change();
  }

  // ---------------------------------------------------------------- one finger at a time, sent to whatever is under it
  const here = () => (time.frozen ? time.now : performance.now() / 1000);
  // The bead. A drag may start anywhere in the thumb's half and moves it by what the thumb moves; a tap counts only on the washer.
  function beadHand(l) {
    const p = l.pull, L = l.lay, H = new Hand(); let x0, gain = 1, near = true;
    return {
      held: false, cursor: "grab",
      down(q) {
        H.begin(q); this.held = p.held = true; this.was = p.how?.to; near = Math.hypot(q.x - L.bead.x - l.beadX.x, q.y - L.bead.y - clamp(p.x) * L.bead.travel) < 44;
        p.how = null; p.v = 0; x0 = l.note.holds ? l.stretch.x : p.x; if (near) l.beadP.go(1, PRESS); l.sway.go(0, SETTLE); time.drop("tug");
        // a thumb that starts low on the screen still has the whole pull in reach
        const room = size.h - (safe().safeBottom || 0) - 8 - q.y, need = (1 - clamp(p.x)) * L.bead.travel; gain = l.landed || l.note.holds ? 1 : clamp(need / Math.max(48, room), 1, 2.4);
      },
      move(q) {
        H.go(q); if (!H.moved) return; const d = H.lead(q); l.beadP.go(1, PRESS); l.beadX.x = l.beadX.to = rubber(d.x, 46, 0.35); l.beadX.v = 0;
        if (l.note.holds) { const was = rubberBack(x0), v = was + d.y; l.stretch.x = l.stretch.to = v > 0 ? rubber(v, 110, 0.7) / 84 : -rubber(-v, 24) / 84; l.stretch.v = 0; return; }
        p.x = x0 + (d.y * (d.y > 0 ? gain : 1)) / L.bead.travel;
      },
      up(q) {
        if (!this.held) return; this.held = p.held = false; l.beadP.go(0, PRESS); l.beadX.go(0, { d: 0.45, b: 0.25 });
        if (H.tapped(q)) {
          if (!l.note.holds) p.x = x0; else l.stretch.go(l.stretch.to);
          if (near) return l.note.holds ? l.tug() : l.drive(this.was != null ? 1 - Math.round(this.was) : p.x > 0.5 ? 0 : 1);
          // a thumb that only landed somewhere below spends nothing: the washer sways once, and a pull under way goes on
          if (this.was != null) return l.drive(this.was); if (!reduced && p.x <= 0) { l.sway.x = l.sway.x || 1e-3; l.sway.v = 4.4; l.sway.to = 0; } return;
        }
        if (l.note.holds) return l.let();
        const v = (H.speed.read(q.t).y * gain) / L.bead.travel; p.v = clamp(v, -7, 7); p.x = clamp(p.x, -0.1, 1.1);
        l.drive(v > 1.5 ? 1 : v < -1.5 ? 0 : p.x + v * 0.16 > 0.5 ? 1 : 0, true);
      },
      cancel() { this.held = p.held = false; l.beadP.go(0); l.beadX.go(0); l.note.holds ? l.stretch.go(0, SETTLE) : l.drive(p.x > 0.5 ? 1 : 0, true); },
    };
  }
  const rubberBack = (k) => { const y = clamp(k * 84, 0, 104); return (y * 110) / (0.7 * (110 - y)); };
  // the kept line: press and she plays from there; a mark opens what it marks, and is a full thumb wide to the touch
  function keptHand(l) {
    const L = l.lay; let last = -9; const H = new Hand();
    const at = (q) => { const s = l.line.secondAt(q.x); time.drop("kept"); voice.unlock(); voice.play(s); last = q.t; };
    return {
      cursor: "pointer",
      down(q) { H.begin(q); const s = l.line.secondAt(q.x), near = (22 / L.kept.w) * l.note.duration; let best = null, d = near; for (const p of l.live) { const m = Math.max(0, p.voice[0] - s, s - p.voice[1]); if (m < d) { d = m; best = p; } } this.mark = best; this.was = voice.playing; if (!best) at(q); },
      move(q) { H.go(q); if (H.moved) this.mark = null; if (H.moved && q.t - last > 0.14) at(q); },
      up() { const p = this.mark; if (p) { if (p.type === "Gold") l.laugh(p); else if (p.type === "Keep" && l.note.kept.includes(p.id)) l.laugh(p); else l.show(p.id); change(); } else if (!H.moved && this.was) voice.pause(); },
      cancel() {},
    };
  }
  // the page: touch her line and she goes on from there; touch a laugh and she laughs; touch nothing and she waits
  const pageHand = (l) => ({ down(q) { this.p = q; }, move(q) { if (Math.hypot(q.x - this.p.x, q.y - this.p.y) > 14) this.p = null; }, up() { if (!this.p) return; const h = l.line?.hit(this.p.x, this.p.y, 24); voice.unlock(); if (h) { const g = h.kind === 2 && l.note.pieces.find((p) => p.id === h.piece); voice.play(g ? g.clip.a : h.second); if (g && !reduced) (l.glow[g.id] ??= new Spring(0, { d: 1.2, b: 0 })).jump(1).go(0); } else voice.playing ? voice.pause() : voice.play(voice.at); change(); }, cancel() {} });
  // a band on the shelf: tap opens it, a thumb along it plays only the laughs
  function bandHand(l) {
    const b = bandOf(l), K = b.line, H = new Hand(); let at = null;
    const run = (q) => { const s = l.line.secondAt(q.x, K), near = (12 / K.w) * l.note.duration, g = l.note.pieces.find((p) => p.type === "Gold" && s > p.voice[0] - near && s < p.voice[1] + near) ?? null; if (g !== at) { at = g; if (g) l.laugh(g); } };
    return { cursor: "pointer", down(q) { H.begin(q); voice.unlock(); }, move(q) { H.go(q); if (H.moved && !l.isNew) run(q); }, up(q) { if (H.tapped(q) && inside(q, b)) openNote(l.note.id); }, cancel() {} };
  }
  const rowHand = (l, row) => (rowP = Object.assign(new Press({ rect: { ...row }, onTap: () => { l.show(row.id); } }), { id: row.id }));

  // What a touch at q would take hold of. `peek` only asks, for the cursor; nothing is made or changed.
  function take(q, peek = false) {
    const say = (c, h) => { cursor = c; return h; }; cursor = "default";
    if (view === "shelf") {
      if (ghost && inside(q, shelf.bands[ghost.i])) { ghostP.rect = shelf.bands[ghost.i]; return say("pointer", ghostP); }
      if (inside(q, shelf.empty, 10)) return say("pointer", hold);
      const l = lives.find((x) => inside(q, bandOf(x))); if (!l) return null; const b = bandOf(l);
      if (l.isNew && inside(q, b.bubble, 10)) return say("pointer", tosses.get(l)); if (q.x < b.line.x - 8) return say("grab", tosses.get(l));
      return say("pointer", peek ? true : bandHand(l));
    }
    const l = cur; if (!l) return null; const L = l.lay;
    if (!l.started) return inside(q, L.bubble, 8) ? say("pointer", tosses.get(l)) : q.y < L.top.y + L.top.h && q.x < size.w / 2 ? say("pointer", nameHand(L)) : null;
    if (q.y < L.top.y + L.top.h + 6 && q.x > L.top.x - 12 && q.x < L.top.x + L.top.w * 0.5) return say("pointer", nameHand(L));
    if (l.after) return say("default", afterP);
    if (l.landed) {
      if (Math.hypot(q.x - L.bead.x - l.beadX.x, q.y - L.bead.park) < 27) return say("grab", peek ? true : beadHand(l));
      const W = where() ?? {}; if (l.sendK.to && W.send && inside(q, W.send, 8)) { sendP.rect = W.send; return say("pointer", sendP); }
      if (Math.abs(q.y - L.kept.y) < 22) return say("pointer", peek ? true : keptHand(l));
      const p = l.panel;
      if (p) {
        const fresh = time.now - p.at < 0.5 || !p.heard; // an answer is never taken for a question not yet heard
        if (p.hand !== p.carry && inside(q, p.controls.hit ?? p.controls.rect, 8)) return fresh ? null : say(p.piece.type === "Fork" ? "pointer" : "grab", p.hand);
        if (inside(q, p.carry.rect, 4)) return fresh && p.piece.type === "Keep" ? null : say("pointer", p.carry);
      }
      const row = [...(W.rows ?? []), ...l.pose(0, null).queue].find((r) => inside(q, r) && r.id !== p?.id); return row ? say("pointer", peek ? true : rowHand(l, row)) : null;
    }
    if (l.canPull) { const d = Math.hypot(q.x - L.bead.x, q.y - L.bead.y - l.pull.x * L.bead.travel); if (d < 44 || q.y > L.bead.y + l.pull.x * L.bead.travel + 34) return say(d < 44 ? "grab" : "default", peek ? true : beadHand(l)); }
    return say(l.line?.hit(q.x, q.y, 16) ? "pointer" : "default", peek ? true : pageHand(l));
  }
  const nameHand = (L) => { nameP.rect = { x: L.top.x, y: L.top.y, w: L.top.w * 0.5, h: L.top.h }; return nameP; };
  const pointer = {
    // a touch that starts in the outer 24 px belongs to the browser's back swipe: it is read as starting just inside
    down(x, y, t = here()) { if (active) return false; time.drop("idle"); const q = { x: size.w < 760 ? clamp(x, 24, size.w - 24) : x, y, t }, h = take(q); if (!h) return false; active = h; if (h === hold && touching && navigator.mediaDevices) stream().catch(() => {}); h.down(q); change(); return true; },
    move(x, y, t = here()) { if (active) { active.move({ x, y, t }); time.wake(); } },
    up(x, y, t = here()) { if (!active) return; const h = active; active = null; h.up({ x, y, t }); change(); },
    cancel() { if (!active) return; const h = active; active = null; h.cancel(); change(); },
    get held() { return !!active; },
  };
  function attach(el) {
    const spot = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, e.timeStamp / 1000]; }; let id = null;
    // the arrow says what can be touched; nothing else answers a hover
    const point = (e) => { if (e.pointerType !== "mouse") return; if (id != null) { el.style.cursor = cursor === "grab" ? "grabbing" : cursor; return; } const [x, y] = spot(e); take({ x, y, t: 0 }, true); el.style.cursor = cursor; };
    el.style.touchAction = "none"; el.style.userSelect = el.style.webkitUserSelect = "none"; el.style.webkitTouchCallout = "none";
    el.addEventListener("pointerdown", (e) => { if (id != null || (e.button ?? 0) > 0 || e.target.closest?.("input")) return; id = e.pointerId; try { el.setPointerCapture(id); } catch {} if (document.activeElement?.tagName === "INPUT") document.activeElement.blur(); touching = e.pointerType === "touch"; if (!pointer.down(...spot(e))) id = null; touching = false; point(e); });
    el.addEventListener("pointermove", (e) => { if (e.pointerId !== id) { if (id == null) point(e); return; } for (const c of e.getCoalescedEvents?.() ?? []) pointer.move(...spot(c)); pointer.move(...spot(e)); });
    el.addEventListener("pointerup", (e) => { if (e.pointerId !== id) return; id = null; touching = e.pointerType === "touch"; pointer.up(...spot(e)); touching = false; point(e); });
    el.addEventListener("pointercancel", (e) => { if (e.pointerId !== id) return; id = null; pointer.cancel(); });
    // her voice starts here on a touch screen, and a start Safari refused is tried again on every later touch
    for (const k of ["touchend", "click"]) el.addEventListener(k, () => { if (pending) { pending = null; voice.unlock(); voice.play(0); } else if (cur?.started) { voice.unlock(); if (voice.blocked) { voice.blocked = false; voice.play(voice.at); } } });
    el.addEventListener("dragover", (e) => e.preventDefault()); el.addEventListener("drop", (e) => { e.preventDefault(); const b = e.dataTransfer.files[0]; if (b) arrive(b, "file"); });
    addEventListener("keydown", (e) => { if (e.target.tagName === "INPUT" || e.altKey) return; if (press(e.key, e)) e.preventDefault(); });
    const fit = () => { const r = el.getBoundingClientRect(); if (r.width && (r.width !== size.w || r.height !== size.h)) { size = { w: r.width, h: r.height }; sized(); change(); } }; new ResizeObserver(fit).observe(el); fit();
  }

  // ---------------------------------------------------------------- a laptop's keys
  function press(k, e = {}) {
    const l = cur;
    if ((e.metaKey || e.ctrlKey) && k === "z") { view === "shelf" ? untoss() : l?.unback(); return true; }
    if ((e.metaKey || e.ctrlKey) && k !== "Enter") return false;
    if (view === "shelf") {
      if (k === "ArrowDown" || k === "ArrowUp") { pick = clamp(pick + (k === "ArrowDown" ? 1 : -1), 0, lives.length - 1); change(); return true; }
      if (k === "Enter" && lives[pick]) { openNote(lives[pick].note.id); return true; }
      if ((k === "Backspace" || k === "Delete") && lives[pick]) { throwAway(lives[pick].note.id); pick = -1; return true; } return false;
    }
    if (!l) return false; if (l.after) { l.fold(); return true; } if (k === "Escape") { toShelf(); return true; }
    if (!l.started) { if (k === " " || k === "Enter") { l.start(); return true; } return false; }
    if (k === " ") { if (!e.repeat) l.drive(l.pull.how ? 1 - l.pull.how.to : l.pull.x > 0.5 ? 0 : 1); return true; }
    if (!l.landed) return false; const q = l.panel;
    if (k === "Enter" && (e.metaKey || e.ctrlKey || !q)) { if (l.sendK.to) { sendP.p.jump(1).go(0); send(); return true; } return false; }
    if (q && k === "Backspace") { l.back(q.id); return true; }
    if (q && k === "r") { l.hear(q); return true; }
    if (q && q.hand.key(k)) { q.touched = true; change(); return true; }
    if (k === "ArrowDown" || k === "ArrowUp" || k === "Tab") { const a = l.ordered().filter((x) => !x.out), i = a.findIndex((x) => x.id === q?.id), n = a[clamp(i + (k === "ArrowUp" || e.shiftKey ? -1 : 1), 0, a.length - 1)]; if (n) l.show(n.id); return true; }
    return false;
  }

  // ---------------------------------------------------------------- time
  time.run((dt) => {
    let busy = voice.tickOver(); for (const l of lives) busy = l.tick(dt) || busy; busy = fold.tick(dt) || busy;
    for (const h of [nameP, sendP, afterP, ghostP, rowP, hold, ...tosses.values()]) if (h) busy = h.tick(dt) || busy; return busy;
  });
  const engine = {
    time, voice, on, attach, pointer, press, feed, arrive, openNote, toShelf, send, throwAway, untoss, reduced,
    name(id, text) { const l = lives.find((q) => q.note.id === id), t = text.trim().slice(0, 40); if (l && t) { l.note.person.name = t; tell("save", l.note); change(); } },
    get notes() { return lives; }, get life() { return cur; }, get note() { return cur?.note ?? null; }, get line() { return cur?.line ?? null; }, get layout() { return cur?.lay ?? null; }, get shelf() { return shelf; }, get view() { return view; }, get phase() { return cur?.phase ?? null; }, get size() { return size; }, get picked() { return view === "shelf" ? pick : -1; },
    get panels() { return cur?.panels ?? []; }, get text() { return cur?.text ?? ""; }, get open() { return cur?.panel?.piece ?? null; }, get sentAs() { return done?.how ?? null; }, get thrown() { return ghost; },
    // the sentence standing in a question's row, if it has one
    sentence: (id, l = cur) => { const p = l.note.pieces.find((q) => q.id === id); return p && isAnswered(p, l.note.answers) && isOpen(p, l.note.answers) && !l.note.back.includes(id) ? lineFor(p, l.note.answers) : null; },
    // everything that moves, as numbers, for this frame
    get pose() {
      const f = clamp(fold.x), l = cur, full = { x: 0, y: 0, w: size.w, h: size.h }, p = l ? l.pose(f, bandOf(l)?.line) : {}; p.fold01 = f;
      p.clock = l && l.note.duration != null ? digits(p.seconds) : ""; p.name = nameP.v; p.sendPress = sendP.v.press; p.row = rowP ? { id: rowP.id, press: rowP.v.press } : null; p.empty = hold?.v;
      p.ghost = ghost ? { i: ghost.i, id: ghost.l.note.id, press: ghostP.v.press, band: shelf.bands[ghost.i] } : null;
      if (l) { const b = bandOf(l), T = tosses.get(l).v; p.toss = T; p.bubbleRect = b ? mixRect(l.lay.bubble, b.bubble, f) : l.lay.bubble; p.field = b ? mixRect(full, b, f) : full; p.second = voice.talking ? voice.second : l.started && !l.landed ? voice.at : null; p.talking = voice.talking; p.fromKept = l.landed && voice.playing; }
      else p.field = ghost ? mixRect(full, shelf.bands[ghost.i], f) : full;
      return p;
    },
    // a person's line lying on its band: hand it to l.line.frame()
    shelfPose: (l) => ({ ...l.pose(1, bandOf(l).line), band: 1, bandRect: bandOf(l).line, page: 0, cord: 0, strands: false, t: 1 }),
    tossOf: (l) => tosses.get(l)?.v, bandOf, say, clock: digits,
  };

  // ---------------------------------------------------------------- the notes themselves
  for (const id of people) fresh.set(id, await (await fetch(new URL(`${id}/note.json`, base))).json());
  function reset() { time.due = []; active = null; rowP = null; done = null; pick = -1; ghost = null; pending = null; voice.reset(); lives.length = 0; for (const [id, n] of fresh) lives.push(new Life(copy(n), new URL(`${id}/`, base).href)); cur = lives[0]; view = "note"; fold.jump(0); sized(); voice.use(cur.note, cur.url); }
  reset();
  expose(engine, { reset, get cur() { return cur; }, lives, fold, setShare: (f) => (share = f), where: () => where() ?? {} });
  return engine;
}

// ---------------------------------------------------------------- window.ear: how the rig, or a person in the console, puts it anywhere
export const FILM = { pot: "a", bench: "16:00", who: { Sam: true, Nell: true }, cushions: "b", day: "thursday", home: "b", key_option: "b" };
function expose(engine, inner) {
  // Every move below is a generator: one yield is one frame, a sixtieth of a second. goto() runs them flat out without drawing;
  // film() hands them to the rig a frame at a time, so the stills and the recording come from the same hands.
  const { time, pointer, voice } = engine, FRAME = 1000 / 60, finger = (type, x, y) => pointer[type](x, y), life = () => inner.cur;
  // a frame may yield a promise (Send waits on the share sheet or the clipboard): time stands still until it settles
  const run = async (g) => { for (const x of g) { if (x) await x; time.step(FRAME, false); } };
  const later = () => new Promise((r) => setTimeout(r, 0));
  function* wait(ms) { for (let n = Math.round(ms / FRAME); n > 0; n--) yield; }
  function* glide(x0, y0, x1, y1, ms) { const n = Math.max(1, Math.round(ms / FRAME)); for (let i = 1; i <= n; i++) { const u = i / n, e = u * u * (3 - 2 * u); finger("move", x0 + (x1 - x0) * e, y0 + (y1 - y0) * e); yield; } }
  function* tap(x, y, ms = 90) { finger("down", x, y); yield* wait(ms); finger("up", x, y); }
  function* lit(id) { inner.reset(); if (id !== "mum") { engine.openNote(id, false); inner.fold.jump(0); } yield* wait(500); const r = life().lay.bubble; yield* tap(r.x + r.w * 0.5, r.y + r.h * 0.62); yield* wait(5200); }
  // the pull as a thumb makes it: a little over a second, down the washer's own path
  function* pull(down = true, ms = 1100) { const L = life().lay, x = L.bead.x, y0 = L.bead.y + (down ? 0 : L.bead.travel), y1 = down ? y0 + L.bead.travel : L.bead.y; finger("down", x, y0); yield* wait(70); yield* glide(x, y0, x, y1, ms); finger("up", x, y1); yield* wait(700); }
  // until a piece is open and she has finished asking it
  function* asked() { for (let i = 0; i < 600; i++) { const q = life().panel; if (q && !q.saying && q.word >= q.piece.from) break; if (!q && life().landed && i > 36) break; yield; } yield* wait(450); }
  // the thumb on the open piece, by the rule of the hand: down, along, and (unless it stays) up
  function* thumb(stay = false) {
    const q = life().panel, h = q.hand, p = q.piece, c = q.controls.rect, want = FILM[p.id];
    if (p.type === "Fork") { const e = h.ends[want], m = c.x + c.w / 2, x = want === "a" ? m - Math.min(150, e.w * 0.5) : m + Math.min(150, e.w * 0.5), y = e.y + e.h * 0.6; finger("down", x, y); yield* wait(stay ? 300 : 170); if (!stay) finger("up", x, y); }
    if (p.type === "Slide") {
      const y = h.v.y, k = p.rail.indexOf(want), x0 = h.X(h.hi) - 10; let x = h.X(k); finger("down", x0, y); yield* wait(120); yield* glide(x0, y, x, y, 560);
      // a thumb looks and corrects: a crawl moves the tab half as far as the hand
      for (let i = 0; i < 8 && h.stop !== k; i++) { const to = x + (h.X(k) - h.v.x) * 1.6; yield* glide(x, y, to, y, 140); x = to; yield* wait(60); }
      yield* wait(260); if (!stay) finger("up", x, y);
    }
    if (p.type === "Beads") for (const [i, b] of h.v.beads.entries()) { const x1 = want[b.name] ? b.right : b.left, half = stay && i === h.v.beads.length - 1, x0 = b.x, x = half ? x0 + (x1 - x0) * 0.55 : x1 + Math.sign(x1 - x0) * 14; finger("down", x0, b.y); yield* wait(80); yield* glide(x0, b.y, x, b.y, 240); if (half) yield* wait(80); else { finger("up", x, b.y); yield* wait(i < h.v.beads.length - 1 ? 300 : 0); } }
    if (p.type === "Keep") { finger("down", c.x + c.w * 0.4, c.y + c.h / 2); yield* wait(stay ? 220 : 120); if (!stay) finger("up", c.x + c.w * 0.4, c.y + c.h / 2); }
  }
  const owner = (id) => (life().note.pieces.some((p) => p.id === id) ? life() : inner.lives.find((l) => l.note.pieces?.some((p) => p.id === id))).note.id;
  function* to(id) { yield* lit(owner(id)); yield* pull(); for (let i = 0; i < 9; i++) { yield* asked(); if (life().panel?.id === id) return; if (!life().panel) break; yield* thumb(); yield* wait(60); } if (life().panel?.id !== id) { life().show(id); yield* asked(); } }
  function* answerAll() { for (let i = 0; i < 9; i++) { yield* asked(); if (!life().panel) break; yield* thumb(); yield* wait(60); } yield* wait(900); }
  function* push(x1, ms = 360, hold = 420) { const h = life().panel.hand, y = h.v.y, x0 = h.X(h.hi) - 10; finger("down", x0, y); yield* wait(80); yield* glide(x0, y, x1, y, ms); yield* wait(hold); }
  function* send() { time.paint(); const s = inner.where().send; yield* tap(s.x + s.w / 2, s.y + s.h / 2, 110); yield later(); }
  function* tug() { yield* lit("grandad"); const L = life().lay, x = L.bead.x, y = L.bead.y; finger("down", x, y); yield* wait(40); yield* glide(x, y, x, y + 200, 420); yield* wait(150); }
  const states = {
    bubble: function* () { inner.reset(); }, pour: function* () { yield* lit("mum"); }, lit: function* () { yield* lit("mum"); },
    landed: function* () { yield* lit("mum"); yield* pull(); },
    wall: function* () { yield* to("bench"); const h = life().panel.hand; yield* push(h.X(h.lo) - 52); },
    place: function* () { yield* to("bench"); engine.feed("mum", { e: "hours", hours: PLACE }); yield* wait(700); const h = life().panel.hand; yield* push(h.X(h.hi) + 40, 300, 300); },
    branch: function* () { yield* to("home"); yield* thumb(); yield* wait(440); yield* asked(); },
    held: function* () { yield* tug(); },
    // let go: the pluck, then the wave on its way up his line
    plucked: function* () { yield* tug(); const L = life().lay; finger("up", L.bead.x, L.bead.y + 200); yield* wait(130); },
    waved: function* () { yield* tug(); const L = life().lay; finger("up", L.bead.x, L.bead.y + 200); yield* wait(620); },
    given: function* () { yield* tug(); const L = life().lay; finger("up", L.bead.x, L.bead.y + 200); yield* wait(2600); },
    ready: function* () { yield* lit("mum"); yield* pull(); yield* answerAll(); },
    sent: function* () { yield* states.ready(); yield* send(); yield* wait(1500); }, shelf: function* () { yield* states.ready(); yield* send(); yield* wait(9400); },
    nameless: function* () { inner.reset(); life().note.person.name = null; },
    named: function* () { inner.reset(); life().note.person.name = null; yield* lit0(); },
    back: function* () { yield* to("who"); const r = life().panel.carry.rect, x = r.x + 60, y = r.y + r.h / 2, L = life().lay; finger("down", x, y); yield* wait(60); yield* glide(x, y, x + 40, L.kept.y - 70, 330); yield* wait(120); },
    // a note thrown off the shelf: its place stays open
    thrown: function* () { yield* states.shelf(); const b = engine.bandOf(inner.lives[1]), x = b.x + 40, y = b.y + b.h / 2; finger("down", x, y); yield* wait(50); yield* glide(x, y, x + 260, y, 160); finger("up", x + 260, y); yield* wait(1300); },
    // the film: tap, she talks, pull, answer everything, send, her laugh, the shelf
    film: function* () { inner.reset(); yield* wait(700); const r = life().lay.bubble; yield* tap(r.x + r.w * 0.5, r.y + r.h * 0.62); yield* wait(5400); yield* pull(); yield* answerAll(); yield* send(); yield* wait(9600); },
    // the landlord, whose answer grows a question; and Grandad, who asks nothing
    film2: function* () { yield* lit("landlord"); yield* pull(); yield* answerAll(); yield* wait(600); },
    film3: function* () { yield* tug(); const L = life().lay; finger("up", L.bead.x, L.bead.y + 200); yield* wait(4200); },
  };
  function* lit0() { yield* wait(500); const r = life().lay.bubble; yield* tap(r.x + r.w * 0.5, r.y + r.h * 0.62); yield* wait(5200); }
  // "pull:0.4", "piece:bench", "piece:bench:thumb", "piece:bench:travel", "piece:bench:answered", "lit:grandad", "landed:landlord", "ready:landlord", "pour:3000", or a name above
  function* named(name) {
    const [a, b, c] = name.split(":");
    if (a === "pull") { yield* lit("mum"); const l = life(); l.pull.how = null; l.pull.v = 0; l.pull.x = +b; yield* wait(560); }
    else if (a === "pour" && b) { inner.reset(); yield* wait(300); const r = life().lay.bubble; yield* tap(r.x + r.w * 0.5, r.y + r.h * 0.62); yield* wait(+b); }
    else if (a === "piece") { yield* to(b); if (c === "thumb") yield* thumb(true); if (c === "travel" || c === "answered") { yield* thumb(); yield* wait(c === "travel" ? 150 : 1500); } }
    else if (b && (a === "lit" || a === "landed" || a === "ready")) { yield* lit(b); if (a !== "lit") yield* pull(); if (a === "ready") yield* answerAll(); }
    else if (states[a]) yield* states[a]();
    else throw new Error("no such state: " + name);
  }
  let reel = null;
  const quiet = () => { if (engine.pointer.held) engine.pointer.cancel(); time.freeze(true); voice.mute = true; inner.setShare(async () => "copied"); };
  const ear = {
    engine, states: [...Object.keys(states), "pull:<t>", "pour:<ms>", "piece:<id>[:thumb|:travel|:answered]", "lit:<id>", "landed:<id>", "ready:<id>"], FILM, PLACE,
    ready: document.fonts ? document.fonts.ready : Promise.resolve(),
    async goto(name) { quiet(); await run(named(name)); ear.settle(); time.paint(); },
    // the rig's recording: film(name) once, then frame() until it says it is done
    film(name = "film") { quiet(); voice.log.length = 0; reel = { g: named(name), at: time.now }; return reel.at; },
    async frame() { const r = reel.g.next(); if (r.value) await r.value; time.step(FRAME, true); for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.currentTime ?? 0) + FRAME; } return r.done; },
    setPull(t) { const l = life(); l.pull.how = null; l.pull.v = 0; l.pull.x = t; time.step(1, true); }, answer(id, v) { const l = life(); if (l.panel?.id !== id) l.show(id, false); l.answer(id, v); time.wake(); },
    freeze(on = true) { time.freeze(on); }, step(ms) { time.step(ms); for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.currentTime ?? 0) + ms; } },
    settle() { for (const a of document.getAnimations()) a.finish?.(); }, finger, thumb: (stay) => run(thumb(stay)).then(() => time.paint()), get log() { return voice.log; }, get pose() { return engine.pose; }, get now() { return time.now; },
  };
  globalThis.ear = ear;
}
// Only for looking at the second wall: the sample's real hours are not in note.json yet.
const PLACE = { piece: "bench", name: "Hazelwood", day: "saturday", opens: null, closes: "17:00" };
