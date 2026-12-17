// Earful's OpenUI library. No React here: the server, the checks and the scripts use it as it is,
// and the app passes its renderers in: makeLibrary({ Fork: ForkView, ... }).
// Ported from design/contract/library.mjs. Never reorder a component's props: stored programs are positional.
import { z } from "zod";
import { createLibrary, createParser, defineComponent, defineFunction, generateSystemPrompt, markReactive, tagSchemaId } from "@openuidev/lang-core";

export const MODEL = "google/gemini-3.6-flash-free";

// [first word id, last word id], both included. Every prop of this type is her words, never ours.
const Span = z.array(z.number().int()).min(1).max(2);
tagSchemaId(Span, "Span");
const binding = () => { const s = z.any(); markReactive(s); return s; };

// ---- functions: the only way a time, a day or a name gets into a sentence ----
const HOURS = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
export const BLANK = "…";
export function say(v: unknown): string {
  if (v == null || v === "") return BLANK;
  const t = /^(\d{1,2}):(\d{2})$/.exec(String(v));
  if (!t) return String(v)[0].toUpperCase() + String(v).slice(1); // "thursday" -> "Thursday"
  const h = +t[1], m = +t[2], name = (n: number) => HOURS[n % 12];
  if (m === 0) return h === 12 ? "noon" : h % 24 === 0 ? "midnight" : name(h);
  if (m === 15) return "quarter past " + name(h);
  if (m === 30) return "half past " + name(h);
  if (m === 45) return "quarter to " + name(h + 1);
  return `${h % 12 || 12}:${t[2]}`;
}
// v is { Sam: true, Priya: false }
export function names(v: unknown, one = "", many = ""): string {
  const map = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const yes = Object.keys(map).filter((k) => map[k]);
  if (!yes.length) return BLANK;
  const list = yes.length === 1 ? yes[0] : yes.slice(0, -1).join(", ") + " and " + yes.at(-1);
  const verb = yes.length === 1 ? one : many;
  return !verb ? list : verb === "is" ? list + "'s" : list + " " + verb;
}
const Say = defineFunction({
  name: "Say",
  description: 'The time or day the listener set on a Slide, in words: "four", "half past two", "Thursday". The only way to put a time or a day in a sentence',
  params: z.object({ value: z.any().optional() }),
  returns: z.string(),
  fn: ({ value }: { value?: unknown }) => say(value),
});
const Names = defineFunction({
  name: "Names",
  description: 'The people pushed across on Beads: "Nell" or "Nell and Ivo". one and many are the verb to add, such as "is", "are"',
  params: z.object({ value: z.any().optional(), one: z.string().optional(), many: z.string().optional() }),
  returns: z.string(),
  fn: ({ value, one, many }: { value?: unknown; one?: string; many?: string }) => names(value, one, many),
});

// ---- components ----
const PIECES = {
  Fork: {
    description: "An ask with two answers: yes or no, this or that, will you or won't you. a and b are the two sentences the listener can send. aWords and bWords are her words that name each end, only when she named them (this or that)",
    props: { words: Span, value: binding(), a: z.string(), b: z.string(), aWords: Span.optional(), bWords: Span.optional() },
  },
  Slide: {
    description: "An ask for a time or a day. unit is \"time\" when the answer is a clock time, even if she also named the day, and \"day\" when the answer is a day. says is the sentence to send, with @Say($variable) where the time or day goes. limits are the spans where she rules times or days out. place is the span naming the shop or venue the question is about, only if she named one",
    props: { words: Span, value: binding(), unit: z.enum(["time", "day"]), says: z.string(), limits: z.array(Span).optional(), place: Span.optional() },
  },
  Beads: {
    description: "An ask about which people. names holds one span for each person she named. says is the sentence for the people who are in, with @Names($variable); none is the sentence when nobody is",
    props: { words: Span, value: binding(), names: z.array(Span), says: z.string(), none: z.string() },
  },
  Keep: { description: "Something to remember later, nothing to answer", props: { words: Span } },
  Gold: { description: "A moment she laughs, with the sentence that set it up. Its words include the [laughs]", props: { words: Span } },
} as const;

export type PieceType = keyof typeof PIECES;
// A view is whatever the host renders with (React components in the app); the library only stores it.
export type Views = Partial<Record<PieceType | "Note", unknown>>;

export function makeLibrary(views: Views = {}) {
  const none = () => null;
  const parts = (Object.keys(PIECES) as PieceType[]).map((name) =>
    defineComponent({ name, description: PIECES[name].description, props: z.object(PIECES[name].props), component: views[name] ?? none }));
  const Note = defineComponent({
    name: "Note",
    description: "Root. Everything lifted out of the voice note, in the order she said it",
    props: z.object({ pieces: z.array(z.union(parts.map((c) => c.ref) as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]])) }),
    component: views.Note ?? none,
  });
  return createLibrary({ root: "Note", components: [Note, ...parts], functions: [Say, Names] });
}
export const library = makeLibrary();
export const spec = library.toSpec();
export const parser = createParser(library.toJSONSchema(), "Note");

