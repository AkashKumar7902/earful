// Earful's engine: notes, the two state machines, the pull, every touch and key. It draws nothing.
// A page calls createEngine(), attaches its stage, and on every draw reads engine.pose, engine.panels and engine.line.frame(engine.pose).
// The notes come from the notebook (sync). What a note asks, and its answers, come from OpenUI: each ready note's program is
// rendered by OpenUI's Renderer, and every component it renders puts a holder in `bridge` (lib/client/screen.tsx). A piece
// stands only while OpenUI renders it, its answer is OpenUI's $variable, and an answer goes back through holder.set.
import { Clock, Spring, Glide, Run, Nudge, clamp, mix, smooth, rubber, PRESS, MOVE, TRAY, LEAVE, SETTLE } from "./motion.js";
import { ASKS, seconds, clock as digits, isAnswered, addHours } from "../../contract/check.ts";
import { say } from "../../contract/library.ts";
import { createLine, layout as baseLayout, shelfLayout as baseShelf, controls as baseControls } from "./line.js";
import { createVoice, wordAt } from "./voice.js";
import { Hand, Press, Fork, Slide, Beads, Carry, Toss, Hold } from "./gestures.js";

const copy = (o) => JSON.parse(JSON.stringify(o)), isAsk = (p) => ASKS.includes(p.type), NONE = new Map();
const inside = (p, r, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
const mixRect = (a, b, k) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k) });
// A pluck is pitched in the speaker's own voice, an octave up until a phone's speaker can carry it.
const heard = (hz) => { let f = hz || 180; while (f < 180) f *= 2; return f; };
// The tear already started: once the loose end has dropped, the tear is this far along (of the whole pull), and the sheet
// under her last row hangs open for a line of her words: her first question stands in the opening (draw.js, peek). The
// hand only has to finish it.
const GAP = 0.02;
// Her limit, when it is the next thing she says after the question ("What time can you get here? Not before three, mind"):
// it is heard with the question, and lights on its wall as she says it.
const limitOf = (p) => { const n = (p.walls ?? []).findIndex((w) => w.by === "her" && w.clip && w.from != null && w.from > p.to && w.from - p.to <= 3 && w.clip.a - p.clip.b < 1.5); return n < 0 ? null : { w: p.walls[n], n }; };

