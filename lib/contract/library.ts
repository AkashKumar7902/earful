// Earful's OpenUI library. No React here: the server, the checks and the scripts use it as it is,
// and the app passes its renderers in: makeLibrary({ Fork: ForkView, ... }). What the model is told is in prompt.ts,
// which only the server loads.
// Ported from design/contract/library.mjs. Never reorder a component's props: stored programs are positional.
import { z } from "zod";
import { createLibrary, createParser, defineComponent, defineFunction, markReactive, tagSchemaId } from "@openuidev/lang-core";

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