// ---- what the model is told ----
export const RULES = [
  "The input is one voice note written as id:word. Things in [brackets] are sounds she made. \"She\" is the sender, whoever it is. The listener taps the answers, so every sentence you write is the listener speaking to her.",
  "Lift an ask only if she is waiting for the listener to answer it or do it. A request without a question mark counts (\"send me the photo\", \"I need to know if you want it\", \"I was wondering whether you could...\"). Words she says to someone with her (a shop assistant after \"excuse me\", a child she names) are not for the listener.",
  "Before you lift a question, read on to her next question. If she answers it herself, takes it back or sorts it (\"don't worry, I've found it\"), even thirty words later, leave it out completely. Self-talk, rhetorical questions (\"can you believe it?\", \"where was I?\"), tag questions (\"you remember him, don't you?\") and questions inside a story or a quote are never asks.",
  "Choose Slide when she asks for a clock time or a day of the week, Beads when she asks which people or whether named people are coming, Fork for everything else: \"call me\" (you'll ring, or you can't yet), a date such as \"the fourteenth\" (you can, or you can't), money, sending something. A choice between three or more things is not a Fork: leave it out. One request is one piece, and two requests in one breath (\"feed the cat and put the bins out\") are two pieces.",
  "words is the shortest run that is still a whole question or request when heard alone: start at its first word and stop at its question mark or where the request is complete. Details she adds after it (\"the orange one\", \"with Brenda at number twelve\") and her limits stay out. When she mentions a choice first and asks later (\"two hats, a red one and a yellow one ... Red or yellow?\"), lift the question, once. No two pieces share a word.",
  "Write each sentence short, warm and complete, so it makes sense on its own in a chat, and name its subject (\"I'll bring the cake.\", never \"Yes.\"). It says only the listener's answer: never her limit, her reasons or details she added after the question. Use only names, places and numbers she said, in her words (\"the fourteenth\", \"ten past nine\"), never as digits. Never write a time, a day or a number of your own: use @Say and @Names, and put no other time or day in a Slide's sentence.",
  "Each limit is one short clause in her own words (\"not before ten\"), never a reason and never a whole sentence.",
  "Give every ask its own $variable and declare it as null. When one end of a Fork leads to a second question she also asked, write the second as `name = $first == \"b\" ? Fork(...) : null` and put name in the list.",
  "Use Keep for a fact or instruction the listener will need later: where to go, what to bring, what it costs, when someone is coming. Use Gold only around a [laughs]. Skip both when there is nothing. A Keep is one short clause, twelve words at most, and never a story, a joke or news.",
  "If nothing in the note needs an answer, do not invent an ask. `root = Note([])` is a good answer.",
  "Write each piece as its own statement, strings in double quotes, and nothing but statements.",
];

// A made-up note, so the example can never teach an answer to a real one. Ids are looked up, not typed.
const EX = "Hi, it's me. [sighs] Did I lock the van? I did, yes. I've got two hats here, a red one and a yellow one. So can you pick up the cake? The round one. And what time can you get to Hobbs Bakery? Not before ten. Oh, and is Nell coming, or Ivo? I fell in the pond. [laughs] The whole pond. Excuse me, have you got these in a small? No? Fine. Will you be home for the parcel, or shall I send it next door? Bring your boots, the field's soaked. Can you call Rosa, oh no, she rang, forget that. Which day suits you for the vet? Not Monday. Ring me when you're free. Quick, red or yellow? Bye.".split(" ");
const find = (phrase: string) => {
  const p = phrase.split(" "), i = EX.findIndex((_, k) => p.every((w, j) => EX[k + j] === w));
  if (i < 0) throw Error("example: " + phrase);
  return i;
};
const at = (phrase: string) => { const i = find(phrase); return `[${i}, ${i + phrase.split(" ").length - 1}]`; };
const word = (phrase: string, k: number) => `[${find(phrase) + k}, ${find(phrase) + k}]`;
export const numbered = (list: ({ t: string } | string)[]) => list.map((w, i) => `${i}:${typeof w === "string" ? w : w.t}`).join(" ");
export const EXAMPLE_PROGRAM = `root = Note([cake, when, who, pond, home, parcel, boots, vet, ring, hat])
cake = Fork(${at("can you pick up the cake?")}, $cake, "I'll pick up the cake.", "I can't get the cake, sorry.")
when = Slide(${at("what time can you get to Hobbs Bakery?")}, $when, "time", "I'll be at Hobbs Bakery at " + @Say($when) + ".", [${at("Not before ten.")}], ${at("Hobbs Bakery?")})
who = Beads(${at("is Nell coming, or Ivo?")}, $who, [${at("Nell")}, ${at("Ivo?")}], @Names($who, "is", "are") + " coming.", "Nell and Ivo can't come.")
pond = Gold(${at("I fell in the pond. [laughs]")})
home = Fork(${at("Will you be home for the parcel,")}, $home, "I'll be home for the parcel.", "I won't be home for the parcel.")
parcel = $home == "b" ? Fork(${at("shall I send it next door?")}, $parcel, "Send the parcel next door.", "Please don't send the parcel next door.") : null
boots = Keep(${at("Bring your boots,")})
vet = Slide(${at("Which day suits you for the vet?")}, $vet, "day", @Say($vet) + " suits me for the vet.", [${at("Not Monday.")}])
ring = Fork(${at("Ring me when you're free.")}, $ring, "I'll ring you when I'm free.", "I can't ring for a while, sorry.")
hat = Fork(${at("red or yellow?")}, $hat, "The red hat, please.", "The yellow hat, please.", ${word("red or yellow?", 0)}, ${word("red or yellow?", 2)})
$cake = null
$when = null
$who = null
$home = null
$parcel = null
$vet = null
$ring = null
$hat = null`;
export const EXAMPLE = `Input:\n${numbered(EX)}\n\nOutput:\n${EXAMPLE_PROGRAM}`;
export const EXAMPLE_WORDS = EX;

export const systemPrompt = () => generateSystemPrompt({
  library: spec,
  promptOptions: { preamble: "You listen to one voice note and write the screen that answers it, in openui-lang. Your ENTIRE response must be valid openui-lang code.", additionalRules: RULES, examples: [EXAMPLE] },
});
