// Hearing: ElevenLabs Scribe through Monid. Every word and every laugh, timed. Server only.
import { dollars, run } from "./monid.ts";
import type { Word } from "../contract/types.ts";

const PER_HOUR = 0.22; // dollars per hour of audio, base rate, no add-ons

type Scribe = { words: { text: string; start: number; end: number; type: "word" | "spacing" | "audio_event" }[]; audio_duration_secs?: number };

const minutesOf = (duration: number) => Math.max(0.1, Math.ceil((duration / 60) * 10) / 10);
// the most hearing a note of this length can cost: Monid's hold, sized to the real note
export const capFor = (duration: number) => Math.ceil(((minutesOf(duration) / 60) * PER_HOUR) * 1.1 * 1e6) / 1e6;

export async function hear(audioUrl: string, duration: number, signal?: AbortSignal) {
  const minutes = minutesOf(duration), maxCost = capFor(duration);
  const r = await run<Scribe>("elevenlabs", "/v1/speech-to-text", { body: { audio_url: audioUrl, expected_duration_minutes: minutes, tag_audio_events: true } }, { maxCost, signal, timeout: 90_000 });
  const words: Word[] = (r.output?.words ?? []).filter((w) => w.type !== "spacing")
    .map((w) => ({ t: w.text, a: w.start, b: w.end, kind: w.type === "audio_event" ? "sound" : "word" }));
  return { words, cost: dollars(r), ms: r.ms };
}
