# The engine

Plain ES modules, no build. Serve `v2/` and open `ui/final/`. `js/` draws; the engine decides everything else: where her line lies, where it is at any moment of the pull, what a touch means, what she says and when, and every number. The look is in `../../DESIGN.md`.

| File | Gives |
|---|---|
| `engine.js` | `createEngine()`: notes, both state machines (CONTRACT 5), the pull, every touch and key, `window.ear` |
| `line.js` | `layout()`, `controls()`, `shelfLayout()`: all geometry. Per note `line.frame(pose)`: her line as typed arrays; `trace()` to outline a run |
| `gestures.js` | `Hand` (slop, `lead`, `tapped`), `Fork`, `Slide`, `Beads`, `Carry` (her words, a Keep), `Toss` (throw away), `Hold`, `Press` |
| `voice.js` | Her voice, her room, tick, thud, pluck; `mute` for capture. `js/sounds.js` replaces the three made sounds |
| `letters.js` | `read`, `pair`, `fly`: the same letters from the end you chose to the page, as one body |
| `motion.js` | `Clock`, `Spring` (exact, any dt), `Glide`, `Run`, `rubber`, the spring presets |
| `check.js` | `seconds`, `clock`, `reply`, `lineFor`, `allowed`, `addHours`, `say`, copied word for word from `design/contract` |

## Plugging in

```js
const engine = await createEngine({ safe, measure, where, reduced });
engine.time.draw(paint);   // once per frame while anything moves, and after every change
engine.attach(stage);      // pointer, cursor, keys, resize, file drop: never add your own handlers on the stage
```

- `safe()` gives `{ safeTop, safeBottom }`.
- `measure(piece, width, wide, note)` gives the height her words need, so the band of colour is exactly as tall as what stands in it.
- `where()` gives `{ send, rows }`: the rects of Send and of the reply's rows as last drawn. The engine sends touches to them.
- `reduced`: no motion of its own. The pour, sway, ring, wave and flight are skipped, every spring is 150 ms with no bounce, a throw and the fold are cuts. The thumb still moves what it holds.

**The line.** `f.runs[i]` has `from`, `to`, `kind` (`PALE`, `BRIGHT`, `GOLD`, `KEEP`), `part` (`page`, `cord`, `kept`, `ask`), `piece`, `lit`. An `ask` run is a stretch that needs something, wherever it is now: on the page, left behind by the tear, or in its row of the queue.

**The pose** (`engine.pose`): `pour`, `bubble`, `bubbleRect`, `field`, `lights`, `cord`, `sway`, `t` (the pull), `bead`, `hold`, `ring`, `wave`, `seconds`, `clock`, `second`, `talking`, `asks` (each `grow`, `open`, `home`, `y` its row, `x`, `fall` 0 on the page to 1 in its row, `left` the tear has passed), `queue` (rects of what waits and is not open), `gold` and `glow` per laugh, `send { show, clear }`, `after` (sent, her laugh playing), `row`, `fold01`, `toss`, `name`, `empty`, `ghost` (a note just thrown).

**An open piece** (`engine.panels`): `q.piece`, `q.k` (0..1 in), `q.open { top, bottom, words, control }`, `q.controls`, `q.word` (the last of her words said), `q.hand.v`, `q.carry.v`, `q.out`.

| Piece | `q.hand.v` |
|---|---|
| Fork | `a`, `b` (how flooded each end is), `x`, `y` (where the flood starts), `end` |
| Slide | `x`, `y`, `lift` (1 parked over the rail's end), `press`, `value`, `stops[]`, `walls[]` with `x`, `rest`, `dir`, `hit`, `text`, `by` |
| Beads | `beads[]` with `x`, `y`, `at` (-1..1), `place`, `press`, `left`, `right`; `all` |

**Events** (`engine.on(type, fn)`): `open`, `lit`, `land`, `pluck`, `show`, `shows`, `tick`, `thud`, `wall`, `answer` (with `sentence`, `before`, `panel`), `grow`, `keep`, `aside`, `back`, `laugh`, `sent`, `shelf`, `note`, `thrown`, `untoss`, `arrive`, `stage`, `save`, `change`.

## Rules of the hand

- A press becomes a slide past 12 px, or past 6 px at 300 px/s. A press that rolled under 12 px and lifted within 350 ms is a tap.
- A tap pulls only on the washer (44 px). A drag may start anywhere under it, and a low start is geared so the whole pull stays in reach.
- A piece takes no touch for its first 500 ms, nor before she has begun to ask it. A tap commits the Slide only within 28 px of its rail.
- A throw needs 200 px or a flick over 1400 px/s. Its place stays open 6 s and a touch there brings it back. Cmd-Z does the same.
- On a phone a touch that starts in the outer 24 px is read as starting just inside.

## Keys

Space pulls and pushes back. Arrows choose, Enter commits, Enter with nothing open sends, Backspace puts the open piece back, Up and Down or Tab move between questions, `r` replays her, Escape goes to the shelf, Cmd-Z undoes a throw or a put-back.

## window.ear and the rig

`await ear.goto("piece:bench:thumb")` puts the page anywhere with the clock stopped and sound muted. Names: `bubble`, `pour:<ms>`, `lit`, `pull:<t>`, `landed`, `piece:<id>[:thumb|:travel|:answered]`, `wall`, `place`, `branch`, `held`, `plucked`, `waved`, `given`, `back`, `ready`, `sent`, `shelf`, `thrown`, `nameless`, `named`, `lit:<note>`, `landed:<note>`, `ready:<note>`, `film`, `film2`, `film3`.

```
node ui/final/rig/shoot.mjs final ui/shots/final [--only stills,sheets,film,frames] [--sizes phone,laptop] [--films film,film2,film3] [--states a,b] [--calm]
```

It serves `v2/` on port 5350 and writes `phone/` (390x844 at 3x) and `laptop/` (1440x900 at 2x) stills, a sheet per flow, three films at 60 fps with her real sound rebuilt from `ear.log`, and `frames.txt` (the pull by a real pointer, CPU at 1x and 4x). The `place` state feeds hours that are not in `note.json` yet (`PLACE` in `engine.js`), only so the second wall can be seen.
