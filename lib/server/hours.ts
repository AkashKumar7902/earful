// A place's hours on the day she means, for the second wall on a Slide. Litescrape's Google Maps through Monid
// ($0.00015 a call, the cheapest maps endpoint that returns opening hours by day).
//
// The area: she says "Hazelwood", not where it is. The search is centred on where the visitor's connection comes
// from (Vercel's x-vercel-ip-latitude/longitude/country headers, free and with no prompt) and asks for the kind of
// place she called it ("the garden centre"). A result only counts when its name holds every word she said and it is
// within 150 km of that centre; if two such places disagree about the hours, there is no wall. No area, no lookup.
import { dollars, run } from "./monid.ts";
import { DAYS } from "../contract/check.ts";
import type { Hours, Word } from "../contract/types.ts";

export type Area = { lat: number; lon: number; country: string | null };
export function areaOf(headers: Headers): Area | null {
  const lat = Number(headers.get("x-vercel-ip-latitude")), lon = Number(headers.get("x-vercel-ip-longitude"));
  if (!headers.get("x-vercel-ip-latitude") || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon, country: headers.get("x-vercel-ip-country")?.toLowerCase() ?? null };
}

// The kinds of place a voice note names, longest first so "garden centre" beats "centre".
const KINDS = ["garden centre", "garden center", "post office", "leisure centre", "health centre", "shopping centre", "farm shop", "supermarket", "restaurant", "pharmacy", "chemist", "surgery", "dentist", "library", "station", "bakery", "butcher", "hairdresser", "salon", "cinema", "theatre", "museum", "garage", "market", "church", "school", "hospital", "hotel", "café", "cafe", "pub", "shop", "gym", "pool", "bank", "park"];
const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9é' ]/g, "");
// The kind of place she says she is at or going to ("I'm at the garden centre"), else the kind she says nearest the
// place's name, anywhere in the note; none when the name already says it ("Hobbs Bakery").
export function kindNear(words: Word[], place: { text: string; from: number }) {
  const named = plain(place.text);
  if (KINDS.some((k) => named.includes(k))) return null;
  let best: { kind: string; score: number } | null = null;
  for (let i = 0; i < words.length; i++) for (const k of KINDS) {
    const n = k.split(" ").length, run = plain(words.slice(i, i + n).map((w) => w.t).join(" "));
    if (run !== k && run !== k + "s") continue;
    const before = plain(words.slice(Math.max(0, i - 2), i).map((w) => w.t).join(" "));
    const score = Math.abs(i - place.from) - (/\b(at|to)( the)?$/.test(before) ? 10_000 : 0);
    if (!best || score < best.score) best = { kind: k, score };
    break;
  }
  return best?.kind ?? null;
}

type Listing = { title?: string; gps_coordinates?: { latitude: number; longitude: number }; hours?: Record<string, string>[]; operating_hours?: Record<string, string> };
export type Maps = { place_results?: Listing; local_results?: Listing[] };

const km = (a: Area, g?: { latitude: number; longitude: number }) => {
  if (!g) return Infinity;
  const r = Math.PI / 180, x = (g.longitude - a.lon) * r * Math.cos(((g.latitude + a.lat) / 2) * r), y = (g.latitude - a.lat) * r;
  return Math.hypot(x, y) * 6371;
};
// "9 am–5:30 pm", "9–11 am, 2–5 pm", "Closed", "Open 24 hours" -> opens and closes as "HH:MM", or null
export function readHours(text: string): { opens: string; closes: string } | null {
  const t = text.replace(/[\u202f\u00a0]/g, " ").replace(/[–—-]/g, "-").toLowerCase().trim();
  if (/closed|24 hours/.test(t)) return null;
  const times = [...t.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/g)].map((m) => ({ h: +m[1], m: +(m[2] ?? 0), half: m[3] as "am" | "pm" | undefined }));
  if (times.length < 2) return null;
  // a start without am/pm takes the next time's ("9-11 am")
  for (let i = times.length - 2; i >= 0; i--) if (!times[i].half) times[i].half = times[i + 1].half;
  const hm = ({ h, m, half }: { h: number; m: number; half?: string }) => {
    const hh = (h % 12) + (half === "pm" ? 12 : 0);
    return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };
  return { opens: hm(times[0]), closes: hm(times.at(-1)!) };
}
const dayText = (l: Listing, day: string) =>
  l.hours?.map((o) => o[day]).find(Boolean) ?? l.operating_hours?.[day] ?? null;

// Which listing is the place she means, and its hours on that day. `area` null skips the distance test (samples).
export function pick(out: Maps | undefined, piece: string, place: string, day: string, area: Area | null): { hours: Hours | null; found: number } {
  const want = plain(place).split(" ").filter((w) => w && w !== "the");
  const all = [out?.place_results, ...(out?.local_results ?? [])].filter((l): l is Listing => !!l?.title);
  const fits = all.filter((l) => want.every((w) => plain(l.title!).split(" ").includes(w)) && (!area || km(area, l.gps_coordinates) <= 150));
  const read = fits.map((l) => ({ name: l.title!, text: dayText(l, day) })).filter((x) => x.text).map((x) => ({ name: x.name, h: readHours(x.text!) }));
  if (!read.length || new Set(read.map((x) => JSON.stringify(x.h))).size > 1 || !read[0].h) return { hours: null, found: fits.length };
  return { hours: { piece, name: read[0].name, day, opens: read[0].h.opens, closes: read[0].h.closes }, found: fits.length };
}

export async function hoursFor(piece: string, place: string, kind: string | null, day: string, area: Area, signal?: AbortSignal) {
  if (!DAYS.includes(day)) return null;
  const r = await run<Maps>("litescrape", "/google/maps", {
    queryParams: { q: kind ? `${place} ${kind}` : place, type: "search", lat: area.lat, lon: area.lon, m: 60000, hl: "en", ...(area.country ? { gl: area.country } : {}) },
  }, { maxCost: 0.001, signal, timeout: 40_000 });
  return { ...pick(r.output, piece, place, day, area), cost: dollars(r), ms: r.ms };
}
