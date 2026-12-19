# Earful

Someone sent you a long voice note: Earful lifts out the few seconds that need something from you, in their own voice, and you answer each with a thumb.

Try it on a phone: **[earful-roan.vercel.app](https://earful-roan.vercel.app)**. Watch the minute: **[youtu.be/wR1eWfBFmWc](https://youtu.be/wR1eWfBFmWc)**.

<p align="center"><img src="docs/earful.gif" width="360" alt="Mum's 4:00 voice note on a phone. One pull brings it down to the four questions she asks, and four answers become one reply."></p>

## What it is

You bring a voice note: hold the empty bubble and talk, pick or drop a file, or send it from WhatsApp through an iPhone Shortcut.
Her voice lies on the page as one line; the bright stretches are the moments she is waiting for you. Under it the tear is already started, with her first question showing.
One pull finishes it: her time falls away and the number counts her questions instead, 4 for Mum, one fewer with each answer. Each question plays in her voice with its answers ready under your thumb.
Your answers build one reply in her order, and when everything is answered Send hands it to the share sheet (on a laptop, copies it); her laughs and what to remember stay on her line.

## How OpenUI does the work

Earful's screen is an OpenUI Lang program. The model writes one program per note, once, and from then on everything you do is OpenUI state and evaluation, with no further model call.

**The library** (`lib/contract/library.ts`) has a root, `Note`, and five pieces:

| Piece | For |
|---|---|
| `Fork` | an ask with two answers: yes or no, this or that, as two slips one above the other |
| `Slide` | an ask for a time or a day: a strip of tags, with her limits (and a place's hours) as its ends |
| `Beads` | an ask about which people are coming: a ticket to tear off for each name, and one pull for the rest not coming |
| `Keep` | something to remember, nothing to answer: it drops onto her line by itself |
| `Gold` | a moment she laughs |

Her words are never text in the program. They are spans of word ids (`[36, 39]`) into what was heard, so what you see and hear of her is exactly what she said. The library also has two functions, `@Say` and `@Names`, and they are the only way a time, a day or a name gets into one of your sentences. OpenUI's `generateSystemPrompt` turns the library into the model's instructions, with Earful's rules and a made-up example added (`lib/contract/prompt.ts`). The prompt stays on the server.

**A real program.** This is what the model wrote for Keith, the landlord, a 37-second note:

```
root = Note([day, home, key_option, boiler_info, cost_info])
day = Slide([36, 39], $day, "day", @Say($day) + " suits me.", [[32, 34]])
home = Fork([41, 44], $home, "I'll be in.", "I'll be out.")
key_option = $home == "b" ? Fork([48, 66], $key_option, "Please let him in yourself.", "I'll leave my key next door with Brenda.") : null
boiler_info = Keep([10, 13])
cost_info = Keep([68, 72])
$day = null
$home = null
$key_option = null
```

`[36, 39]` is "which day suits you?" and `[32, 34]` is "not before Wednesday.", which is where the strip of days begins. `[41, 44]` is "will you be in?". `[48, 66]` is "shall I let him in myself, or will you leave your key next door with Brenda at number twelve?". The two Keeps are "It's due its service." and "forty-five pounds, and it's paid."

- **State.** Every ask has its own `$variable`, declared `null`. Your answer is that variable: the piece reads it with `useStateField` and your thumb sets it. `onStateUpdate` keeps the answers in the browser (IndexedDB), and they come back as `initialState` after a reload.
- **Branches.** `key_option` exists only while `$home == "b"`. Say you'll be out and his second question grows on the page; change your mind and it goes. OpenUI's own evaluation decides, not code of ours.
- **Functions.** `@Say($day)` turns `"friday"` into "Friday" and `"16:00"` into "four". In Mum's note, `"I'll be at Tong on Saturday at " + @Say($when) + "."` with half past four chosen becomes "I'll be at Tong on Saturday at half past four." `@Names($who, "is", "are")` gives "Nell's coming."
- **Rendering.** `lib/client/screen.tsx` hands each note's program to OpenUI's `Renderer` with the library. Its components draw nothing. Each one puts a holder for its piece (its variable, its value, its evaluated sentence) on a bridge, and a canvas engine (`lib/ui/`) draws the piece and takes the touch. So a piece stands on the page only while the Renderer renders it, and the sentence in your reply is the one the Renderer worded.

**The guards** (`lib/contract/check.ts`). The model is not trusted with anything that matters. Before a program reaches the page, code parses it with OpenUI's parser and evaluates it with OpenUI's evaluator for every branch, then:

- every span must point at real words, and every ask needs its own `$variable`;
- a question she answers herself, takes back ("forget that"), says to someone with her, or tells inside a story is dropped;
- a sentence may only use names, places and numbers she said, a Slide's sentence must carry `@Say` and no time or day of its own, and a Fork's two ends must differ;
- her limits are read into walls by code, a choice between three things is not a Fork, a Keep over twelve words is dropped, a Gold needs a laugh, and no two asks share a word;
- the number on screen is counted by code, never by the model.

The model gets two tries at most: a refused program goes back once with the reasons, or a second try starts beside the first after 8 s. If neither passes, the note stays a plain bubble that plays. On sixteen test notes, one call each, 14 screens passed on the first try, 20 of 23 asks were found and none of 26 decoys was lifted; the full results and the weak spots are in [docs/understanding.md](docs/understanding.md).

## How Monid does the hearing and the place hours

Every outside call except the model goes through one Monid key, as `POST https://api.monid.ai/v1/run` with a provider, an endpoint and a `maxCost`, followed at `/v1/runs/{id}` until it ends (`lib/server/monid.ts`).

| Job | Monid run | Cost, from the bill |
|---|---|---|
| Park the sound for hearing | `sfs` `/put` (an upload slot, asked for as the request starts), `/cat` (a link), `/rm`, `/ls` | free |
| Hear it | `elevenlabs` `/v1/speech-to-text` with `tag_audio_events: true` | $0.22 an hour of audio |
| A place's hours | `litescrape` `/google/maps` | $0.00015 a lookup |

Scribe returns every word with its start and end time, and her laughs and sighs as timed events. That is what lets Earful cut her own voice to the word and find the laughs. The sound is removed from Monid's store as soon as it has been heard, and `maxCost` is sized to the note's length, so a run cannot cost more than that note should.

When a time question names a place ("what time can you get here?" while she is at Tong Garden Centre), the server asks Google Maps through Monid for that place near the visitor, on the day she means. If the listings whose names hold her words agree on that day's hours, the opening and closing times stand on the rail as a second wall, beside hers.

**A 4:37 note.** The hearing bills are exact to the second: 37 s cost $0.002261, 1:58 cost $0.007211 and Mum's 4:03 cost $0.01485, all $0.22 an hour. A 4:37 note is 277 s, so $0.0169 to hear, plus $0.00015 if it names a place: under two cents. The file store is free and the model is a free one. Hearing takes 4 to 7 s, writing the screen 2 to 4 s, and her voice plays from the first tap while it happens.

## Run it

Node 24 or later. Two keys in `.env.local`, which git ignores:

```sh
THESYS_API_KEY=...   # the model (google/gemini-3.6-flash-free through Thesys)
MONID_API_KEY=...    # hearing, the file store, the place's hours
```

```sh
npm install     # ffmpeg-static downloads its binary here
npm run dev     # then open http://localhost:3000
npm run types   # the type check
npm run build && npm start
```

**The day's spend has a hard cap in Monid.** A note is heard only while the Monid workspace has an active budget by the hour or the day with room left for it (`lib/server/budget.ts`). Monid holds every run's `maxCost` against that budget and blocks a run that would pass it, on every running instance at once, so a day can never cost more than its limit. With no active budget every note you bring stays a plain bubble. Turn it on once, in Monid's dashboard or with a key that holds `controls:update`:

```sh
curl -s https://api.monid.ai/v1/controls/workspace/budgets -H "authorization: Bearer $KEY"     # its budgetControlId
curl -s -X PATCH https://api.monid.ai/v1/controls/workspace/budgets/<budgetControlId> \
  -H "authorization: Bearer $KEY" -H "content-type: application/json" -d '{"limitAmount": 0.5, "status": "ACTIVE"}'
```

$0.50 a day is about 25 five-minute notes, or about 80 of a minute and a half. The key the app runs with must be able to read budgets (`controls:read`).

The three sample notes open with no keys: their screens were written when they were first heard and are saved in `public/samples/`. Without keys, a note you bring plays as a plain bubble.

`npm run sample -- <id> <recording> --name <Name>` adds a real recording as a sample: heard through Monid and written once, with what came back kept in `recordings/<id>/` so a rebuild never pays twice. `/lab`, in development only, shows the data layer bare. Set `EARFUL_KEEP` to a folder to save every paid answer while developing; unset, nothing is written.

| Route | Does |
|---|---|
| `POST /api/note` | The sound, raw, at most 4 MB and 5:00. Answers one JSON object per line as each part is ready: `sound`, `line`, `heard`, `screen`, `hours`, `plain`, `end` (`lib/contract/types.ts`) |
| `POST /api/share` | For the iPhone Shortcut: a form field `file`. Parks the sound and answers `{ "url": "https://<host>/?shared=<id>" }` |
| `GET /api/share/:id` | Hands the parked sound over once and removes it |

The Shortcut: Show in Share Sheet (Media, Files), then Get Contents of URL (POST, Request Body Form, a File field `file` set to Shortcut Input), Get Dictionary Value `url`, Open URLs.

Her voice goes to ElevenLabs (through Monid) to be heard, and the words she said go to Thesys and the model to be written; the server keeps nothing, and your notes and answers stay in your browser.

The three voices on the page, Mum, Keith and Grandad, are invented scripts read by a synthetic voice.

## What is not finished

- Every test note so far is written text or a synthetic voice. No real person's voice note has been through it yet.
- On a real iPhone, Safari plays her voice, and Send opens the share sheet with the reply. The Shortcut that brings a WhatsApp note in, and her voice with the silent switch on, have not been checked yet. On Android there is no share target yet: pick or drop the file.
- A place's hours need to know roughly where the visitor is, which comes from Vercel's location headers. Run locally there is no lookup. Mum's sample carries one saved answer for Tong Garden Centre, so her strip of times stops where the place shuts.
- A choice between three things has no piece, so it is left out. A second note from the same person does not yet change the first one's screen.
- Ten heard notes a day per visitor (and thirty sent) are counted in memory, so on Vercel each running instance counts on its own. The day as a whole is held by the Monid budget.
- Monid's CDN keeps serving a link it already served until the link expires, an hour at most, even after the sound is removed.