// measure(piece, width, wide): the height her words need. where(): { send, rows } as the page last drew them. reduced: no motion of its own.
// bring(blob, source): hands a new sound to the notebook and resolves to the new note's id, once sync() has given it to the engine.
// tall(text, width, wide): the height a sentence of yours takes. still(): the band of colour has stopped moving, as drawn.
// word(text, wide): how wide a tag's word is set, so a day's tag is as wide as its name needs.
export function createEngine({ layout = baseLayout, shelfLayout = baseShelf, controls = baseControls, share = null, safe = () => ({}), measure = null, tall = null, word = null, wait = null, still = () => true, where = () => ({}), reduced = false, bring = null } = {}) {
  const time = new Clock(), voice = createVoice(time), subs = new Map(), lives = [];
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
      this.pull = { x: 0, v: 0, how: null, held: false }; this.beadX = new Spring(0, SETTLE); this.beadP = new Spring(0, PRESS); this.gap = new Spring(0, { d: 0.5, b: 0 }); this.park = new Spring(0, { d: 0.3, b: 0 }); this.rest = new Spring(0, { d: 0.55, b: 0 });
      this.ring = null; this.sendK = new Spring(0, TRAY); this.sendC = new Spring(0, { d: 0.45, b: 0 }); this.drawn = new Spring(note.duration ?? 0, { d: 0.9, b: 0 });
      for (const id of note.kept ?? []) this.keeps[id] = new Spring(1, { d: 0.5, b: 0 });
      this.begin();
    }
    // her line, once it is known. What she asks stands when OpenUI has rendered it (settle)
    begin() { const n = this.note; if (n.loud?.length) this.line = createLine(n); this.rest.jump(this.owed()); this.fit(); }
    ask(p, home = false, grown = true) {
      const a = { id: p.id, piece: p, grow: new Spring(grown ? 1 : 0, { d: 0.42, b: 0 }), open: new Spring(0, { d: 0.42, b: 0 }), home: new Spring(home ? 1 : 0, { d: 0.5, b: 0 }), slot: new Spring(0, how({ d: 0.36, b: 0 })), sx: new Spring(0, how({ d: 0.4, b: 0 })), fall: new Spring(this.landed ? 1 : 0, how({ d: 0.46, b: 0 })), tuck: new Spring(0, how({ d: 0.42, b: 0 })), tucked: false, left: false, out: false, pose: { id: p.id } };
      this.asks.set(p.id, a); return a;
    }
    fit() { const n = this.note, s = safe(); this.lay = layout(size.w, size.h, { duration: n.duration ?? 20, measure: measure && ((p, w, wide) => measure(p, w, wide, n)), says: tall, word, wait: wait && ((p, Q, wide) => wait(p, Q, wide, n)), ...s, safeTop: (s.safeTop || 0) + pile() }); this.line?.resize(this.lay); if (this.landed) this.retuck(); if (this.ahead) this.aim(); for (const q of this.panels) this.equip(q); this.place(true); }
    // ---- what OpenUI renders for this note: piece id -> holder { var, value, sentence, set }
    get mounted() { return registry.get(this.note.id) ?? NONE; }
    shows(p) { return this.mounted.has(p.id); }
    // her pieces that count now, in her order: rendered by OpenUI, and not put back
    get live() { const n = this.note; return (n.pieces ?? []).filter((p) => this.shows(p) && !n.back.includes(p.id)); }
    owed() { return seconds(this.live, this.note.answers); }
    // how many of her questions are still open: the pieces that ask (a branch only while OpenUI renders it), not put back
    // and with no answer yet. A Keep and a laugh ask nothing; a question opened again to change it still has its answer.
    asking() { const n = this.note; return this.live.filter((p) => isAsk(p) && !isAnswered(p, n.answers)).length; }
    // the sentence standing for a piece: OpenUI's, worded by @Say and @Names from the answer in its state
    said(p) { const h = this.mounted.get(p.id); return h && isAsk(p) && isAnswered(p, this.note.answers) ? h.sentence : null; }
    get text() { return this.live.filter(isAsk).map((p) => this.said(p)).filter(Boolean).join("\n"); }
    // the answers are OpenUI's $variables: the engine only reads them
    mirror() { const out = {}; for (const h of this.mounted.values()) if (h.var && h.value != null) out[h.var] = h.value; this.note.answers = out; }
    // after OpenUI has rendered: once its state is in, and the engine has the pieces it renders, what stands is brought in line with it
    settle() {
      const n = this.note, m = this.mounted;
      for (const [id, h] of m) if ((h.var && h.value === undefined) || !n.pieces?.some((p) => p.id === id)) return; // not yet: its state, or this screen, is still on its way
      this.mirror(); if (!this.line || (!m.size && n.pieces?.length)) return;
      const first = !this.known; this.known = true; this.reconcile(null, null, first);
      if (first) { this.rest.jump(this.owed()); if (n.sentAt) this.sentText = this.text; if (this.waking) this.wake(this.waking); } else { this.recount(); this.offer(); }
      change();
    }
    get isNew() { return !this.started || (!this.landed && !this.note.holds && !this.note.sentAt && this.pull.x < 1); }
    // What its band on the shelf shows: a sealed slip (unheard) or her kept line. Held from the moment it leaves the shelf until
    // it is back, so the sheet opens out of what was there and folds into what will be (openNote, toShelf).
    get sealed() { return this.lies ?? this.isNew; }
    get panel() { const p = this.panels.at(-1); return p && !p.out ? p : null; }
    get phase() { const n = this.note; return !this.started ? "closed" : n.stage !== "ready" ? n.stage : !this.landed ? "playing" : n.sentAt && this.text === this.sentText ? "sent" : this.rest.to <= 0 ? "clear" : "pulled"; }
    ordered() { const rank = new Map((this.note.pieces ?? []).map((p, i) => [p.id, i])); return [...this.asks.values()].sort((a, b) => rank.get(a.id) - rank.get(b.id)); }
    // what still waits and is not the open piece, in her order: the queue above the bottom strip
    waiting(skip = null) { return this.ordered().filter((a) => !a.out && a.home.to !== 1 && a.id !== skip); }
    // What waits in the band. The reply above it is never covered: on a low window the last rows stay marks on the kept line,
    // where a touch, the arrows or Tab still open them.
    queued(skip = null) { return this.waiting(skip).filter((a) => !a.tucked); }
    // How many rows the band has room for under piece p (or with nothing open). Counted when a piece opens or the last one
    // shuts, never under a thumb.
    // `dry`: only how many, with nothing moved (aim).
    retuck(p = this.panel?.piece ?? null, dry = false) {
      const L = this.lay; if (!L) return 0; const R = (where() ?? {}).reply ?? null, Q = L.queue, list = this.waiting(p?.id), o = p && this.asks.get(p.id);
      const more = (n) => this.more(list.slice(0, n));
      const floor = Math.max(L.flap + 8, R ? R.bottom + R.edge : 0), top = (n) => (p ? L.openAt(n, p, more(n)).top : L.strip - 2 * Q.pad - n * Q.pitch - more(n)); // R.edge: how far the band's torn edge stands above its own line
      let n = list.length; while (n > 0 && top(n) < floor) n--; if (dry) return n;
      list.forEach((a, i) => { a.tucked = i >= n; a.tuck.go(a.tucked ? 1 : 0); }); if (o) { o.tucked = false; o.tuck.go(0); } return n;
    }
    // A row is a pitch tall, or as tall as her question needs where it takes more than a line (layout, queue.row).
    // `more`: how much taller than a pitch each those rows are, in all. `rowsTall`: the rows that wait in the band, in all.
    tallOf(a) { return this.lay.queue.row(a.piece).h; }
    more(list) { const Q = this.lay.queue; return list.reduce((t, a) => t + this.tallOf(a) - Q.pitch, 0); }
    rowsTall(skip = null) { return this.lay ? this.queued(skip).reduce((t, a) => t + this.tallOf(a), 0) : 0; }
    // Each waiting question has a row in the queue, counted up from the strip. The open one keeps the place just above them,
    // so nothing under it moves when it opens.
    place(jump = false) {
      if (!this.lay) return; const Q = this.lay.queue, open = this.panel && isAsk(this.panel.piece) ? this.panel.id : null, list = this.queued(open), n = list.length, set = (a, y) => (jump || a.slot.x === 0 ? a.slot.jump(y) : a.slot.go(y));
      let y = Q.bottom; for (let i = n - 1; i >= 0; i--) { const h = this.tallOf(list[i]); set(list[i], y - h / 2); y -= h; } const o = open && this.asks.get(open); if (o) set(o, y - Q.pitch / 2);
    }

    // ---- tap: the bubble opens, she speaks, her line pours
    // `shelved`: opened from its slip on the shelf. The sheet unfolds with her line on it; nothing pours.
    start(shelved = false) {
      const n = this.note; if (this.started) return; this.started = true; voice.use(n, this.url);
      // on a touch screen her voice starts from touchend, which every browser counts as the thumb's own (attach)
      if (touching) { pending = this; time.after(0.2, () => { if (pending === this) { pending = null; voice.unlock(); voice.play(0); } }); } else { voice.unlock(); voice.play(0); }
      if (shelved) { this.bub.jump(0); this.pouring = null; this.pour.jump(1); time.drop("light"); if (n.stage === "ready") this.light(reduced ? 0 : 0.36); } else { this.bub.go(0, how({ d: 0.5, b: 0 })); this.unfold(); }
      tell("open", { id: n.id }); change();
    }
    unfold() {
      const n = this.note, long = clamp(0.8 + (n.duration ?? 20) * 0.0068, 0.9, 2.4); time.drop("light");
      if (reduced) { this.pouring = null; this.pour.jump(1); if (n.stage === "ready") this.light(0); else this.drawn.jump(0); return; }
      this.pouring = { at: 0, long }; if (n.stage === "ready") this.light(long - 0.35); else this.drawn.jump(0);
    }
    light(after) {
      const brights = this.ordered().filter((a) => !a.piece.when); for (const a of brights) this.lights[a.id] ??= new Spring(0, how({ d: 0.4, b: 0 }));
      brights.forEach((a, i) => time.after(reduced ? 0 : after + i * 0.11, () => { this.lights[a.id].go(1); tell("lit", { id: a.id }); }, "light"));
      // A note that asked nothing has no loose end: there is nothing in it to pull out, so nothing is offered. Its laughs
      // turn to foil where they lie, one after another, as another note's questions light.
      if (this.note.holds) { this.note.pieces.filter((p) => p.type === "Gold").forEach((g, i) => time.after(reduced ? 0 : after + i * 0.11, () => this.foil(g.id), "light")); return; }
      const idle = () => !(reduced || this.pull.held || this.pull.x !== 0 || this.pull.how || cur !== this || view !== "note");
      // The loose end shows what it is for: it goes down a little and comes back, twice, and the sheet under her last row and
      // the number go with it.
      const sway = () => { if (!idle()) return; this.pull.how = new Nudge(0.085, 1.7); time.wake(); };
      // The loose end drops, and under its weight the sheet below her last row comes open (gap). It shows the way once; once
      // more if six seconds pass and nothing has touched it. Never a loop.
      time.after(reduced ? 0 : after + brights.length * 0.11 + 0.12, () => { if (reduced) { this.cord.jump(1); this.gap.jump(1); } else { this.cord.go(1); time.after(0.24, () => { this.gap.go(1); time.wake(); }, "light"); } time.after(1.2, sway, "light"); time.after(6.6, sway, "idle"); change(); }, "light");
    }

    // A reload lands where you were: heard, and pulled if it was, with nothing moving and no sound.
    wake(how) {
      const n = this.note; if (n.stage === "ready" && !this.known) { this.waking = how; return; } // OpenUI has not rendered it yet
      if (!this.line) return; // nothing of her line came: it stays a bubble that plays
      this.waking = null; this.started = true; this.bub.jump(0); this.pouring = null; this.pour.jump(1); if (n.stage !== "ready") return;
      for (const a of this.ordered()) (this.lights[a.id] ??= new Spring(1)).jump(1);
      if (n.holds) { for (const g of n.pieces.filter((p) => p.type === "Gold")) this.foil(g.id, false); return; }
      this.cord.jump(1); this.gap.jump(1);
      // a note with an answer on it was pulled, whatever was written down about where you were: a reply is never taken off its page
      if (how.landed || n.sentAt || n.kept.length || Object.values(n.answers ?? {}).some((v) => v != null)) { this.pull.x = 1; this.pull.how = null; this.landed = true; this.settled = true; for (const a of this.asks.values()) { a.fall.jump(1); a.left = true; } this.rest.jump(this.owed()); this.offer(); this.sendK.jump(this.sendK.to); this.retuck(null); }
      if (n.sentAt || how.foil) for (const g of n.pieces.filter((p) => p.type === "Gold")) this.foil(g.id, false); // her laughs, once they have turned
    }

    // ---- the pull: one value, whoever moves it
    get canPull() { return this.note.stage === "ready" && !this.note.holds && this.cord.to === 1; }
    // The tear as it is drawn. pull.x is what the hand has done, 0 to 1; the sheet starts from the gap that was there
    // before any hand.
    get T() { const g = GAP * clamp(this.gap.x); return this.landed ? 1 : g + (1 - g) * clamp(this.pull.x); }
    // how much the hanging sheet still gives where it is held: all of it at rest, none a third of the way down
    slack(T = this.T) { return this.landed ? 0 : clamp(this.gap.x) * (1 - smooth((T - GAP) / 0.3)); }
    // where the sheet is held: under the loose end. The opening beside it is her first question's (draw.js, peek)
    heldAt() { const L = this.lay; if (!this.line) return L.bead.x; if (this.heldIn !== L) { this.heldIn = L; const lo = L.wide ? L.m + 64 : L.m + L.bead.r + 8; this.heldX = clamp(this.line.endAt(GAP).x, lo, L.w - lo); } return this.heldX; }
    // The loose end hangs under what it holds, a little lower while the sheet gives there, and stays under the thumb all the
    // way down: only as it seats does it go to its own place.
    washer() { const L = this.lay, T = this.T; return { x: L.bead.x + (this.heldAt() - L.bead.x) * (1 - smooth((clamp(this.pull.x) - 0.82) / 0.18)), y: L.bead.y + T * L.bead.travel + 6 * this.slack(T) }; }
    // Once it has landed the pull is done: nothing pushes it back, so nothing takes the reply off the page.
    drive(to, quickly) {
      if (!this.canPull || this.landed) return; time.drop("light"); time.drop("idle"); for (const l of Object.values(this.lights)) l.go(1); if (!reduced) this.gap.go(1); else this.gap.jump(1);
      const p = this.pull; p.held = false; this.sway.go(0, SETTLE);
      p.how = reduced ? new Glide(p.x, to, 0, 0.15) : quickly ? new Run(p.x, to, p.v) : new Glide(p.x, to, p.v, Math.max(0.35, 0.9 * Math.abs(to - p.x))); time.wake();
    }
    foil(id, swell = true) { (this.gold[id] ??= new Spring(0, how({ d: 0.5, b: 0 }))).go(1); if (swell && !reduced) (this.glow[id] ??= new Spring(0, { d: 0.9, b: 0 })).jump(1).go(0, { d: 1.3, b: 0 }); time.wake(); }
    land() {
      this.landed = true; if (!reduced) this.ring = { a: 1, t: 0, hz: 9.5, fade: 0.2 }; voice.pause(); voice.pluck(heard(this.note.voice.mid), 0.6); voice.room(true); tell("land", { id: this.note.id }); tell("pluck", { force: 1, low: false });
      this.aim(); time.drop("flow"); time.after(reduced ? 0.3 : 0.6, () => { if (this.landed && !this.panel) this.next(null); }, "flow"); change(); // her first question opens as the rows come to rest
    }
    // What she will ask first, and where its band will begin (`ahead`): the sheet's edge comes down to there as the tear
    // lands and waits, so the question opens into a band that is already still and can be answered as soon as it is read.
    // Until it opens every waiting row stands in the band, where the number counts them: a row the band will have no room
    // for goes to its mark on the kept line only as the question opens (show).
    aim() { const p = this.coming(null); this.ahead = null; if (!p || !this.lay) return; const n = this.retuck(p, true); this.ahead = { id: p.id, top: this.lay.openAt(n, p, this.more(this.waiting(p.id).slice(0, n))).top }; }

    // ---- pieces
    order() { const n = this.note; return this.live.filter((p) => (isAsk(p) && !isAnswered(p, n.answers)) || (p.type === "Keep" && !n.kept.includes(p.id) && !this.offered.has(p.id))); }
    // the next thing she needs, on from the one just answered; a Keep is offered once, when you come to it
    coming(after) {
      const all = this.note.pieces, at = after ? all.findIndex((p) => p.id === after) : -1, wait = this.order(), on = (p) => all.indexOf(p) > at;
      // wait[0]: a Keep that was passed over is still said, and kept, before the reply stands
      return (after ? wait.find(on) ?? wait.find(isAsk) : wait.find(isAsk)) ?? wait[0] ?? null;
    }
    next(after) {
      const p = this.coming(after); if (p) this.show(p.id); else { this.shut(); this.settled = true; this.retuck(null); } change(); // settled: nothing more is coming, so the reply may stand at full size
    }
    show(id, ask = true) {
      const p = this.note.pieces.find((q) => q.id === id); if (!p || !this.landed || this.panel?.id === id) return; const first = this.ahead?.id === id; this.ahead = null; this.shut(); time.drop("flow"); this.settled = false; this.going = null;
      if (p.type === "Keep") this.offered.add(id); else { const a = this.asks.get(id); a.open.jump(a.home.x > 0.5 || a.tuck.x > 0.5 ? 1 : a.open.x); a.open.go(1); a.home.go(0); }
      this.retuck(p);
      // `at`: a piece takes no touch for its first half second, nor before she has begun to ask it (take). `first`: the one
      // the landing opened, into a band already standing: nothing was under the thumb before it, so it only waits for her.
      // `down`: when the band of colour came to rest around it. Her words land only then, clear of the torn edge, and she
      // asks a tenth of a second later (tick).
      const q = { id, piece: p, k: new Spring(0, how({ d: 0.36, b: 0 })), word: p.from - 1, last: limitOf(p)?.w.to ?? p.to, out: false, at: time.now, down: ask ? null : time.now - 1, ask, heard: !ask, touched: false, first }; q.k.go(1); this.equip(q); this.panels.push(q); this.place();
      if (!ask && p.type === "Keep") this.keepSoon(q, 1.2); // found open after a reload: she has said it already
      tell("show", { piece: p }); change();
    }
    hear(q) {
      const lim = limitOf(q.piece); q.word = q.piece.from - 1; q.heard = true; q.last = lim ? lim.w.to : q.piece.to;
      const end = () => {
        q.word = q.last; q.saying = null;
        // she has asked who: the strip's loose end shows what it is for, once, and once more if six seconds pass untouched
        if (q.piece.type === "Beads") for (const [s, g] of [[0.5, "flow"], [6.5, "idle"]]) time.after(s, () => { if (this.panel === q) { q.hand.hint(); time.wake(); } }, g);
        // A Keep is kept by itself: when she has said it, it goes down onto her line. Nothing has to be caught in time. A
        // thumb that has hold of it decides for itself: let go where it was it is kept, thrown it is not.
        if (q.piece.type === "Keep") this.keepSoon(q);
      };
      q.saying = voice.say(q.piece.clip, () => { q.word = q.piece.to; if (!lim) return end(); q.saying = voice.say(lim.w.clip, end); });
    }
    keepSoon(q, after = reduced ? 0.5 : 0.9) { const keep = () => { if (this.panel !== q) return; if (q.carry.held) return void time.after(0.2, keep, "flow"); this.keep(q.id); }; time.after(after, keep, "flow"); }
    equip(q) {
      const p = q.piece, n = this.note, L = this.lay, rows = this.queued(p.id), O = (q.open = L.openAt(rows.length, p, this.more(rows))), c = controls(p, O.control, L), done = p.var && isAnswered(p, n.answers) ? n.answers[p.var] : null;
      const onCommit = (v) => this.answer(p.id, v), onShow = (v) => { q.shows = v; tell("shows", { piece: p, value: v }); };
      q.controls = c;
      if (p.type === "Fork") q.hand = new Fork({ ...c, answer: done, onCommit, onShow });
      if (p.type === "Slide") q.hand = new Slide({ ...c, calm: reduced, piece: p, answer: done, onCommit, onShow, onTick: (i) => { voice.tick(i); tell("tick", { piece: p, stop: i }); }, onThud: (force, wall) => { voice.thud(force); tell("thud", { piece: p, force, wall }); if (wall?.clip && !q.warned) { q.warned = true; time.after(0.14, () => this.wall(q, wall), "flow"); } }, onWall: (w) => { voice.thud(0.25); this.wall(q, w); } });
      if (p.type === "Beads") q.hand = new Beads({ rect: c.rect, tag: c.tag, tw: c.tw, th: c.th, per: c.per, rise: c.rise, r: c.r, calm: reduced, names: p.names.map((x) => x.text), answer: done, onCommit, onShow: (names, all) => onShow(all ? names.join(",") : null), onTick: (i) => { voice.tick(i); tell("tick", { piece: p, stop: i }); } });
      // her words, or a Keep's slip: a tap says them again (or keeps it), a drag onto the kept line puts the piece back
      const keep = p.type === "Keep", drop = keep ? () => this.keep(p.id) : () => this.back(p.id), rect = keep ? c.rect : { x: O.words.x, y: O.words.y - 8, w: O.words.w, h: O.words.h + 16 };
      q.carry = new Carry({ rect, goal: L.kept.y, onTap: () => { q.touched = true; keep ? this.keep(p.id) : this.hear(q); }, onDrop: drop, onArm: (v) => { if (v) voice.tick(0); }, onAway: keep ? (d) => this.toss(q, d) : null });
      if (keep) q.hand = q.carry;
    }
    wall(q, w) { if (w.clip) { const i = w.n; q.wallSaid = i; voice.say(w.clip, () => { q.wallSaid = null; }); tell("wall", { piece: q.piece, wall: w }); } }
    shut() { for (const q of this.panels) if (!q.out) { q.out = true; q.k.go(0, how(LEAVE)); q.saying = null; const a = this.asks.get(q.id); if (a && !isAnswered(a.piece, this.note.answers)) a.open.go(0); else if (a) a.home.go(1); } voice.hush(); this.place(); }

    // ---- what you did with one
    recount(h) { this.rest.go(this.owed(), h); }
    // The answer goes into OpenUI's state. Its Renderer evaluates the program again before set() returns, so the sentence,
    // and any question the answer grows or takes away, are OpenUI's by the next line.
    answer(id, value) {
      const n = this.note, p = n.pieces.find((q) => q.id === id), h = this.mounted.get(id); if (!p || !h) return; const before = this.said(p);
      h.set(value); this.mirror(); voice.hush(); voice.done();
      const q = this.panel, a = this.asks.get(id); tell("answer", { id: n.id, piece: p, value, sentence: this.said(p), before, panel: q });
      a?.home.go(1); this.reconcile(q, value); this.recount(); this.shut(); time.drop("flow");
      // On a screen too low for the next question and the reply together, the sheet comes down first: the sentence lands on
      // the page and can be read, and only then does she ask the next (the page says where the reply ends: where().reply).
      const nx = this.coming(id), R = (where() ?? {}).reply ?? null, bare = !!(nx && R && this.lay.openAt(0, nx).top < R.bottom + R.edge - 10); // with every waiting row tucked away (retuck), there is still no room
      if (bare) { this.retuck(null); this.place(); tell("bare", { id: n.id }); }
      time.after(bare && !reduced ? 1.3 : 0.44, () => this.next(id), "flow"); this.offer(); change();
    }
    // What stands, brought in line with what OpenUI renders. A question it starts to render grows (a Fork's end grew it, and it
    // tears free under the half that was chosen); one it stops rendering goes. `quiet`: the first time, nothing moves.
    reconcile(q = null, value = null, quiet = false) {
      const n = this.note;
      for (const p of n.pieces ?? []) if (isAsk(p)) {
        const open = this.shows(p) && !n.back.includes(p.id), a = this.asks.get(p.id), done = isAnswered(p, n.answers);
        if (open && quiet && !a) { this.ask(p, done); continue; }
        if (open && (!a || a.out)) {
          const b = a ?? this.ask(p, true, false), e = q?.hand?.ends?.[value]; b.out = false; b.grow.go(1); b.fall.jump(1); this.lights[p.id] = new Spring(1);
          if (e) { b.slot.jump(e.y + e.h / 2); b.sx.jump(Math.max(0, e.x - this.lay.queue.x)); b.sx.go(0); }
          if (!done) time.after(0.12, () => b.home.go(0, { d: 0.62, b: 0 }), "grow"); tell("grow", { id: n.id, piece: p });
        }
        if (!open && a && !a.out) { a.out = true; a.home.go(1); a.grow.go(0); }
      }
    }
    keep(id) { const n = this.note; if (!n.kept.includes(id)) n.kept = [...n.kept, id]; voice.hush(); voice.done(); (this.keeps[id] ??= new Spring(0, how({ d: 0.5, b: 0 }))).go(1); tell("keep", { id, note: n.id, piece: n.pieces.find((p) => p.id === id) }); this.shut(); time.drop("flow"); time.after(0.4, () => this.next(id), "flow"); change(); }
    aside(id) { tell("aside", { id }); this.shut(); time.drop("flow"); time.after(0.3, () => this.next(id), "flow"); change(); }
    // a Keep thrown off the screen is not kept. Its stub still stands on her line, and a touch there has her say it again
    toss(q, d) { q.fling = { ...d, at: time.now }; voice.tick(0); this.aside(q.id); q.k.go(0, { d: 0.5, b: 0 }); }
    // A kept slip pulled off her line and let go: not kept any more. It leaves the way it was thrown.
    unkeep(id, fly = null) { const n = this.note; if (!n.kept.includes(id)) return; n.kept = n.kept.filter((x) => x !== id); this.offered.add(id); this.keeps[id]?.go(0, how({ d: 0.3, b: 0 })); this.gone = fly && !reduced ? { id, ...fly, t: 0 } : null; voice.tick(0); tell("unkeep", { id, note: n.id, piece: n.pieces.find((p) => p.id === id) }); change(); }
    // On a note that asked nothing there is no pull to come to it by: a Keep is kept as she finishes saying it.
    hearKeeps(was, now) { const n = this.note; for (const p of n.pieces ?? []) if (p.type === "Keep" && !n.kept.includes(p.id) && !this.offered.has(p.id) && was < p.voice[1] && now >= p.voice[1] && was > p.voice[0] - 1) { this.offered.add(p.id); n.kept = [...n.kept, p.id]; (this.keeps[p.id] ??= new Spring(0, how({ d: 0.5, b: 0 }))).go(1); voice.tick(0); tell("keep", { id: p.id, note: n.id, piece: p }); change(); } }
    // back onto her line: it stops asking, and the number counts one fewer
    // its answer is taken out of OpenUI's state too, so whatever it grew goes with it
    back(id) {
      const n = this.note, p = n.pieces.find((q) => q.id === id), a = this.asks.get(id), h = this.mounted.get(id); if (!p) return; n.back = [...n.back, id]; if (p.var && h && n.answers[p.var] != null) { h.set(null); this.mirror(); }
      voice.hush(); voice.tick(0); tell("back", { id: n.id, piece: p }); this.shut(); if (a) { a.out = true; a.home.go(1, { d: 0.36, b: 0 }); a.grow.go(0); } this.reconcile(); this.recount(); this.offer(); time.drop("flow"); time.after(0.42, () => this.next(id), "flow"); change();
    }
    unback() { const id = this.note.back.at(-1); if (!id) return; this.note.back = this.note.back.slice(0, -1); const p = this.note.pieces.find((q) => q.id === id); tell("unback", { id: this.note.id, piece: p }); if (isAsk(p) && this.shows(p)) { const a = this.asks.get(id) ?? this.ask(p, true, false); a.out = false; a.grow.go(1); a.fall.jump(1); a.home.go(0); this.lights[id] ??= new Spring(1); this.recount(); } this.show(id); change(); }
    // Send stands only when everything is answered and nothing is open: the last piece of the band, where the thumb has been
    // answering. `sendAt`: when it came, so it never takes a touch that was on its way to something else (take).
    offer() { if (this.sendHold) return; const ready = this.landed && this.settled && !this.panel && this.owed() <= 0 && !!this.text && this.text !== this.sentText; if (ready && !this.sendK.to) this.sendAt = time.now; this.sendK.go(ready ? 1 : 0); }
    // the reply is whole and has not gone yet: the band keeps Send's room (the drawing asks, so its edge moves once)
    get sending() { return this.after || !!this.sendK.to || (this.landed && this.owed() <= 0 && !!this.text && this.text !== this.sentText); }
    laugh(p, done) { if (!reduced) (this.glow[p.id] ??= new Spring(0, { d: 0.9, b: 0 })).jump(1).go(0, { d: 1.6, b: 0 }); voice.use(this.note, this.url); voice.say(p.clip, done); tell("laugh", { id: this.note.id, piece: p }); time.wake(); }

    // ---- every frame
    tick(dt) {
      let busy = false; const p = this.pull, L = this.lay, go = (s) => { busy = s.tick(dt) || busy; };
      if (this.pouring) { const q = this.pouring; q.at += dt; const u = clamp(q.at / q.long); this.pour.x = this.pour.to = 1 - Math.pow(1 - u, 1.7); this.pour.v = 0; if (u >= 1) this.pouring = null; busy = true; } else go(this.pour);
      // A note being read: the pen goes on drawing her line, quickly at first and never quite to its end, until the screen comes.
      if (this.reading && this.line) { const n = this.note, r = this.reading, far = (n.stage === "writing" ? 0.94 : 0.82) * n.duration; r.t += dt; r.x += (far - r.x) * (1 - Math.exp(-dt / clamp(2.5 + n.duration * 0.05, 3, 14))); if (r.x > this.drawn.x) this.drawn.jump(r.x); busy = true; }
      for (const s of [this.bub, this.cord, this.gap, this.park, this.sway, this.beadX, this.beadP, this.rest, this.sendK, this.sendC, this.drawn]) go(s);
      for (const s of [...Object.values(this.lights), ...Object.values(this.keeps), ...Object.values(this.glow), ...Object.values(this.gold)]) go(s);
      if (p.how && !p.held) { const more = p.how.tick(dt); p.x = p.how.x; p.v = p.how.v; busy = true; if (!more) { p.x = p.how.to; p.v = 0; p.how = null; } }
      if (p.held) busy = true;
      const T = this.T;
      if (!this.note.holds && this.started) {
        if (!this.landed && p.x >= 0.999) this.land();
        if (cur === this && !this.landed && voice.playing && !p.how?.shows) { voice.level(1 - smooth((p.x - 0.02) / 0.2)); if (p.x > 0.24) { voice.pause(); this.cut = true; } }
        if (cur === this && this.cut && p.x <= 0.02) { this.cut = false; if (!p.held || p.x <= 0) voice.play(voice.at); }
        // the pull is counted: a tick as the tear crosses each row of her line, a little higher every time
        if (cur === this && view === "note" && this.line && this.canPull) { const row = this.line.rowAt(T); if (this.rowWas != null && row !== this.rowWas && !this.landed && !p.how?.shows) voice.tick((L.page.rows - row) * 1.3); this.rowWas = row; }
      }
      if (this.ring) { this.ring.t += dt; if (this.ring.t > this.ring.fade * 5) this.ring = null; busy = true; }
      this.place(); const lip = L.lastY + (L.strip - L.lastY) * T;
      for (const a of [...this.asks.values()]) {
        // left behind by the tear, a stretch comes down to its row once the sheet under the page has cleared that row
        a.left = this.landed || !!this.line?.left(a.id, T); a.fall.go(this.landed || (a.left && (p.x > 0.78 || lip >= a.slot.to + this.tallOf(a) / 2 - 6)) ? 1 : 0);
        go(a.grow); go(a.open); go(a.home); go(a.slot); go(a.sx); go(a.fall); go(a.tuck); if (a.home.x >= 1 && a.home.to === 1) a.open.jump(0); if (a.out && a.grow.still && a.home.still) this.asks.delete(a.id);
      }
      for (const q of this.panels) {
        if (!q.out && q.down == null && time.now - q.at > 0.12 && still()) q.down = time.now; if (q.down == null && !q.out) busy = true;
        if (q.ask && !q.out && q.down != null && time.now - q.down >= 0.1) { q.ask = false; this.hear(q); }
      }
      for (const q of this.panels) { go(q.k); if (q.hand !== q.carry) busy = q.hand.tick(dt) || busy; busy = q.carry.tick(dt) || busy; if (q.saying) q.word = Math.min(q.last, Math.max(q.piece.from - 1, wordAt(this.note.words, voice.second))); }
      this.panels = this.panels.filter((q) => !(q.out && q.k.still));
      this.sendC.go(this.landed && this.settled && !this.panel && this.rest.to <= 0 && !!this.text ? 1 : 0); if (this.landed) this.offer();
      if (this.gone) { const g = this.gone; g.t += dt; g.x += g.vx * dt; g.y += g.vy * dt; busy = true; if (g.t > 0.6) this.gone = null; }
      // where she has got to: until the tear lands the number is what she has still to say (pose)
      if (cur === this && this.started && voice.note === this.note && !this.landed) this.at = voice.at;
      if (this.note.holds && cur === this && view === "note") { const s = voice.playing ? voice.second : null; if (s != null && this.heardAt != null && s > this.heardAt) this.hearKeeps(this.heardAt, s); this.heardAt = s; }
      return busy;
    }
    // The number. Until the tear lands it is a time: what she has left to say, counting down with her, and no pull moves
    // it. Landed, it is a count: how many of her questions are still open (asking), one fewer with each answer.
    clock() { return Math.max(0, (this.note.duration ?? 0) - (this.at ?? 0)); }
    // what line.frame() and the drawing read
    pose(fold, bandRect) {
      const L = this.lay, p = this.pull, r = this.ring, T = this.T, w = this.washer(), over = this.landed ? this.park.x : p.x > 1 ? rubber((p.x - 1) * L.bead.travel, 16) : p.x < 0 ? -rubber(-p.x * L.bead.travel, 22) : 0, rings = r ? r.a * Math.exp(-r.t / r.fade) * Math.sin(6.2832 * r.hz * r.t) : 0;
      const bead = { x: w.x + this.beadX.x + this.sway.x * 22 * (1 - clamp(p.x * 4)), y: w.y + over, press: clamp(this.beadP.x, 0, 1.1), r: L.bead.r };
      const asks = this.ordered().map((a) => { const o = a.pose; o.grow = clamp(a.grow.x); o.open = clamp(a.open.x); o.home = clamp(a.home.x); o.y = a.slot.x; o.x = a.sx.x; o.fall = clamp(a.fall.x); o.tuck = clamp(a.tuck.x); o.left = a.left; return o; });
      const Q = L.queue, queue = this.landed ? this.queued(this.panel?.id).map((a) => { const h = this.tallOf(a); return { id: a.id, x: Q.x, y: a.slot.x - h / 2, w: Q.w, h }; }) : [];
      const values = (m) => Object.fromEntries(Object.entries(m).map(([k, s]) => [k, clamp(s.x)]));
      const drawn = this.note.stage === "ready" ? this.note.duration : Math.max(this.drawn.x, cur === this ? voice.at : 0);
      return {
        t: T, raw: p.x, gap: GAP, dip: { x: this.heldAt(), k: this.slack(T) }, lane: this.landed || !this.canPull ? null : { x: this.heldAt(), k: 1 - smooth((p.x - 0.125) / 0.08) }, pour: clamp(this.pour.x), cord: this.cord.x, sway: this.sway.x, ring: rings, bead, asks, queue, keeps: values(this.keeps), lights: Object.fromEntries([...this.asks.keys()].map((id) => [id, this.lights[id] ? clamp(this.lights[id].x) : this.landed ? 1 : 0])), glow: values(this.glow), gold: values(this.gold), drawn, page: 1, fold: L.fold,
        bubble: clamp(this.bub.x), band: this.sealed ? 0 : fold, bandRect, after: this.after,
        seconds: this.clock(), count: this.landed ? this.asking() : null, send: { show: clamp(this.sendK.x), clear: clamp(this.sendC.x) }, gone: this.gone, lift: this.lift ?? null,
      };
    }
  }

  // ---------------------------------------------------------------- the shelf around them
  const fold = new Spring(0, { d: 0.52, b: 0 }); fold.rest = 0.0002; // it carries whole bands across the screen: at rest within a fifth of a px
  const blank = { x: 0, y: 0, w: 0, h: 0 }, nameP = new Press({ rect: blank, onTap: () => toShelf() }), sendP = new Press({ rect: blank, pad: 16, onTap: () => send() });
  const afterP = new Press({ rect: blank, pad: 1e4, onTap: () => cur?.fold?.() }), ghostP = new Press({ rect: blank, onTap: () => untoss() });
  // The others. While a sheet is open, the sheets of up to two other people show past its top edge, one behind another, each
  // far enough to carry its name: a touch on one goes to that person. pile(): how far they show; with nobody else here
  // there is no pile. behind(l): whose they are, the nearest first (it is drawn lowest).
  const behind = (l) => lives.filter((x) => x !== l).slice(0, 2), edge = () => (size.w >= 760 ? 28 : 22);
  const pile = () => Math.min(2, lives.length - 1) * edge(), above = () => (pile() > 0 ? (safe().safeTop || 0) + pile() : 0);
  // A touch on one of them: this sheet goes back among the others, as it does by its corner, and that one opens out of its band.
  let hop = null; const pileP = new Press({ rect: blank, onTap: () => { const id = pileP.id; voice.unlock(); toShelf(); hop = id; } });
  let view = "note", hold = null, tosses = new Map(), done = null, pick = -1, rowP = null, ghost = null; // ghost: a note just thrown. Its place stays open six seconds, and a tap there brings it back
  function sized() { shelf = shelfLayout(size.w, size.h, lives.length + (ghost ? 1 : 0), safe()); lives.forEach((l) => l.fit()); hold = new Hold({ rect: shelf.empty, onStart: listen, onStop: hush, onTap: choose }); tosses = new Map(); for (const l of lives) tosses.set(l, makeToss(l)); }
  const bandOf = (l) => { const i = lives.indexOf(l); return i < 0 ? null : shelf.bands[ghost && i >= ghost.i ? i + 1 : i]; };
  // any note can be thrown: an unheard one by its packet, any by its name. On the shelf a heard one leaves sideways
  const makeToss = (l) => { const field = view === "note" && l === cur, b = bandOf(l); return new Toss({ rect: field ? l.lay.bubble : l.sealed ? b.bubble : b, axis: field || l.sealed ? null : "x", calm: reduced, bounds: size, onTap: () => { if (view === "shelf") openNote(l.note.id); else l.start(); }, onGone: () => throwAway(l.note.id) }); };
  // Back among the others. A tear still open runs home first, as it does when the hand lets it go; then the sheet folds.
  // An unheard note folds back to its slip: its line stays whole, its cuts go dark, the loose end goes back up.
  function toShelf() {
    if (view === "shelf") return; const l = cur; time.drop("leave"); time.drop("idle"); if (active) pointer.cancel();
    if (l && !reduced && l.started && l.isNew && l.T > 0.004) {
      const p = l.pull, long = clamp(l.T * 0.5, 0.09, 0.26); p.held = false; p.how = new Glide(Math.max(0, p.x), 0, 0, long); l.gap.go(0, { d: long, b: 0 }); l.cut = false; voice.pause(); l.beadP.go(0); l.sway.go(0, SETTLE);
      time.after(long, () => { if (view !== "note" || cur !== l) return; p.how = null; p.x = p.v = 0; l.gap.jump(0); toShelf(); }, "leave"); change(); return;
    }
    if (l) for (const q of l.panels) if (q.piece.type === "Keep" && !q.out && !q.fling && q.heard) l.keep(q.id); // a Keep left standing is kept: nothing of hers is lost by going
    view = "shelf"; time.drop("flow"); voice.pause(); voice.hush(); voice.room(false); if (l) l.after = false;
    if (l && (fold.x < 0.02 || l.lies == null)) l.lies = l.isNew; // turned back part of the way out of the shelf, it goes back as it lay
    if (l && l.lies) { time.drop("light"); l.pouring = null; if (l.started) l.pour.go(1, { d: 0.25, b: 0 }); l.cord.go(0, LEAVE); for (const s of Object.values(l.lights)) s.go(0, how({ d: 0.3, b: 0 })); l.pull.how = null; l.pull.x = 0; }
    // An open piece stays as it stands: the strip covers it, and it is put down once it is out of sight. Only the mark of one
    // already answered goes back to its kept line now, where it will be seen.
    if (l && reduced) l.shut(); else if (l) { for (const q of l.panels) { const a = l.asks.get(q.id); if (a && isAnswered(a.piece, l.note.answers)) a.home.go(1); } time.after(0.3, () => { if (view === "shelf") l.shut(); }, "put"); }
    reduced ? fold.jump(1) : fold.go(1); if (l) tosses.set(l, makeToss(l)); tell("shelf"); change();
  }
  function openNote(id, start = true) {
    const l = lives.find((q) => q.note.id === id); if (!l) return; const shelved = fold.x > 0.01; time.drop("leave"); time.drop("put"); cur = l; view = "note"; const other = voice.note !== l.note; voice.use(l.note, l.url); if (other && l.started && !l.landed && l.at) voice.at = l.at; reduced ? fold.jump(0) : fold.go(0); tosses.set(l, makeToss(l)); // she goes on from where she was in this note
    // from the shelf an unheard note opens out of its slip: straight into the sheet when it is to be heard, into its packet when not
    l.lies = l.sealed;
    if (l.lies) { l.started = false; if (shelved) { l.pouring = null; l.pour.jump(start ? 1 : 0); l.bub.jump(start ? 0 : 1); } if (start) l.start(shelved); } else if (l.landed) { voice.unlock(); voice.room(true); time.drop("flow"); if (l.rest.to > 0) time.after(0.5, () => l.next(null), "flow"); else l.settled = true; l.offer(); } else if (start) { voice.unlock(); voice.play(voice.at); }
    tell("note", { id }); change();
  }
  // thrown: gone from the notebook only when its six seconds are up, or when another is thrown
  const bury = () => { if (!ghost) return; const g = ghost; ghost = null; time.drop("ghost"); tell("gone", { id: g.l.note.id }); };
  function throwAway(id) {
    const i = lives.findIndex((q) => q.note.id === id); if (i < 0) return; bury(); const [l] = lives.splice(i, 1); voice.pause(); voice.hush(); tosses.delete(l); tell("thrown", { id, note: l.note });
    ghost = { l, i }; time.after(6, () => { bury(); sized(); change(); }, "ghost");
    if (cur === l) { const was = view; cur = null; view = "shelf"; if (was === "note") { fold.jump(reduced ? 1 : 0); fold.go(1); } }
    sized(); change();
  }
  const untoss = () => { if (!ghost) return; time.drop("ghost"); const g = ghost; lives.splice(g.i, 0, g.l); ghost = null; sized(); tell("untoss", { id: g.l.note.id }); change(); };

  // ---- Send, inside the release of the thumb. Then her laugh: the note folds away when she has finished, or at the next touch
  async function send() {
    const l = cur, text = l?.text; if (!text || l.after || l.going || l.panel) return; let by = "copied"; const mine = (l.going = {}); change(); // going: Send stays inked from the thumb's release until it is known
    // A share sheet that never comes never answers either. Send goes back to paper after two seconds, or at the next touch
    // (pointer.down): a hand that reaches the page is not in a share sheet. If the answer does come later, it still counts.
    time.after(2, () => { if (l.going === mine) { l.going = null; change(); } }, "going");
    try { if (share) by = (await share(text)) ?? "shared"; else if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ text }); by = "shared"; } else await navigator.clipboard.writeText(text); } catch { if (l.going === mine) l.going = null; change(); return; } // the sheet was closed: nothing was sent
    if (l.going === mine) l.going = null; if (l.text !== text || l.after) { change(); return; } // changed since: that is another reply
    const golds = l.note.pieces.filter((p) => p.type === "Gold"), at = time.now; l.note.sentAt = new Date().toISOString(); l.sentText = text; l.sentHow = by; done = { how: by, at }; voice.done(); l.shut(); for (const g of golds) l.foil(g.id, false);
    l.after = true; l.sendHold = true; l.fold = () => { if (!l.after) return; l.after = false; time.drop("flow"); const put = () => { l.sendHold = false; l.offer(); }; if (view === "note" && cur === l && !reduced) { toShelf(); time.after(0.3, put, "put"); } else { put(); if (view === "note" && cur === l) toShelf(); } time.after(0.9, () => (done = null)); }; // Send stays as it stands until the strip has covered it
    tell("sent", { id: l.note.id, text, how: by }); time.drop("flow");
    // what Send became stands long enough to be read (2.4 s), and through her laugh; a touch folds it away sooner
    const rest = () => time.after(Math.max(0.4, 2.4 - (time.now - at)), l.fold, "flow");
    if (golds[0]) time.after(0.5, () => { if (l.after) l.laugh(golds[0], rest); }, "flow"); else rest();
    change();
  }

  // ---- a new note: held, picked or dropped
  let recorder = null, mic = null, micOff = 0, meter = null; // meter: how loud the held voice is now, so it is seen coming in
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
      try { const AC = window.AudioContext ?? window.webkitAudioContext, ctx = new AC(), an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(s).connect(an); meter = { ctx, an, buf: new Float32Array(512), at: 0, level: 0 }; hold.v.trace = [0, 0]; hold.v.time = 0; } catch { meter = null; }
    } catch { hold.refuse(); time.wake(); }
  }
  function hush(long) { if (meter) { meter.ctx.close().catch(() => {}); meter = null; hold.v.trace = null; } if (!recorder) return; recorder.keep = long > 0.6; recorder.long = long; recorder.stop(); recorder = null; }
  function choose() { const i = document.createElement("input"); i.type = "file"; i.accept = "audio/*,.opus,.m4a,.ogg"; i.onchange = () => i.files[0] && arrive(i.files[0], "file"); i.click(); }
  // The notebook takes the sound, keeps it and posts it; what comes back reaches feed() through sync(). Until then it is a
  // bubble that plays. A held one plays back on release.
  async function arrive(blob, source = "file", duration = null) {
    if (!bring) return null; const id = await bring(blob, source), l = lives.find((q) => q.note.id === id); if (!l) return null;
    if (duration && !l.note.duration) { l.note.duration = duration; l.fit(); }
    openNote(id, source === "hold"); tell("arrive", { id }); return id;
  }
  function add(note) { const l = new Life(note, location.href); lives.push(l); sized(); return l; }
  // The first machine: one JSON object per line of POST /api/note
  function feed(id, e) {
    const l = lives.find((q) => q.note.id === id), n = l?.note; if (!n) return;
    if (e.e === "sound") { n.audio = typeof e.audio === "object" ? e.audio : n.audio; n.duration = e.duration; n.stage = "sounding"; }
    if (e.e === "line") { Object.assign(n, { fps: e.fps, loud: e.loud, pitch: e.pitch, voice: e.voice, tone: e.tone, pieces: n.pieces ?? [] }); n.stage = "hearing"; l.begin(); l.reading = { t: 0, x: l.drawn.x }; }
    if (e.e === "heard") { n.words = e.words; n.stage = "writing"; }
    if (e.e === "screen") { l.reading = null; const from = Math.max(l.drawn.x, voice.at); Object.assign(n, { program: e.program, pieces: e.pieces, holds: e.holds, seconds: e.seconds }); l.begin(); l.drawn.jump(from); n.stage = "writing"; l.drawn.go(n.duration, { d: 1, b: 0 }); later(id); time.after(0.9, () => { n.stage = "ready"; if (l.started) l.light(0); tell("stage", { id, stage: n.stage }); change(); }, "stage"); }
    if (e.e === "plain") { n.stage = "plain"; l.reading = null; if (n.duration) l.drawn.go(n.duration, { d: 0.6, b: 0 }); }
    if (e.e === "hours" && e.hours) {
      n.hours = e.hours; n.pieces = n.pieces.map((p) => (p.id === e.hours.piece ? addHours(p, e.hours) : p)); const p = n.pieces.find((q) => q.id === e.hours.piece), a = l.asks.get(p.id);
      if (a) { a.piece = p; const owes = !isAnswered(p, n.answers); if (owes && a.home.to === 1) a.home.go(0); } for (const q of l.panels) if (q.id === p.id && !q.out) { q.piece = p; l.retuck(p); l.equip(q); l.place(); if (!reduced) { q.k.jump(0.4).go(1); q.down = null; q.at = time.now; } } l.recount(); l.offer(); // the strip is torn again, to stop where the place shuts
    }
    tell("stage", { id, stage: n.stage }); change();
  }

  // ---------------------------------------------------------------- one finger at a time, sent to whatever is under it
  const here = () => (time.frozen ? time.now : performance.now() / 1000);
  // The bead. A drag may start anywhere in the thumb's half and moves it by what the thumb moves; a tap counts only on the washer.
  function beadHand(l) {
    const p = l.pull, L = l.lay, H = new Hand(), run = L.bead.travel * (1 - GAP * clamp(l.gap.x)); let x0, gain = 1, near = true; // run: px of thumb from rest to the strip
    return {
      held: false, cursor: "grab",
      down(q) {
        const w = l.washer(); H.begin(q); this.held = p.held = true; this.was = p.how?.to; near = Math.hypot(q.x - w.x - l.beadX.x, q.y - w.y) < L.bead.r + 27;
        p.how = null; p.v = 0; x0 = p.x; if (near) l.beadP.go(1, PRESS); l.sway.go(0, SETTLE);
        // a thumb that starts low on the screen still has the whole pull in reach
        const room = size.h - (safe().safeBottom || 0) - 8 - q.y, need = (1 - clamp(p.x)) * run; gain = clamp(need / Math.max(48, room), 1, 2.4);
      },
      move(q) {
        H.go(q); if (!H.moved || l.landed) return; const d = H.lead(q); l.beadP.go(1, PRESS); l.beadX.x = l.beadX.to = rubber(d.x, 46, 0.35); l.beadX.v = 0;
        p.x = x0 + (d.y * (d.y > 0 ? gain : 1)) / run;
      },
      up(q) {
        if (!this.held) return; this.held = p.held = false; l.beadP.go(0, PRESS); l.beadX.go(0, { d: 0.45, b: 0.25 }); if (l.landed) return; // it seated under the thumb: the pull is done
        if (H.tapped(q)) {
          p.x = x0;
          if (near) return l.drive(this.was != null ? 1 - Math.round(this.was) : p.x > 0.5 ? 0 : 1);
          // a thumb that only landed somewhere below spends nothing: the washer sways once, and a pull under way goes on
          if (this.was != null) return l.drive(this.was); if (!reduced && p.x <= 0) { l.sway.x = l.sway.x || 1e-3; l.sway.v = 4.4; l.sway.to = 0; } return;
        }
        const v = (H.speed.read(q.t).y * gain) / run; p.v = clamp(v, -7, 7); p.x = clamp(p.x, -0.1, 1.1);
        l.drive(v > 1.5 ? 1 : v < -1.5 ? 0 : p.x + v * 0.16 > 0.5 ? 1 : 0, true);
      },
      cancel() { this.held = p.held = false; l.beadP.go(0); l.beadX.go(0); l.drive(p.x > 0.5 ? 1 : 0, true); },
    };
  }
  // Seated under the kept line, the loose end gives a little under a thumb and stops dead. Pushing it never brings her line
  // back over the reply.
  function seatHand(l) {
    const H = new Hand();
    return { cursor: "default", down(q) { H.begin(q); l.beadP.go(1, PRESS); }, move(q) { H.go(q); if (!H.moved) return; const d = H.lead(q).y; l.park.x = l.park.to = d > 0 ? rubber(d, 12) : -rubber(-d, 18); l.park.v = 0; }, up() { l.beadP.go(0, PRESS); l.park.go(0); }, cancel() { l.beadP.go(0); l.park.go(0); } };
  }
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
  // the page: touch her line and she goes on from there; touch a laugh and she laughs; touch nothing, or the dot that rides
  // her line, and she waits (and goes on again)
  const pageHand = (l) => ({ down(q) { this.p = q; }, move(q) { if (this.p && Math.hypot(q.x - this.p.x, q.y - this.p.y) > 14) this.p = null; }, up() { if (!this.p) return; const h = l.line?.hit(this.p.x, this.p.y, 24), dot = l.line?.where(voice.at), onDot = dot && voice.note === l.note && Math.hypot(this.p.x - dot.x, this.p.y - dot.y) < 24; voice.unlock(); if (onDot) voice.playing ? voice.pause() : voice.play(voice.at); else if (h) { const g = h.kind === 2 && l.note.pieces.find((p) => p.id === h.piece); voice.play(g ? g.clip.a : h.second); if (g && !reduced) (l.glow[g.id] ??= new Spring(0, { d: 1.2, b: 0 })).jump(1).go(0); } else voice.playing ? voice.pause() : voice.play(voice.at); change(); }, cancel() {} });
  // a band on the shelf: tap opens it, a thumb along it plays only the laughs
  function bandHand(l) {
    const b = bandOf(l), K = b.line, H = new Hand(); let at = null;
    const run = (q) => { const s = l.line.secondAt(q.x, K), near = (12 / K.w) * l.note.duration, g = l.note.pieces.find((p) => p.type === "Gold" && s > p.voice[0] - near && s < p.voice[1] + near) ?? null; if (g !== at) { at = g; if (g) l.laugh(g); } };
    return { cursor: "pointer", down(q) { H.begin(q); voice.unlock(); }, move(q) { H.go(q); if (H.moved && !l.sealed) run(q); }, up(q) { if (H.tapped(q) && inside(q, b)) openNote(l.note.id); }, cancel() {} };
  }
  const rowHand = (l, row) => (rowP = Object.assign(new Press({ rect: { ...row }, onTap: () => { l.show(row.id); } }), { id: row.id }));

  // What a touch at q would take hold of. `peek` only asks, for the cursor; nothing is made or changed.
  function take(q, peek = false) {
    const say = (c, h) => { cursor = c; return h; }; cursor = "default";
    if (view === "shelf") {
      if (ghost && inside(q, shelf.bands[ghost.i])) { ghostP.rect = shelf.bands[ghost.i]; return say("pointer", ghostP); }
      if (inside(q, shelf.empty, 10)) return say("pointer", hold);
      const l = lives.find((x) => inside(q, bandOf(x))); if (!l) return null; const b = bandOf(l);
      if (l.sealed && inside(q, b.bubble, 10)) return say("pointer", tosses.get(l)); if (q.x < b.line.x - 8) return say("grab", tosses.get(l));
      return say("pointer", peek ? true : bandHand(l));
    }
    const l = cur; if (!l) return null; const L = l.lay;
    if (!l.started) return inside(q, L.bubble, 8) ? say("pointer", tosses.get(l)) : q.y < L.top.y + L.top.h && q.x < size.w / 2 ? say("default", nameHand(L)) : null;
    // her name, the turned corner of the sheet above it, and the others' sheets showing past its top edge lead back to them
    const N = (where() ?? {}).name, top = above(), corner = { x: 0, y: top, w: 52, h: 48 };
    if (!l.after && top && q.y < top) { const list = behind(l), h = edge(), j = clamp(Math.floor((q.y - (top - list.length * h)) / h), 0, list.length - 1), to = list[list.length - 1 - j]; pileP.rect = { x: 0, y: top - (list.length - j) * h, w: size.w, h }; pileP.id = to.note.id; return say("pointer", pileP); }
    if (!l.after) for (const r of [N, corner]) if (r && inside(q, r)) { nameP.rect = r; return say("pointer", nameP); }
    if (l.after) return say("default", afterP);
    if (l.landed) {
      if (Math.hypot(q.x - L.bead.x - l.beadX.x, q.y - L.bead.park) < L.bead.r + 10) return say("default", peek ? true : seatHand(l));
      const W = where() ?? {}; if (l.sendK.to && W.send && inside(q, W.send, 4)) { if (time.now - (l.sendAt ?? -9) < 0.5) return null; sendP.rect = W.send; return say("pointer", sendP); }
      const slip = (W.kept ?? []).find((r) => inside(q, r, 4)); if (slip) return say("grab", peek ? true : slipHand(l, slip));
      if (Math.abs(q.y - L.kept.y) < 22) return say("pointer", peek ? true : keptHand(l));
      const p = l.panel;
      if (p) {
        const fresh = (!p.first && time.now - p.at < 0.5) || !p.heard; // an answer is never taken for a question not yet heard
        if (p.hand !== p.carry && inside(q, p.controls.hit ?? p.controls.rect, 8)) return fresh ? null : say(p.hand.cursorAt?.(q) ?? "pointer", p.hand);
        if (inside(q, p.carry.rect, 4)) return fresh && p.piece.type === "Keep" ? null : say("pointer", p.carry);
      }
      const row = [...(W.rows ?? []), ...l.pose(0, null).queue].find((r) => inside(q, r) && r.id !== p?.id); return row ? say("pointer", peek ? true : rowHand(l, row)) : null;
    }
    if (l.canPull) { const w = l.washer(), d = Math.hypot(q.x - w.x, q.y - w.y), near = L.bead.r + 27; if (d < near || q.y > w.y + near - 10) return say(d < near ? "grab" : "default", peek ? true : beadHand(l)); }
    const slip = ((where() ?? {}).kept ?? []).find((r) => inside(q, r, 4)); if (slip) return say("grab", peek ? true : slipHand(l, slip));
    return say(l.line?.hit(q.x, q.y, 16) ? "pointer" : "default", peek ? true : pageHand(l));
  }
  // A kept slip, lying on her line: a tap and she says it; pulled away and let go (56 px, or a flick), it is not kept any more.
  function slipHand(l, k) {
    const H = new Hand(), p = l.note.pieces.find((x) => x.id === k.id);
    return {
      cursor: "grab",
      down(q) { H.begin(q); l.lift = { id: k.id, dx: 0, dy: 0, press: 1 }; },
      move(q) { H.go(q); if (!H.moved) return; const d = H.lead(q); l.lift = { id: k.id, dx: d.x, dy: d.y, press: 1 }; },
      up(q) {
        const g = l.lift; l.lift = null; if (!g) return; if (H.tapped(q)) { voice.unlock(); if (p) l.laugh(p); return; }
        const v = H.speed.read(q.t), s = Math.hypot(v.x, v.y), d = Math.hypot(g.dx, g.dy);
        if (d > 56 || (d > 16 && s > 700)) { const k2 = Math.max(s, 1300), ux = s > 300 ? v.x / s : g.dx / (d || 1), uy = s > 300 ? v.y / s : g.dy / (d || 1); l.unkeep(k.id, { x: g.dx, y: g.dy, vx: ux * k2, vy: uy * k2, rect: k }); }
      },
      cancel() { l.lift = null; },
    };
  }
  const nameHand = (L) => { nameP.rect = { x: L.top.x, y: L.top.y, w: L.top.w * 0.5, h: L.top.h }; return nameP; };
  const pointer = {
    // a touch that starts in the outer 24 px belongs to the browser's back swipe: it is read as starting just inside
    down(x, y, t = here()) { if (active) return false; time.drop("idle"); hop = null; if (cur?.going) cur.going = null; const q = { x: size.w < 760 ? clamp(x, 24, size.w - 24) : x, y, t }, h = take(q); if (!h) return false; time.drop("leave"); active = h; if (h === hold && touching && navigator.mediaDevices) stream().catch(() => {}); h.down(q); change(); return true; },
    move(x, y, t = here()) { if (active) { active.move({ x, y, t }); time.wake(); } },
    up(x, y, t = here()) { if (!active) return; const h = active; active = null; h.up({ x, y, t }); change(); },
    cancel() { if (!active) return; const h = active; active = null; h.cancel(); change(); },
    get held() { return !!active; },
  };
  function attach(el) {
    // A phone turned on its side: the sheet does not reflow. It is laid out upright, as it lay in the hand, and turned with
    // the phone, so it reads again the moment the phone is held up. turn: -1 its top at the screen's left edge, 1 at the right.
    const coarse = matchMedia("(pointer: coarse)"); let turn = 0, id = null;
    const turned = () => { const o = screen.orientation?.type ?? ""; return coarse.matches && o.startsWith("landscape") && innerWidth > innerHeight && innerHeight < 520 ? (o === "landscape-secondary" ? 1 : -1) : 0; };
    const lay = () => {
      const t = turned(); if (t === turn && !t) return; turn = t; el.dataset.turn = t; const s = el.style, W = innerWidth, H = innerHeight;
      if (!t) { s.inset = s.width = s.height = s.transform = s.transformOrigin = ""; return; }
      s.inset = "0 auto auto 0"; s.width = H + "px"; s.height = W + "px"; s.transformOrigin = "0 0"; s.transform = t < 0 ? `translateY(${H}px) rotate(-90deg)` : `translateX(${W}px) rotate(90deg)`;
    };
    const spot = (e) => { const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, t = e.timeStamp / 1000; return !turn ? [x, y, t] : turn < 0 ? [r.height - y, x, t] : [y, r.width - x, t]; };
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
    const fit = () => { lay(); const r = el.getBoundingClientRect(), w = turn ? r.height : r.width, h = turn ? r.width : r.height; if (w && (w !== size.w || h !== size.h)) { size = { w, h }; sized(); change(); } };
    new ResizeObserver(fit).observe(el); addEventListener("resize", fit); screen.orientation?.addEventListener?.("change", fit); fit();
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
    // Space pulls, and pushes back a pull still under way. Where there is nothing to pull she talks or stops.
    if (k === " ") { if (!e.repeat && !l.landed) { if (l.canPull) l.drive(l.pull.how ? 1 - l.pull.how.to : l.pull.x > 0.5 ? 0 : 1); else { voice.unlock(); voice.playing ? voice.pause() : voice.play(voice.at); } } return true; }
    if (!l.landed) return false; const q = l.panel;
    if (k === "Enter" && (e.metaKey || e.ctrlKey || !q)) { if (l.sendK.to) { sendP.p.jump(1).go(0); send(); return true; } return false; }
    if (q && k === "Backspace") { q.piece.type === "Keep" ? l.toss(q, { x: 1500, y: -260 }) : l.back(q.id); return true; } // a Keep is thrown: not kept
    if (q && k === "r") { l.hear(q); return true; }
    if (q && q.hand.key(k)) { q.touched = true; change(); return true; }
    if (k === "ArrowDown" || k === "ArrowUp" || k === "Tab") { const a = l.ordered().filter((x) => !x.out), i = a.findIndex((x) => x.id === q?.id), n = a[clamp(i + (k === "ArrowUp" || e.shiftKey ? -1 : 1), 0, a.length - 1)]; if (n) l.show(n.id); return true; }
    return false;
  }

  // ---------------------------------------------------------------- time
  time.run((dt) => {
    let busy = voice.tickOver(); for (const l of lives) busy = l.tick(dt) || busy; busy = fold.tick(dt) || busy;
    if (meter && recorder) { const m = meter, v = hold.v; m.an.getFloatTimeDomainData(m.buf); let e = 0; for (const x of m.buf) e += x * x; m.at += dt; m.level += (clamp(Math.sqrt(e / m.buf.length) * 5) - m.level) * 0.5; v.level = m.level; v.time = m.at; v.trace.push(m.at, m.level); busy = true; }
    // on the way to another person: once this sheet is back in its band, theirs opens
    if (hop && view === "shelf" && fold.x > 0.985) { const id = hop; hop = null; openNote(id); busy = true; } else if (hop) busy = true;
    for (const h of [nameP, pileP, sendP, afterP, ghostP, rowP, hold, ...tosses.values()]) if (h) busy = h.tick(dt) || busy; return busy;
  });
  const engine = {
    time, voice, on, attach, pointer, press, feed, arrive, openNote, toShelf, send, throwAway, untoss, reduced,
    name(id, text) { const l = lives.find((q) => q.note.id === id), t = text.trim().slice(0, 40); if (l && t) { l.note.person.name = t; tell("named", { id, name: t }); change(); } },
    get notes() { return lives; }, get life() { return cur; }, get note() { return cur?.note ?? null; }, get line() { return cur?.line ?? null; }, get layout() { return cur?.lay ?? null; }, get shelf() { return shelf; }, get view() { return view; }, get phase() { return cur?.phase ?? null; }, get size() { return size; }, get picked() { return view === "shelf" ? pick : -1; },
    get panels() { return cur?.panels ?? []; }, get text() { return cur?.text ?? ""; }, get open() { return cur?.panel?.piece ?? null; }, get sentAs() { return done?.how ?? null; }, get thrown() { return ghost; },
    // the sentence standing in a question's row, if it has one
    sentence: (id, l = cur) => { const p = l?.live.find((q) => q.id === id); return p ? l.said(p) : null; },
    // everything that moves, as numbers, for this frame
    get pose() {
      const f = clamp(fold.x), l = cur, top = l?.started ? above() : 0, full = { x: 0, y: top, w: size.w, h: size.h - top }, p = l ? l.pose(f, bandOf(l)?.line) : {}; p.fold01 = f; p.pile = top;
      p.sendAt = sendP.from ?? null; p.others = l ? behind(l).map((x) => ({ id: x.note.id, name: x.note.person.name, press: pileP.id === x.note.id ? pileP.v.press : 0 })) : [];
      // the number as it reads: a time, or a count once the tear has landed. A note found after a reload says nothing until it is known whether it was pulled
      p.time = l && l.note.duration != null && !(l.waking && !l.started) ? digits(p.seconds) : ""; p.clock = p.count != null ? String(p.count) : p.time; p.name = nameP.v; p.sendPress = sendP.v.press; p.row = rowP ? { id: rowP.id, press: rowP.v.press } : null; p.empty = hold?.v;
      p.ghost = ghost ? { i: ghost.i, id: ghost.l.note.id, press: ghostP.v.press, band: shelf.bands[ghost.i] } : null;
      if (l) { const b = bandOf(l), T = tosses.get(l).v; p.toss = T; p.kind = l.sealed ? "slip" : "line"; p.slot = b; p.field = b ? mixRect(full, b, f) : full; p.second = voice.talking ? voice.second : l.started && !l.landed ? voice.at : null; p.talking = voice.talking; p.fromKept = l.landed && voice.playing; }
      else p.field = ghost ? mixRect(full, shelf.bands[ghost.i], f) : full;
      return p;
    },
    // a person's line lying on its band: hand it to l.line.frame()
    shelfPose: (l) => ({ ...l.pose(1, bandOf(l).line), band: 1, bandRect: bandOf(l).line, page: 0, cord: 0, strands: false, t: 1 }),
    // an unheard note's line as its slip holds it: whole, on the page, nothing lit or loose
    slipPose: (l) => ({ ...l.pose(0, null), t: 0, raw: 0, pour: 1, cord: 0, hold: 0, wave: null, ring: 0, band: 0, page: 1 }),
    tossOf: (l) => tosses.get(l)?.v, bandOf, say, clock: digits,
    // what a person's band on the shelf says of the reply: "sent" (and how), "send" when it is whole and has not gone, or nothing
    replyOf: (l) => (!l.landed || !l.known || !l.text ? null : l.note.sentAt && l.text === l.sentText ? { state: "sent", how: l.sentHow ?? (typeof navigator !== "undefined" && navigator.share && matchMedia("(pointer: coarse)").matches ? "shared" : "copied") } : l.owed() <= 0 ? { state: "send" } : null),
  };

  // ---------------------------------------------------------------- the notebook's side
  // sync(notes): the notebook's notes, as they are now. A new one is added; one the stream has moved on is fed what came;
  // one the notebook no longer has goes. A note thrown and not yet gone stays thrown.
  const seen = new Map(); // note id -> what of the notebook's note was last given to the engine
  function sync(list) {
    const ids = new Set(list.map((n) => n.id));
    for (const l of [...lives]) if (!ids.has(l.note.id)) { lives.splice(lives.indexOf(l), 1); tosses.delete(l); seen.delete(l.note.id); if (cur === l) { cur = null; view = "shelf"; fold.jump(1); } }
    if (ghost && !ids.has(ghost.l.note.id)) ghost = null;
    for (const n of list) {
      if (ghost?.l.note.id === n.id) continue;
      const l = lives.find((q) => q.note.id === n.id), was = seen.get(n.id); seen.set(n.id, n);
      if (!l) { const c = copy(n); if (c.stage === "arriving" || !c.duration) c.duration = null; add(c); continue; }
      if (was === n) continue;
      const e = l.note, ready = e.stage === "ready" || l.screened;
      if (n.duration && e.duration !== n.duration && n.stage !== "arriving") feed(n.id, { e: "sound", audio: n.audio, duration: n.duration });
      if (n.loud?.length && !e.loud?.length) feed(n.id, { e: "line", fps: n.fps, loud: n.loud, pitch: n.pitch, voice: n.voice, tone: n.tone });
      if (n.words?.length && !e.words?.length) feed(n.id, { e: "heard", words: n.words });
      if (n.stage === "ready" && !ready) { l.screened = true; feed(n.id, { e: "screen", program: n.program, pieces: copy(n.pieces), holds: n.holds, seconds: n.seconds }); }
      if (n.hours && !e.hours) feed(n.id, { e: "hours", hours: n.hours });
      if (n.stage === "plain" && e.stage !== "plain") feed(n.id, { e: "plain", why: n.why });
    }
    synced = true; change();
  }
  // Where you were, as the page wrote it down: { view, id, open, second, started: [ids], landed: [ids], foil: [ids] }
  function restore(w = {}) {
    for (const l of lives) if (w.started?.includes(l.note.id)) l.wake({ landed: !!w.landed?.includes(l.note.id), foil: !!w.foil?.includes(l.note.id) });
    const l = lives.find((q) => q.note.id === w.id) ?? lives[0];
    if (!l || w.view === "shelf") { cur = l ?? null; view = "shelf"; fold.jump(1); if (cur) tosses.set(cur, makeToss(cur)); change(); return; }
    const heard = !!w.started?.includes(l.note.id); cur = l; view = "note"; fold.jump(0); voice.use(l.note, l.url); tosses.set(l, makeToss(l)); if (w.second && heard) voice.at = w.second;
    // pulled: the piece that was open opens again, already asked, her words standing lit. Once OpenUI has rendered the note.
    const go = () => {
      if (cur !== l || view !== "note" || l.panel) return; if (!l.known && l.note.stage === "ready") return void time.after(0.05, go, "flow"); if (!l.landed) return;
      const p = l.note.pieces.find((q) => q.id === w.open), ask = p && l.order().includes(p);
      if (ask) { l.show(p.id, false); if (l.panel) l.panel.word = l.panel.last; } else if (l.rest.to > 0) l.next(null); else l.settled = true;
    };
    if (heard) time.after(0.2, go, "flow");
    change();
  }
  // The bridge to OpenUI: what its Renderer renders for each note, as holders { var, value, sentence, set }. Every change
  // is looked at once, after React has finished, in a microtask.
  const registry = new Map(), due = new Set();
  const later = (id) => { if (due.has(id)) return; due.add(id); queueMicrotask(() => { due.delete(id); (lives.find((l) => l.note.id === id) ?? (ghost?.l.note.id === id ? ghost.l : null))?.settle(); }); };
  const bridge = {
    put(note, id, h) { let m = registry.get(note); if (!m) registry.set(note, (m = new Map())); m.set(id, h); later(note); },
    drop(note, id, h) { const m = registry.get(note); if (m?.get(id) === h) { m.delete(id); if (!m.size) registry.delete(note); } later(note); },
    touch(note) { later(note); },
  };
  let synced = false;
  Object.assign(engine, { sync, restore, bridge }); Object.defineProperty(engine, "synced", { get: () => synced });
  return engine;
}

