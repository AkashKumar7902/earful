// What the model is told: the rules, a worked example and the system prompt. Server only: it is not part of the page.
// Split from library.ts so the prompt never ships to the browser.
import { generateSystemPrompt } from "@openuidev/lang-core";
import { spec } from "./library.ts";

export const MODEL = "google/gemini-3.6-flash-free";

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
