// Everything the model may not be trusted with. Pure functions: no network, no files, no clock. Safe in the browser.
// words: [{ t: "bring", a: 34.14, b: 34.28, kind: "word" | "sound" }] and the id of a word is its index.
// Ported from design/contract/check.mjs. Changes, each marked "fix:" below:
//   a full stop now ends a sentence for "take it back" ("No, don't. Forget that."),
//   an unknown name opening a sentence before a verb is refused ("Nadia will bring it."),
//   a Slide whose words run on into her limit stops before it (the limit is its own wall),
//   Beads with some names pushed away say so ("Sam's coming. Not Nell."),
//   the parsed program is not returned (it holds functions and is not needed outside).
import { createStore, evaluateRoot, isReactiveAssign, type ElementNode } from "@openuidev/lang-core";
import { library, parser, BLANK } from "./library.ts";
import type { Answers, Ask, BeadsPiece, Branch, Hours, Piece, SlidePiece, Wall, Word } from "./types.ts";

export const ASKS = ["Fork", "Slide", "Beads"];
export const isAsk = (p: Piece): p is Ask => ASKS.includes(p.type);
const FPS = 50; // frames per second of the loudness and pitch envelopes
const bare = (t: string) => t.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9':£$]/g, "").replace(/^'+|'+$/g, "");
const isEnd = (t: string) => /[.?!]["”']?$/.test(t);
export const textOf = (words: Word[], [from, to]: number[]) => words.slice(from, to + 1).filter((w) => w.kind !== "sound").map((w) => w.t).join(" ").replace(/\s+([,.;:!?])/g, "$1").trim().replace(/[,.;:]+$/, "");

type Parsed = ReturnType<typeof parser.parse>;
type Props = Record<string, any>; // what the evaluator hands back for one component

// ---- evaluate a program for a set of answers, exactly as the Renderer does ----
const fns = Object.fromEntries(Object.entries(library.toJSONSchema().functions ?? {}).map(([n, f]) => [n, { ...(f as object), fn: library.functions[n].fn }]));
export function evaluateWith(parsed: Parsed, answers: Answers = {}) {
  const store = createStore(), errors: unknown[] = [];
  store.initialize(parsed.stateDeclarations ?? {}, answers);
  const ctx = { getState: (n: string) => store.get(n), resolveRef: () => null, functions: fns, reportError: (m: unknown) => errors.push(m) };
  const root = evaluateRoot(parsed, { ctx, library, store, errors } as unknown as Parameters<typeof evaluateRoot>[1]);
  const list = ((root?.props?.pieces as unknown[]) ?? []).filter((p): p is ElementNode => (p as ElementNode)?.type === "element");
  return { pieces: list, errors };
}

// ---- 1. a question she answers herself, or takes back ----
const YES = new Set("yes yeah yep yup no nope nah obviously clearly definitely course".split(" "));
const FILLER = new Set("um uh er erm oh well ah hmm anyway and".split(" "));
const AUX = new Set("am is are was were do does did have has had can could will would shall should must might".split(" "));
const ASKING = new Set("what who when where which why how whose".split(" "));
const HERSELF = new Set("i it he she they we that there".split(" "));
const plainAux = (t: string) => bare(t).replace(/n't$/, "").replace(/^ca$/, "can").replace(/^wo$/, "will");
const TAKEN_BACK = /\b(?:(?<!don't )(?<!not )forget (?:that|it|about (?:that|it)|i (?:asked|said))|never ?mind|(?:doesn't|does not|don't) matter|no wait|scratch that|scrap that|ignore (?:that|me)|not important)\b/;
// said a while later about the same thing: "Actually, don't worry about the folder, I've just found it."
const SORTED = /\b(?:i've|i have) (?:just )?(?:found|sorted|done|got) (?:it|them)\b|\b(?:it's|that's) sorted\b/;
const DONT_WORRY = /\bdon't (?:worry|bother) about (?:(it|that|this)\b|(?:the|those|my|your) ([a-z']+))/;
const FAREWELL = new Set("bye bye-bye bye-bye-bye love thanks thank ta cheers right anyway okay ok now speak later".split(" "));
const ELLIPTIC = /[,.!;]["”']?$/; // "You did, yeah": the verb ends its clause
export function notWaiting(words: Word[], [from, to]: number[]): "taken back" | "answered herself" | null {
  // the question may end inside the span: "Should I have worn gloves? Yes, I should."
  let end = to;
  for (let i = from; i < to; i++) if (/\?["”']?$/.test(words[i].t)) { end = i; break; }
  const ask = words.slice(from, end + 1).map((w) => bare(w.t));
  const toYou = ask.some((t) => /^(you|your|yours|you'll|you're|you've|you'd|ye|ya)$/.test(t));
  // fix: read on to her next question, up to forty-five words, so a later "don't worry, I've found it" counts
  const after: string[] = [];
  for (let i = end + 1; i < words.length && after.length < 45; i++) {
    if (words[i].kind === "sound") continue;
    // a new question starts: what she says about it is not about this one
    if (isEnd(words[i - 1].t) && (ASKING.has(bare(words[i].t)) || AUX.has(bare(words[i].t)))) break;
    if (/\?["”']?$/.test(words[i].t) && after.length) { after.push(words[i].t); break; }
    after.push(words[i].t);
  }
  // only up to the next question, so "forget that" about the next thing does not count here.
  // fix: a sentence end stays in the line, so "No, don't. Forget that." is not read as "don't forget that"
  const line = after.map((t) => bare(t) + (isEnd(t) ? " ." : "")).join(" ");
  if (TAKEN_BACK.test(after.slice(0, 12).map((t) => bare(t) + (isEnd(t) ? " ." : "")).join(" "))) return "taken back";
  const worry = DONT_WORRY.exec(line);
  if (worry && (worry[1] || ask.some((q) => q.replace(/s$/, "") === worry[2].replace(/s$/, "")))) return "taken back";
  if (SORTED.test(line) && (worry || /\b(?:actually|oh|no|wait)\b/.test(line))) return "taken back";
  // "Is it going? There's a little red light. I think that means it's going."
  const [aux0, subj, verb] = ask.filter((t) => !FILLER.has(t) && t !== "so");
  if (aux0 && AUX.has(plainAux(aux0)) && /^(it|he|she|they|that|this)$/.test(subj ?? "") && verb && !SMALLWORDS.has(verb)
    && new RegExp(`\\b${subj}(?:'s|'re| is| are| was| were| will| does| did)? ${verb}\\b`).test(line)) return "answered herself";
  let k = 0;
  while (k < after.length && FILLER.has(bare(after[k]))) k++;
  const sentence: string[] = [];
  for (; k < after.length; k++) { sentence.push(after[k]); if (isEnd(after[k])) break; }
  // "No, I'll tell you on Sunday, do you remember that dog?": her answer stops where the next question starts
  if (/\?["”']?$/.test(sentence.at(-1) ?? "")) {
    const cut = sentence.findIndex((t, j) => j >= 2 && /,$/.test(sentence[j - 1]) && (AUX.has(bare(t)) || ASKING.has(bare(t))));
    if (cut > 0) sentence.length = cut;
  }
  if (!sentence.length || /\?["”']?$/.test(sentence.at(-1)!)) return null;
  const opens = YES.has(bare(sentence[0])) || (bare(sentence[0]) === "of" && bare(sentence[1] ?? "") === "course");
  const first = sentence.map(bare).findIndex((t) => HERSELF.has(t));
  const echo = first >= 0 && first <= 3 && sentence.slice(first + 1, first + 3).some((t) => AUX.has(plainAux(t)) && ask.some((q) => plainAux(q) === plainAux(t)));
  // "Should I tell you? No, I'll tell you on Sunday.": she asks about herself and answers for herself
  const i = ask.findIndex((t) => AUX.has(plainAux(t))), subject = i >= 0 ? ask[i + 1] : null, hers = sentence.slice(1, 4).some((t) => bare(t).replace(/'.*/, "") === "i");
  if (opens && (!toYou || echo || (subject === "i" && hers))) return "answered herself";
  if (!toYou && echo) return "answered herself";
  // fix: "Do you know how that felt? No, you don't." · "Did you get the tickets? You did, yeah.": she answers for you
  const you = sentence.slice(0, 3).map(bare).indexOf("you");
  if (toYou && you >= 0 && sentence[you + 1] && ELLIPTIC.test(sentence[you + 1]) && ask.some((q) => AUX.has(plainAux(q)) && plainAux(q) === plainAux(sentence[you + 1]))) return "answered herself";
  // fix: "Where does he go? Jean's." · "Who buys a bench in December? Me, I do.": a word or three, and not to you
  const opener = ask.find((t) => !FILLER.has(t) && t !== "so" && t !== "because");
  if (!toYou && opener && ASKING.has(opener) && sentence.length <= 3 && !FAREWELL.has(bare(sentence[0]))) return "answered herself";
  return null;
}

// ---- 1b. a question that is not to the listener at all ----
// Phrases from the notes that are never asks in a voice note: nobody can answer them while she talks.
const TO_HERSELF = /^(?:(?:oh|so|and|well|but|anyway|now|right|honestly)\s+)*(?:guess (?:who|what)|where was i|what was i saying|what am i (?:meant|supposed) to do|can you hear\b|can you (?:imagine|believe)\b|would you believe\b|you (?:will|won't|wouldn't) (?:not )?believe\b|does that make sense|do you know what (?:he|she|they|i) (?:said|did)\b|(?:what|why|where|who|how)(?: else)?$)/;
const TAG = /^(?:do|does|did|have|has|had|is|are|was|were|can|could|will|would|should|won't|wouldn't|don't|doesn't|didn't|haven't|hasn't|isn't|aren't|wasn't|can't|couldn't|shouldn't)$/;
const NOT_NAMES = new Set("well oh so right anyway now look listen okay ok yes no yeah sorry honestly actually quick hiya hi hello hey love darling ah um er mind still also and but then like just please thanks bye mate babe sweetheart".split(" "));
const startOf = (words: Word[], i: number) => { while (i > 0 && !isEnd(words[i - 1].t)) i--; return i; };
// A name said to someone twice at the start of a sentence ("Dylan, put that down. ... Dylan, do you want...") is
// somebody with her, not the listener.
function vocatives(words: Word[]) {
  const seen = new Map<string, number>();
  for (let i = 1; i < words.length; i++) {
    const w = words[i].t;
    if (isEnd(words[i - 1].t) && /^[A-Z][a-z]+,$/.test(w) && !NOT_NAMES.has(bare(w))) seen.set(bare(w), (seen.get(bare(w)) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, n]) => n >= 2).map(([k]) => k));
}
export function notForYou(words: Word[], [from, to]: number[]): "to herself" | "in a story" | "to someone with her" | null {
  let end = to;
  for (let i = from; i <= to; i++) if (/\?["”']?$/.test(words[i].t)) { end = i; break; }
  const s = startOf(words, from);
  const q = words.slice(Math.max(s, from), end + 1).map((w) => bare(w.t)).filter(Boolean);
  const whole = words.slice(s, end + 1).map((w) => bare(w.t)).filter(Boolean);
  if (TO_HERSELF.test(q.join(" ")) || TO_HERSELF.test(whole.join(" "))) return "to herself";
  // inside quotation marks: somebody in her story asked it
  let open = false;
  for (let i = 0; i <= from; i++) {
    const t = words[i].t;
    if (i === from) { if (open || /^["“]/.test(t)) return "in a story"; break; }
    if (/^["“]/.test(t)) open = true;
    if (/["”][.,!?]*$/.test(t) && !/^["“][^"”]*$/.test(t)) open = false;
    if (/^["“].*["”][.,!?]*$/.test(t)) open = false;
  }
  // a tag on her own statement: "I've not rung, have I?", "You remember the man, don't you?"
  const last = whole.at(-1) ?? "", aux = whole.at(-2) ?? "", lead = whole.find((t) => !FILLER.has(t) && t !== "well" && t !== "so") ?? "";
  if (/[?,]["”']?$/.test(words[end].t) && TAG.test(aux) && /^(i|it|he|she|they|we|you|there|that)$/.test(last) && whole.length > 3 && !AUX.has(plainAux(lead)) && !ASKING.has(lead)) {
    if (last !== "you" || /\b(remember|know|knew|can't|couldn't)\b/.test(whole.join(" "))) return "to herself";
  }
  // "Excuse me, love. Do these come any bigger? No?": the shop assistant, and the answer she heard
  if (/\b(excuse me|pardon me)\b/.test(words.slice(Math.max(0, from - 6), from + 2).map((w) => bare(w.t)).join(" "))) return "to someone with her";
  const next = words.slice(end + 1).find((w) => w.kind !== "sound");
  if (next && /^(no|yes|really|sorry|oh|nothing|none)\?$/i.test(next.t)) return "to someone with her";
  const voc = vocatives(words);
  if (voc.size && voc.has(bare(words[s].t)) && /,$/.test(words[s].t)) return "to someone with her";
  return null;
}

// ---- 1c. is there a question or a request in these words at all? ----
const MODAL = /^(can|could|will|would|shall|should|might|may|do|did|are|is|have|ca|wo)$/;
const IMPERATIVE = new Set("bring send call ring text phone pick grab get come go put take tell let give make buy check remember book pay feed water meet keep leave ask sort drop fetch collect email message try pop nip".split(" "));
const REASSURE = /^(?:(?:oh|and|so|but|well)\s+)*(?:don't|do not) (?:worry|panic|bother|rush)|^(?:(?:oh|and|so)\s+)*no (?:need|rush|worries)/;
export function asking(words: Word[], [from, to]: number[]): boolean {
  const raw = words.slice(from, to + 1).filter((w) => w.kind !== "sound"), t = raw.map((w) => bare(w.t));
  const line = t.join(" ");
  if (REASSURE.test(line)) return false;
  if (raw.some((w) => /\?["”']?$/.test(w.t))) return true;
  // a question written without its mark: "are the slides done, or is that still with Tom"
  const lead = t.find((x) => !FILLER.has(x) && x !== "so");
  if (lead && AUX.has(plainAux(lead)) && !/'/.test(lead)) return true;
  // "Can you feed the cat and put the bins out": the "can you" earlier in her sentence asks this too
  const pre = words.slice(startOf(words, from), from).filter((w) => w.kind !== "sound").map((w) => bare(w.t)), all = [...pre, ...t];
  for (let i = 0; i < all.length; i++) {
    if (all[i] === "you" && ((i > 0 && MODAL.test(plainAux(all[i - 1]))) || MODAL.test(plainAux(all[i + 1] ?? "")) || /^(if|whether)$/.test(all[i - 1] ?? ""))) return true;
  }
  if (/\b(let me know|tell me|i need you|need to know|please|call me|ring me|text me|give me a ring|give us a ring)\b/.test(line)) return true;
  // an order at the start of a sentence: "Bring your boots", "Don't forget the cake"
  for (let i = 0; i < t.length; i++) {
    const before = i === 0 ? words[from - 1]?.t ?? "." : raw[i - 1].t;
    const starts = isEnd(before) || (i === 0 && /,$/.test(before)) || /^(and|so|oh|just|then)$/.test(bare(before));
    if (starts && (IMPERATIVE.has(t[i]) || (t[i] === "don't" && t[i + 1] === "forget"))) return true;
  }
  return false;
}

export function placeName(words: Word[], [from, to]: number[]): [number, number] | null {
  let a = -1;
  for (let i = from; i <= to; i++) {
    const cap = /^["“]?[A-Z]/.test(words[i].t) && !/^(I|I'm|I've|I'll|At|To|In|On|From|The)$/.test(words[i].t.replace(/[^A-Za-z']/g, ""));
    if (cap && a < 0) a = i;
    if (a >= 0 && (!cap || /[,.;!?]$/.test(words[i].t))) return [a, cap ? i : i - 1];
  }
  return a >= 0 ? [a, to] : [from, to];
}
const SMALLWORDS = new Set("a an the one ones and or some of this that these those".split(" "));
// A Fork that points at a mention, not a question: find the short question that names both its ends.
export function whereAsked(words: Word[], [from, to]: number[], ends: ([number, number] | null)[]) {
  if (!ends[0] || !ends[1]) return null;
  const keys = ends.map((s) => new Set(words.slice(s![0], s![1] + 1).map((w) => bare(w.t)).filter((t) => t && !SMALLWORDS.has(t))));
  for (let e = 0; e < words.length; e++) {
    if (!/\?["”']?$/.test(words[e].t) || (e >= from && e <= to)) continue;
    const s = startOf(words, e);
    if (e - s > 9) continue;
    const ia = words.slice(s, e + 1).findIndex((w) => keys[0].has(bare(w.t))), ib = words.slice(s, e + 1).findIndex((w) => keys[1].has(bare(w.t)));
    if (ia < 0 || ib < 0) continue;
    const a = s + ia, b = s + ib;
    return { span: [Math.min(a, b), e] as [number, number], ends: { a: [a, a] as [number, number], b: [b, b] as [number, number] } };
  }
  return null;
}
// How many things she offers in one question: "The Bond one, the one with the dog, or that Swedish thing?" is three.
// fix: only parts with no verb of asking count, so "which day's best for you, Friday or Saturday?" is two
export function choices(words: Word[], [from, to]: number[]) {
  let end = to;
  for (let i = from; i <= to; i++) if (/\?["”']?$/.test(words[i].t)) { end = i; break; }
  const parts: string[][] = [[]];
  for (const w of words.slice(from, end + 1)) {
    const t = bare(w.t);
    if (t === "or") { parts.push([]); continue; }
    parts.at(-1)!.push(t);
    if (/,$/.test(w.t)) parts.push([]);
  }
  return parts.filter((p) => p.length && !p.some((t) => t === "you" || t === "i" || AUX.has(plainAux(t)) || ASKING.has(t)) && !(p.length === 1 && /^(not|no|yes|either|both|neither|so|and|then|quick|right|love)$/.test(p[0]))).length;
}
const TAIL = /^(the|that|this|those|these|with)$/;
// "can you bring the big pot, the orange one?" -> stops at "pot,". Never when the tail holds an end or a choice.
export function withoutTail(words: Word[], [from, to]: number[], ends: ([number, number] | null)[]) {
  // "call me when you get this. Tonight.": a word or four after her request ends is a detail
  for (let i = to - 1; i >= from; i--) if (isEnd(words[i].t)) {
    const n = words.slice(i + 1, to + 1).filter((w) => w.kind !== "sound").length;
    if (n <= 4 && !asking(words, [i + 1, to]) && asking(words, [from, i]) && !ends.some((s) => s && s[1] > i)) return i;
    break;
  }
  let comma = -1;
  for (let i = to - 1; i > from; i--) if (/,$/.test(words[i].t)) { comma = i; break; }
  if (comma < 0) return to;
  const tail = words.slice(comma + 1, to + 1).map((w) => bare(w.t));
  if (!TAIL.test(tail[0] ?? "") || tail.length > 6 || tail.includes("or") || tail.includes("you")) return to;
  if (ends.some((s) => s && s[1] > comma)) return to;
  return asking(words, [from, comma]) ? comma : to;
}
// The clause right after a time question, read by code when the model pointed at no limit.
const LIMIT_START = /^(not|no|after|before|by|any|anytime|between|from|until|till|but)$/;
export function limitAfter(words: Word[], [from, to]: number[]) {
  let q = -1;
  for (let i = from; i <= to; i++) if (/\?["”']?$/.test(words[i].t)) { q = i; break; }
  if (q < 0) q = to;
  const s: number[] = [];
  for (let i = q + 1; i < words.length && s.length < 6; i++) { if (words[i].kind === "sound") continue; s.push(i); if (/[,.;!?]["”']?$/.test(words[i].t)) break; }
  if (!s.length || !LIMIT_START.test(bare(words[s[0]].t))) return null;
  const phrase = textOf(words, [s[0], s.at(-1)!]);
  if (!readLimit(phrase, "time").length && !readLimit(phrase, "day").length) return null;
  return { s: [s[0], s.at(-1)!] as [number, number], phrase };
}

// ---- 2. limits, read from her words ----
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const minutes = (v: string) => { const [h, m] = v.split(":").map(Number); return h * 60 + m; };
function timesIn(tokens: string[], hint: string) {
  const out: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]; let m: RegExpExecArray | null, h: number | null = null, min = 0;
    if (t === "noon" || t === "midday") { out.push(720); continue; }
    if (t === "midnight") { out.push(1440); continue; }
    if ((m = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/.exec(t)) && +m[1] >= 1 && +m[1] <= 23) { h = +m[1]; min = +(m[2] ?? 0); if (m[3]) { h = (h % 12) + (m[3] === "pm" ? 12 : 0); out.push(h * 60 + min); continue; } }
    else if (NUM[t]) h = NUM[t];
    if (h == null) continue;
    const prev = tokens.slice(Math.max(0, i - 2), i).join(" ");
    if (/half( past)?$/.test(prev)) min = 30;
    else if (/quarter past$/.test(prev)) min = 15;
    else if (/quarter to$/.test(prev)) min = -15;
    else if (NUM[t] && tokens[i + 1] === "thirty") { min = 30; i++; } else if (NUM[t] && tokens[i + 1] === "fifteen") { min = 15; i++; }
    // fix: "am" and "pm" count only right after the number; the words around may say morning or evening
    // ("what am I like?" is not a.m.)
    const next = tokens.slice(i + 1, i + 3).join(" "), near = tokens.slice(i + 1, i + 5).join(" ") + " " + hint;
    if (h < 12 && (/^(pm|p m)\b/.test(next) || /\b(afternoon|evening|tonight|night)\b/.test(near) || (h <= 7 && !/^(am|a m)\b/.test(next) && !/\bmorning\b/.test(near)))) h += 12;
    out.push(h * 60 + min);
  }
  return out;
}
type Limit = { side: Wall["side"]; at: string };
// -> [{ side: "before" | "after" | "on", at: "15:00" | "wednesday" }]; `side` is the side that is closed
export function readLimit(phrase: string, unit: "time" | "day", hint = ""): Limit[] {
  const tokens = phrase.split(/\s+/).map(bare).filter(Boolean), s = " " + tokens.join(" ") + " ";
  const found = unit === "time" ? timesIn(tokens, hint) : tokens.map((t) => DAYS.indexOf(t.replace(/s$|'s$/, ""))).filter((d) => d >= 0);
  if (!found.length) return [];
  const at = (x: number) => (unit === "time" ? hhmm(x) : DAYS[x]);
  if (found.length >= 2 && / (between|from) /.test(s)) return [{ side: "before", at: at(found[0]) }, { side: "after", at: at(found[1]) }];
  const no = / (not|can't|cannot|don't|won't|never|no|isn't|except|but|bar) /.test(s);
  if (/ at the earliest /.test(s)) return [{ side: "before", at: at(found[0]) }];
  if (/ at the latest | no later than /.test(s)) return [{ side: "after", at: at(found[0]) }];
  if (/ no earlier than /.test(s)) return [{ side: "before", at: at(found[0]) }];
  if (/ not (til|till|until) /.test(s)) return [{ side: "before", at: at(found[0]) }];
  if (/ (before|by|til|till|until) /.test(s)) return [{ side: no ? "before" : "after", at: at(found[0]) }];
  if (/ (after|past|from|since) /.test(s)) return [{ side: no ? "after" : "before", at: at(found[0]) }];
  if (no && unit === "day") return found.map((d) => ({ side: "on" as const, at: at(d) }));
  return [];
}
// The model is asked whether it is a time or a day, and her words overrule it.
export function unitOf(ask: string, limits: string[], guess: "time" | "day"): "time" | "day" {
  if (/\b(what|which) time\b|\bhow (early|late)\b/i.test(ask)) return "time";
  if (/\b(what|which) day\b/i.test(ask)) return "day";
  if (limits.some((l) => readLimit(l, "time").length)) return "time";
  if (limits.some((l) => readLimit(l, "day").length)) return "day";
  return guess;
}
// The stops a bead can rest on. Days are the next seven, so a day never needs a calendar.
export function railFor(unit: "time" | "day", walls: Limit[], date = new Date()): string[] {
  if (unit === "day") return Array.from({ length: 7 }, (_, i) => DAYS[(date.getDay() + 6 + i) % 7]);
  const early = walls.filter((w) => w.side === "before").map((w) => minutes(w.at)), late = walls.filter((w) => w.side === "after").map((w) => minutes(w.at));
  let min = early.length ? Math.min(...early) - 120 : late.length ? Math.max(...late) - 360 : 480;
  let max = late.length ? Math.max(...late) + 120 : early.length ? Math.max(...early) + 360 : 1320;
  min = Math.max(360, min); max = Math.min(1380, max);
  const out: string[] = []; for (let m = Math.floor(min / 30) * 30; m <= max; m += 30) out.push(hhmm(m));
  return out;
}
// days are compared inside the next seven days, so pass their order on the rail
export function allowed(walls: (Limit & { by?: Wall["by"] })[], value: string, rail: string[] = DAYS) {
  const n = (v: string) => (/:/.test(v) ? minutes(v) : rail.indexOf(v));
  // a place is shut at its closing time: the last stop is the one before it. Her own "by five" still has five in it
  return walls.every((w) => (w.side === "before" ? n(value) >= n(w.at) : w.side === "after" ? (w.by === "place" ? n(value) < n(w.at) : n(value) <= n(w.at)) : value !== w.at));
}

// ---- 3. a sentence may only carry names and numbers she said ----
const SMALL = new Set([...Object.keys(NUM), "thirty", "fifteen", "forty", "twenty", "fifty", "hundred", "noon", "midnight", ...DAYS, "today", "tonight", "tomorrow", "morning", "afternoon", "evening"]);
// fix: words that may open a sentence without being a name
const OPENERS = new Set("i we you it that this there here they he she both neither nobody everyone everybody everything someone something anything nothing all one the a an my your our his her their yes no sure okay ok sorry thanks thank please let's lets see go just only so and but".split(" "));
const VERB = /^(will|won't|is|isn't|are|aren't|was|can|can't|could|would|should|has|had|says|said|wants|needs|might|must)$/;
export function strangers(sentence: string, words: Word[]) {
  const said = new Set(words.flatMap((w) => { const t = bare(w.t); return [t, t.replace(/'s$/, ""), ...t.split("-")]; }));
  return sentence.split(/\s+/).filter((raw, i, all) => {
    const t = bare(raw), root = t.replace(/'(s|ll|d|re|ve|m)$/, "");
    if (!t || said.has(t) || said.has(root)) return false;
    const starts = i === 0 || isEnd(all[i - 1]) || all[i - 1].includes(BLANK);
    // fix: "Nadia will bring it.": a capitalised word she never said, opening a sentence before a verb, is a name
    const named = starts && /^[A-Z]/.test(raw) && !OPENERS.has(root) && (/'(s|ll)$/.test(t) || VERB.test(bare(all[i + 1] ?? "")));
    return /\d/.test(t) || (SMALL.has(root) && root !== "one") || (/^[A-Z]/.test(raw) && !starts && root !== "i") || named;
  });
}

// "The 14th of January at 9:10" back into her own words, but only when she said them: "the fourteenth", "ten past nine"
const ORD = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];
const ordinal = (n: number) => n <= 20 ? ORD[n] : n < 30 ? "twenty-" + ORD[n - 20] : n === 30 ? "thirtieth" : n === 31 ? "thirty-first" : "";
const MINS: Record<number, string> = { 5: "five", 10: "ten", 15: "quarter", 20: "twenty", 25: "twenty-five", 30: "half" };
function spoken(h: number, m: number) {
  const name = (x: number) => HOURS_EN[x % 12];
  if (m === 0) return [name(h), name(h) + " o'clock"];
  if (m <= 30 && MINS[m]) return [`${MINS[m]} past ${name(h)}`];
  if (m > 30 && MINS[60 - m]) return [`${MINS[60 - m]} to ${name(h + 1)}`];
  return [];
}
const HOURS_EN = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
export function inHerWords(s: string, words: Word[]) {
  const said = " " + words.map((w) => bare(w.t)).join(" ") + " ";
  // "I can't call back today, sorry.": a today she never said is left out, never a day or a time
  s = s.replace(/(\b(?!on |by |until |till |from |at |for )[a-z']+) (today|tonight|tomorrow)(?=[,.!?]|$)/gi, (m, w, d) => said.includes(" " + d.toLowerCase() + " ") ? m : w);
  return s.replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/g, (m, d) => { const o = ordinal(+d); return o && said.includes(" " + o + " ") ? o : m; })
    .replace(/\b(\d{1,2})[:.](\d{2})\b/g, (m, h, mm) => spoken(+h, +mm).find((x) => said.includes(" " + x + " ")) ?? m);
}

// ---- 4. where to cut the sound ----
const JOINING = new Set("and so but or oh then only just".split(" "));
// The cut may carry a joining word or a breath of silence more than the words it stands for, never less.
export function cut(words: Word[], [from, to]: number[], loud: number[] | null, duration: number | null) {
  const gap = (i: number) => (i <= 0 || i >= words.length ? 1 : words[i].a - words[i - 1].b); // silence before word i
  // a joining word squeezed against the first word comes along, so nothing starts mid-breath
  if (from > 0 && gap(from) < 0.1 && JOINING.has(bare(words[from - 1].t)) && !isEnd(words[from - 1].t) && gap(from - 1) >= 0.12) from--;
  // the quietest frame in reach, and of equals the one that leaves the word the most room
  const quietest = (lo: number, hi: number, dir: -1 | 1) => {
    let best = Infinity, at = dir < 0 ? lo : hi;
    const f0 = Math.max(0, Math.ceil(lo * FPS)), f1 = Math.min((loud?.length ?? 0) - 1, Math.floor(hi * FPS));
    for (let k = 0; k <= f1 - f0; k++) { const f = dir < 0 ? f0 + k : f1 - k; if (loud![f] < best) { best = loud![f]; at = f / FPS; } }
    return at;
  };
  const A = words[from].a, B = words[to].b, prev = words[from - 1]?.b ?? 0, next = words[to + 1]?.a ?? duration ?? B + 0.2;
  const tight = (x: number) => (x < 0.02 ? 0.06 : 0.02);
  const a = quietest(Math.max(A - 0.18, prev - tight(A - prev)), A + tight(A - prev), -1);
  const b = quietest(B - tight(next - B), Math.min(B + 0.18, next + tight(next - B)), 1);
  return { a: +Math.max(0, a).toFixed(3), b: +Math.min(b, duration ?? b).toFixed(3) };
}

// ---- 5. the number: her voice from the first word to the last of every open ask, silence around it not counted ----
export function seconds(pieces: Piece[], answers: Answers = {}) {
  const cuts = pieces.filter(isAsk).filter((p) => isOpen(p, answers) && !isAnswered(p, answers)).map((p) => p.voice).sort((x, y) => x[0] - y[0]);
  let sum = 0, edge = -1;
  for (const [a, b] of cuts) { sum += Math.max(0, b - Math.max(a, edge)); edge = Math.max(edge, b); }
  return sum;
}
export const clock = (s: number) => { const n = s <= 0 ? 0 : Math.max(1, Math.round(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
export const isOpen = (p: Piece, answers: Answers) => !p.when || answers[p.when.var] === p.when.is;
export function isAnswered(p: Piece, answers: Answers) {
  if (!p.var) return false;
  const v = answers[p.var];
  if (p.type === "Beads") return !!v && typeof v === "object" && p.names.every((n) => n.text in (v as object));
  return v != null && (p.type !== "Slide" || allowed(p.walls, String(v), p.rail));
}
// fix: the names pushed away are said too, so "Sam's coming." never leaves Nell hanging
const withOthers = (s: string, others: string[]) => !others.length ? s : `${/[.!?]$/.test(s) ? s : s + "."} Not ${others.join(" or ")}.`;
// Under Beads while only some names have moved: what was chosen so far, and nothing about a name not yet touched.
export function soFar(p: Extract<Ask, { type: "Beads" }>, placed: Record<string, boolean | undefined>): string {
  const all = p.names.map((n) => n.text), yes = all.filter((n) => placed[n] === true), no = all.filter((n) => placed[n] === false);
  const full = p.sentences?.[yes.join(",")] ?? "";
  if (yes.length + no.length === all.length) return full;
  if (!yes.length) return no.length ? `Not ${no.join(" or ")}.` : "";
  const tail = ` Not ${all.filter((n) => !yes.includes(n)).join(" or ")}.`;
  return withOthers(full.endsWith(tail) ? full.slice(0, -tail.length) : full, no);
}
// The sentence a piece sends for one answer, from its props as OpenUI evaluated them with that answer in its state: a Slide's
// `says` is worded by @Say($var), Beads' by @Names($var). A Fork's ends are plain strings, checked once (ends.says). The page
// calls this with the Renderer's props; sentencesOf below with the evaluator's, so the two can never word it differently.
export function sentenceFrom(p: Ask, props: Props, value: unknown): string {
  if (p.type === "Fork") return p.ends[value as "a" | "b"].says;
  if (p.type === "Slide") return String(props.says);
  const v = (value ?? {}) as Record<string, boolean>, yes = p.names.filter((n) => v[n.text]);
  return yes.length ? withOthers(String(props.says), p.names.filter((n) => !v[n.text]).map((n) => n.text)) : p.none;
}
// Every sentence a piece can send is worked out once, by the OpenUI evaluator, so a choice under the thumb can show its
// sentence before it is made: Fork { a, b } · Slide { "16:00": ... } one per stop · Beads { "": none, "Maria,Tom": ... }
function sentencesOf(parsed: Parsed, p: Ask): Record<string, string> {
  const at = (v: unknown) => {
    const r = evaluateWith(parsed, { ...(p.when ? { [p.when.var]: p.when.is } : {}), [p.var!]: v });
    const el = r.pieces.find((e) => (e.props.value as { target?: string })?.target === p.var);
    return el!.props as Props;
  };
  if (p.type === "Fork") return { a: sentenceFrom(p, {}, "a"), b: sentenceFrom(p, {}, "b") };
  if (p.type === "Slide") return Object.fromEntries(p.rail.map((v) => [v, sentenceFrom(p, at(v), v)]));
  const out: Record<string, string> = { "": p.none };
  for (let m = 1; m < 1 << p.names.length; m++) {
    const v: Record<string, boolean> = {}; p.names.forEach((n, i) => (v[n.text] = !!(m & (1 << i))));
    out[p.names.filter((n) => v[n.text]).map((n) => n.text).join(",")] = sentenceFrom(p, at(v), v);
  }
  return out;
}
export function lineFor(piece: Piece, answers: Answers): string | null {
  if (!isAsk(piece) || !isOpen(piece, answers) || !isAnswered(piece, answers)) return null;
  const v = answers[piece.var!];
  const key = piece.type === "Beads" ? piece.names.filter((n) => (v as Record<string, boolean>)[n.text]).map((n) => n.text).join(",") : String(v);
  return piece.sentences?.[key] ?? null;
}
export const reply = (pieces: Piece[], answers: Answers) => pieces.filter(isAsk).map((p) => lineFor(p, answers)).filter(Boolean).join("\n");

// Which day the hours are for: the nearest day she said before the question, else after it, else the day the note came.
export function dayOf(words: Word[], from: number, date = new Date()) {
  const today = (date.getDay() + 6) % 7, day = (w: Word) => { const t = bare(w.t).replace(/'s$/, ""), d = DAYS.indexOf(t); return d >= 0 ? d : t === "tomorrow" ? (today + 1) % 7 : t === "today" || t === "tonight" ? today : -1; };
  const before = words.slice(0, from).map(day).filter((d) => d >= 0), after = words.slice(from).map(day).filter((d) => d >= 0);
  return DAYS[before.at(-1) ?? after[0] ?? today];
}

// ---- the place's own hours, as a second wall. hours: { name, opens: "09:00", closes: "17:00" } ----
export function addHours(piece: SlidePiece, { name, opens, closes }: Pick<Hours, "name" | "opens" | "closes">): SlidePiece {
  const walls: Wall[] = [...piece.walls.filter((w) => w.by === "her")];
  if (opens) walls.push({ side: "before", at: opens, by: "place", text: name });
  if (closes) walls.push({ side: "after", at: closes, by: "place", text: name });
  return { ...piece, walls }; // the rail keeps its stops, so a bead that already rests never jumps
}

// ---- the whole check ----
export type Checked = { ok: boolean; why: string[]; dropped: { id: string; why: string; text?: string }[]; pieces: Piece[]; holds: boolean; seconds: number | null };
type Cut = { a: number; b: number };
// While checking, a piece carries its cut; the server turns it into a clip.
export type CheckedPiece = Piece & { cut?: Cut; walls?: (Wall & { cut?: Cut })[] };
const COLOURS = new Set("red orange yellow green blue purple pink brown black white grey gray gold silver navy cream beige".split(" "));
export function check(program: string, words: Word[], { loud = null, duration = null, date = new Date() }: { loud?: number[] | null; duration?: number | null; date?: Date } = {}): Checked {
  const why: string[] = [], dropped: Checked["dropped"] = [], timed = words[0]?.a != null;
  const parsed = parser.parse(program.replace(/^\s*```[a-z-]*\s*$/gim, "").trim());
  for (const e of parsed.meta.errors as { code: string; message?: string; statementId?: string }[]) if (e.code !== "excess-args") why.push(`${e.statementId ?? "?"}: ${e.code} ${e.message ?? ""}`.trim());
  if (parsed.meta.unresolved.length) why.push("missing: " + parsed.meta.unresolved.join(", "));
  if (!parsed.root) why.push("no screen");
  const fail = (): Checked => ({ ok: false, why, dropped, pieces: [], holds: false, seconds: null });
  if (why.length) return fail();

  const span = (s: unknown, name: string, soft = false): [number, number] | null => {
    const r = Array.isArray(s) && s.length === 1 ? [s[0], s[0]] : s;
    const ok = Array.isArray(r) && r.length === 2 && r.every(Number.isInteger) && r[0] >= 0 && r[0] <= r[1] && r[1] < words.length;
    if (!ok && !soft) why.push(`${name}: no such words ${JSON.stringify(s)}`);
    return ok ? (r as [number, number]) : null;
  };

  // the pieces that stand from the start, then those a Fork's end grows
  type Raw = { id: string; type: Piece["type"]; var: string | null; when: Branch | null; props: Props };
  const raw: Raw[] = [], vars = new Set<string>(), take = (el: ElementNode, when: Branch | null) => {
    const p = el.props as Props, v = isReactiveAssign(p.value) ? p.value.target : null, id = el.statementId ?? v?.slice(1) ?? "p" + raw.length;
    if (ASKS.includes(el.typeName)) {
      if (!v || !(v in (parsed.stateDeclarations ?? {}))) return void why.push(`${id}: needs its own $variable declared as null`);
      if (vars.has(v)) return void why.push(`${id}: ${v} is already used`);
      vars.add(v);
    }
    raw.push({ id, type: el.typeName as Piece["type"], var: v, when, props: p });
  };
  const base = evaluateWith(parsed);
  base.errors.forEach((e) => why.push((e as { message?: string }).message ?? String(e)));
  base.pieces.forEach((el) => take(el, null));
  for (const f of raw.filter((p) => p.type === "Fork")) for (const is of ["a", "b"] as const) {
    for (const el of evaluateWith(parsed, { [f.var!]: is }).pieces)
      if (isReactiveAssign(el.props.value) && !vars.has(el.props.value.target)) take(el, { var: f.var!, is });
  }
  if (why.length) return fail();

  let pieces: CheckedPiece[] = [];
  for (const r of raw) {
    const p = r.props, words0 = span(p.words, r.id);
    if (!words0) continue;
    const out: Props = { id: r.id, type: r.type, var: r.var, when: r.when, words: p.words, from: words0[0], to: words0[1] };
    let endWords: { a: [number, number]; b: [number, number] } | null = null;
    if (ASKS.includes(r.type)) {
      const not = notWaiting(words, words0) ?? notForYou(words, words0);
      if (not) { dropped.push({ id: r.id, why: not, text: textOf(words, words0) }); continue; }
      if (words0[1] - words0[0] > 31) why.push(`${r.id}: words is far too long`);
      const named = r.type === "Fork" && p.aWords && p.bWords && words.slice(words0[0], words0[1] + 1).some((w) => bare(w.t) === "or");
      if (!named && !asking(words, words0)) {
        // fix: "two cushions, a green one and a blue one" is not the question; "green or blue?" later is
        const moved = r.type === "Fork" ? whereAsked(words, words0, [p.aWords, p.bWords].map((s) => span(s, r.id, true))) : null;
        if (!moved) { dropped.push({ id: r.id, why: "no question in it", text: textOf(words, words0) }); continue; }
        [out.from, out.to] = moved.span; endWords = moved.ends; out.moved = true;
      }
      if (r.type === "Fork" && choices(words, [out.from, out.to]) > 2) { dropped.push({ id: r.id, why: "three choices, two ends", text: textOf(words, words0) }); continue; }
      // fix: "can you bring the big pot, the orange one?": a detail after the question is not part of it
      if (r.type === "Fork") out.to = withoutTail(words, [out.from, out.to], [p.aWords, p.bWords].map((s) => span(s, r.id, true)));
    }
    const sentence = (s0: string, where: string) => {
      const s = inHerWords(s0, words), x = strangers(s, words);
      if (!s.trim()) why.push(`${r.id}: ${where} is empty`);
      if (x.length) why.push(`${r.id}: ${where} uses ${x.join(", ")}, which she never said`);
      return s;
    };
    // "I need to know" must not lose its I
    // ("Neither do I. Can you..." keeps its "I" out: that one ends the sentence before)
    if (ASKS.includes(r.type) && bare(words[out.from - 1]?.t ?? "") === "i" && !isEnd(words[out.from - 1].t)) out.from--;
    const tail = words.slice(Math.max(0, words0[0] - 12), words0[1] + 13).map((w) => bare(w.t)).join(" ");
    if (r.type === "Fork") {
      out.ends = {};
      for (const e of ["a", "b"] as const) {
        const s = endWords ? endWords[e] : p[e + "Words"] ? span(p[e + "Words"], r.id, true) : null, text = s && textOf(words, s);
        // fix: a colour she named only outside the question stays out of your sentence. The question is the words the
        // program points at, all of them: what code takes off the print ("the big pot, the orange one?" is printed as
        // "Can you bring the big pot?") she still said there, so "the big orange pot" stands as the program wrote it.
        const near = new Set([...words.slice(words0[0], words0[1] + 1), ...words.slice(out.from, out.to + 1), ...(s ? words.slice(s[0], s[1] + 1) : [])].map((w) => bare(w.t)));
        const parts = String(p[e]).split(" "), named = p.aWords || p.bWords;
        const says = named ? String(p[e]) : parts.filter((w, i) => !(COLOURS.has(bare(w)) && !near.has(bare(w)) && /^[a-z]/.test(parts[i + 1] ?? "") && !/^ones?\b/.test(bare(parts[i + 1])))).join(" ");
        out.ends[e] = { says: sentence(says, e), words: s, colour: text?.split(/\s+/).map(bare).find((t) => COLOURS.has(t)) ?? null };
      }
      if (out.ends.a.says === out.ends.b.says) why.push(`${r.id}: both ends say the same`);
    }
    if (r.type === "Slide") {
      if (!p.says.includes(BLANK)) why.push(`${r.id}: says needs @Say(${r.var})`);
      const limits = ((p.limits ?? []) as unknown[]).map((l) => { let s = span(l, r.id, true); if (!s) return s;
        // fix: "but not before Wednesday" pointed at [before, Wednesday]: a negation said just before the span belongs to the limit
        for (let k = 0; k < 2 && s[0] > 0 && /^(not|never|no)$/.test(bare(words[s[0] - 1].t)); k++) s = [s[0] - 1, s[1]] as typeof s;
        return { s, phrase: textOf(words, s) }; }).filter((l) => !!l);
      // fix: when the model points at no limit, code reads the clause right after her question ("Not before three, mind")
      if (!limits.length) { const l = limitAfter(words, [out.from, out.to]); if (l) limits.push(l); }
      out.unit = unitOf(textOf(words, words0), limits.map((l) => l.phrase), p.unit); out.says = sentence(p.says, "says");
      // fix: your sentence says your answer and nothing of her limit ("Wednesday or later works for me, let's do …")
      const extra = String(p.says).split(/\s+/).map(bare).filter((t) => (out.unit === "day" ? DAYS.includes(t.replace(/'s$/, "")) : NUM[t] || /^\d/.test(t)));
      if (extra.length) why.push(`${r.id}: says repeats ${extra.join(", ")}; it should only carry @Say(${r.var})`);
      if (new RegExp(`\\b${out.unit === "time" ? "on" : "at"} ${BLANK}`).test(p.says)) why.push(`${r.id}: the sentence does not fit a ${out.unit}`);
      out.walls = limits.flatMap(({ s, phrase }) => {
        const read = s[1] - s[0] < 8 ? readLimit(phrase, out.unit, tail) : [];
        if (!read.length) dropped.push({ id: r.id, why: "limit not readable", text: phrase });
        return read.map((w) => ({ ...w, by: "her" as const, text: phrase, from: s[0], to: s[1] }));
      });
      // fix: "What time can you get here? Not before three": the question stops where her limit starts
      const inside = limits.map((l) => l.s[0]).filter((a) => a > out.from + 1 && a <= out.to);
      if (inside.length) out.to = Math.min(...inside) - 1;
      out.rail = railFor(out.unit, out.walls, date);
      if (!out.rail.some((v: string) => allowed(out.walls, v, out.rail))) { dropped.push({ id: r.id, why: "limits leave nothing" }); out.walls = []; }
      const pl = p.place ? span(p.place, r.id, true) : null;
      // fix: the place is its name, "Boots", not "at Boots on the high street": the first run of capitalised words
      const named = pl && placeName(words, pl);
      out.place = named ? { text: textOf(words, named).replace(/[?!]+$/, ""), from: named[0], to: named[1] } : null;
    }
    if (r.type === "Beads") {
      out.names = ((p.names ?? []) as unknown[]).map((n) => { const s = span(n, r.id); return s && { text: textOf(words, s).replace(/[?!.,"”]+$|('s|’s)$/g, "").replace(/('s|’s)$/, ""), from: s[0], to: s[1] }; }).filter(Boolean);
      if (!out.names.length || out.names.length > 5) why.push(`${r.id}: needs one to five names`);
      if (!p.says.includes(BLANK)) why.push(`${r.id}: says needs @Names(${r.var})`);
      out.says = sentence(p.says, "says"); out.none = sentence(p.none, "none");
    }
    if (r.type === "Keep" && !/[.,;:?!]$/.test(words[out.to].t) && (words[out.to + 1]?.a ?? 1e9) - (words[out.to].b ?? 0) < 0.12) {
      // it stops inside a phrase: go back to where she paused
      for (let i = out.to; i > out.from + 1; i--) if (/[.,;:?!]$/.test(words[i].t)) { out.to = i; break; }
    }
    // fix: a Keep is one short clause; a story kept as a Keep is not something to remember
    if (r.type === "Keep" && words.slice(out.from, out.to + 1).filter((w) => w.kind !== "sound").length > 12) { dropped.push({ id: r.id, why: "too long for a Keep", text: textOf(words, words0) }); continue; }
    if (r.type === "Gold") {
      // take a laugh that follows directly; without a laugh it is not gold
      if (words[out.to + 1]?.kind === "sound" && /laugh|chuckl|giggl/i.test(words[out.to + 1].t)) out.to++;
      if (!words.slice(out.from, out.to + 1).some((w) => /\[.*(laugh|chuckl|giggl)/i.test(w.t))) { dropped.push({ id: r.id, why: "no laugh in it", text: textOf(words, words0) }); continue; }
      // fix: gold is the laugh and the sentence that set it up, not the whole story before it
      let laugh = -1;
      for (let i = out.from; i <= out.to; i++) if (/\[.*(laugh|chuckl|giggl)/i.test(words[i].t)) { laugh = i; }
      const set = laugh > out.from ? startOf(words, laugh - 1) : out.from;
      if (set > out.from) out.from = set;
      out.to = Math.max(laugh, out.from);
    }
    if (timed) {
      Object.assign(out, { cut: cut(words, [out.from, out.to], loud, duration), voice: [words[out.from].a, words[out.to].b] });
      for (const w of out.walls ?? []) w.cut = cut(words, [w.from, w.to], loud, duration);
    }
    out.text = textOf(words, [out.from, out.to]);
    pieces.push(out as CheckedPiece);
  }
  // a branch needs its Fork
  pieces = pieces.filter((p) => !p.when || pieces.some((q) => q.var === p.when!.var));
  // a question code moved onto words the model had already lifted is the same ask twice: keep the model's
  const twice = pieces.filter((p) => (p as Props).moved && pieces.some((q) => q !== p && isAsk(q) && q.from <= p.to && p.from <= q.to));
  for (const p of twice) dropped.push({ id: p.id, why: "asked twice", text: p.text });
  pieces = pieces.filter((p) => !twice.includes(p)).map((p) => { delete (p as Props).moved; return p; });
  // no word belongs to two pieces: an ask beats a Keep or Gold, two asks are a failure
  const hits = (p: Piece, q: Piece) => p.from <= q.to && q.from <= p.to;
  for (const p of pieces.filter(isAsk)) for (const q of pieces.filter(isAsk))
    if (p !== q && p.from <= q.from && hits(p, q) && p.when?.var !== q.var && q.when?.var !== p.var) why.push(`${p.id} and ${q.id} share words`);
  const kept: CheckedPiece[] = [];
  for (const p of [...pieces].sort((x, y) => +isAsk(y) - +isAsk(x))) {
    if (!isAsk(p) && kept.some((q) => hits(p, q))) dropped.push({ id: p.id, why: "shares words", text: p.text }); else kept.push(p);
  }
  if (why.length) return fail();
  for (const p of kept) if (isAsk(p)) p.sentences = sentencesOf(parsed, p);
  kept.sort((x, y) => x.from - y.from || +!!x.when - +!!y.when);
  return { ok: true, why, dropped, pieces: kept, holds: !kept.some(isAsk), seconds: timed ? +seconds(kept).toFixed(2) : null };
}
