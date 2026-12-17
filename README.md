# Earful

Someone sent you a long voice note. Earful lifts out the few seconds that need something from you, in their own voice, and you answer each with a thumb.

## Run it

```sh
npm install                                      # ffmpeg-static downloads its binary here
ln -s <folder with the keys>/.env .env.local     # THESYS_API_KEY, MONID_API_KEY
npm run dev                                      # then open /lab
```

`/lab` is a bare page that drives the data layer; the finished interface replaces it. `npm run types` is the type check.

## Samples

`public/samples/<id>/` holds the exact note the page loads (`note.json`) and its sounds. They are built by one script from the sources listed in `scripts/samples.json`:

```sh
npm run sample                                          # rebuild all
npm run sample -- mum ~/recordings/mum.m4a --name Mum   # a real recording: heard and written once, kept in recordings/mum/
npm run sample -- mum <folder> --hours maps.json        # a folder with note.m4a, stt.json, program.openui; a saved place answer
```

## Server

| Route | Does |
|---|---|
| `POST /api/note` | Body: the sound, raw, at most 4 MB and 5:00. Answer: one JSON object per line: `sound`, `line`, `heard`, `screen`, `hours`, `plain`, `end` (types in `lib/contract/types.ts`). |
| `POST /api/share` | For the iPhone Shortcut: a form field `file` (or the raw body). Parks the sound in Monid's file store and answers `{ "url": "https://<host>/?shared=<id>" }`. |
| `GET /api/share/:id` | Hands the parked sound over once and removes it. |

The Shortcut: Show in Share Sheet (Media, Files) · Get Contents of URL, POST, Request Body Form, a File field `file` = Shortcut Input · Get Dictionary Value `url` · Open URLs.

Hearing is ElevenLabs Scribe through Monid; the screen is written by the free Gemini model through Thesys, then checked by code (`lib/contract/check.ts`). When the day's free calls are spent, a note stays a plain bubble that plays.

## Understanding

`eval/notes.json` holds labelled test notes, `eval/score.ts` scores them (`guards` and `score` are free; `run` makes real model calls, capped at 16 in `eval/runs/log.jsonl`), and `eval/earlier.ts` replays earlier notes and stored programs for free. Results: `docs/understanding.md`.

## Limits worth knowing

- The ten notes a day per visitor are counted in memory, so on Vercel each running instance counts on its own.
- A place's hours are looked up near where the visitor's connection comes from (Vercel's `x-vercel-ip-*` headers). Running locally there is no such area, so no lookup.
- Monid removes a sound as soon as it has been heard, but its CDN keeps serving a link it already served until the link expires, an hour at most. Parked shares older than an hour are swept when the server next runs.
