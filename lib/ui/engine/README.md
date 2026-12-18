# The engine

Plain ES modules, loaded by the page only in the browser (`app/earful.tsx` imports `../draw/draw.js`, which makes the engine). `../draw/` draws; the engine decides everything else: where her line lies, where it is at any moment of the pull, what a touch means, what she says and when, and every number. What a note asks and its answers are OpenUI's (see "OpenUI" below).

| File | Gives |
|---|---|
| `engine.js` | `createEngine()`: notes, both state machines (CONTRACT 5), the pull, every touch and key, `sync`, `restore`, `bridge` |
| `line.js` | `layout()`, `controls()`, `shelfLayout()`: all geometry. Per note `line.frame(pose)`: her line as typed arrays (a pose may add `squash`, a rect the whole frame is folded into at `thin` times its weight, and `shown`, the second from which a line never pulled is laid along its band); `trace()` to outline a run |
| `gestures.js` | `Hand` (slop, `lead`, `tapped`), `Fork`, `Slide`, `Beads`, `Carry` (her words, a Keep), `Toss` (throw away), `Hold`, `Press` |
| `voice.js` | Her voice, her room, tick, thud, pluck. `../draw/sounds.js` replaces the three made sounds |
| `letters.js` | `read`, `pair`, `fly`: the same letters from the end you chose to the page, as one body |
| `motion.js` | `Clock`, `Spring` (exact, any dt), `Glide`, `Run`, `rubber`, the spring presets |

Numbers, walls and `say` come from the app's own `lib/contract` (`check.ts`, `library.ts`), the same code the server checks with.

## Plugging in

```js
const engine = createEngine({ safe, measure, where, reduced, bring });
engine.time.draw(paint);   // once per frame while anything moves, and after every change
engine.attach(stage);      // pointer, cursor, keys, resize, file drop: never add your own handlers on the stage
engine.sync(notes);        // the notebook's notes, after every change it makes
engine.restore(where);     // once: where the visitor was
```

- `safe()` gives `{ safeTop, safeBottom }`.
- `measure(piece, width, wide, note)` gives the height her words need, so the band of colour is exactly as tall as what stands in it.
- `where()` gives `{ send, rows, name, reply }`: the rects of Send, of the reply's rows and of her name as last drawn (the engine sends touches to them), and `reply { bottom, edge, send }`: where the reply ends, how far the band's torn edge stands above its own line, and the room Send takes. The band is kept clear of it (`retuck`).
- `bring(blob, source)`: a held, picked or dropped sound goes to the notebook, which resolves to the new note's id.
- `reduced`: no motion of its own. The pour, sway, ring, wave and flight are skipped, every spring is 150 ms with no bounce, a throw and the fold are cuts. The thumb still moves what it holds.

**The layout** (`layout(w, h)`). Beside the rects: `wide` (760 px or more), `Z` (the one scale of a wide window, 1 on a phone), `second` (px of line for a second of her: 18 Z, less only in a window too low to hold her), `num` (the number's size), `roomy` (wide and at least 760 px tall: the band's own rows and heights; otherwise the phone's). Nothing reads a length of her line from anywhere else.

**The line.** `f.runs[i]` has `from`, `to`, `kind` (`PALE`, `BRIGHT`, `GOLD`, `KEEP`), `part` (`page`, `cord`, `kept`, `ask`), `piece`, `lit`. An `ask` run is a stretch that needs something, wherever it is now: on the page, left behind by the tear, or in its row of the queue.

**The pose** (`engine.pose`): `pour`, `bubble`, `field` (the open note's sheet on its way to its band and back), `kind` (what that band shows: `"slip"` unheard, `"line"` heard), `slot` (its band on the shelf), `lights`, `cord`, `sway`, `t` (the pull), `bead`, `hold`, `ring`, `wave`, `seconds`, `clock`, `second`, `talking`, `asks` (each `grow`, `open`, `home`, `y` its row, `x`, `fall` 0 on the page to 1 in its row, `tuck` 1 when it waits as its mark on the kept line because the band has no room, `left` the tear has passed), `queue` (rects of what waits and is not open), `gold` and `glow` per laugh, `send { show, clear }`, `after` (sent, her laugh playing), `row`, `fold01`, `toss`, `name`, `empty` (the hole on the shelf: `press`, `held`, and while it listens `level`, `time`, `trace` [t, level, ...]), `ghost` (a note just thrown).

**An open piece** (`engine.panels`): `q.piece`, `q.k` (0..1 in), `q.open { top, bottom, words, control }`, `q.controls`, `q.word` (the last of her words said), `q.last` (the last she will say: the question's, or her limit's when she says it in the same breath), `q.hand.v`, `q.carry.v`, `q.out`.

| Piece | `q.hand.v` |
|---|---|
| Fork | `a`, `b` (how flooded each end is), `x`, `y` (where the flood starts), `end` |
| Slide | `x`, `y`, `lift` (1 parked over the rail's end), `press`, `value`, `stops[]`, `walls[]` with `x`, `rest`, `dir`, `hit`, `text`, `by` |
| Beads | `beads[]` with `x`, `y`, `at` (-1..1), `place`, `press`, `left`, `right`; `all` |

**Events** (`engine.on(type, fn)`): `open`, `lit`, `land`, `pluck`, `show`, `shows`, `tick`, `thud`, `wall`, `answer` (with `sentence`, `before`, `panel`), `grow`, `keep`, `aside`, `back`, `laugh`, `sent`, `shelf`, `note`, `thrown`, `untoss`, `arrive`, `stage`, `unland`, `unback`, `named`, `gone`, `change`.

## Rules of the hand

- A press becomes a slide past 12 px, or past 6 px at 300 px/s. A press that rolled under 12 px and lifted within 350 ms is a tap.
- A tap pulls only on the washer (its radius and 27 px). A drag may start anywhere under it, and a low start is geared so the whole pull stays in reach.
- Untouched, the loose end tries the pull itself once it has dropped, and once more after 6 s (`Nudge`): the pull's own value goes to 0.085 and back, twice. A touch takes over at any frame.
- Her name and the turned corner of the sheet (48 px) go back to the shelf.
- A phone on its side (coarse pointer, landscape, under 520 px tall): the stage keeps its upright layout and is turned with the phone; touches and the flying letters are mapped back (`attach`, `letters.read`).
- A piece takes no touch for its first 500 ms, nor before she has begun to ask it. A tap commits the Slide only within 28 px of its rail.
- A throw needs 200 px or a flick over 1400 px/s. Its place stays open 6 s and a touch there brings it back. Cmd-Z does the same.
- On a phone a touch that starts in the outer 24 px is read as starting just inside.

## Keys

Space pulls and pushes back. Arrows choose, Enter commits, Enter with nothing open sends, Backspace puts the open piece back, Up and Down or Tab move between questions, `r` replays her, Escape goes to the shelf, Cmd-Z undoes a throw or a put-back.

## OpenUI

Each ready note's program is rendered by OpenUI's Renderer with Earful's library (`lib/client/screen.tsx`). Its components draw nothing: each puts a holder `{ var, value, sentence, set }` in `engine.bridge` under its note and piece. So a piece stands on the page only while the Renderer renders it (a branch such as `$home == "b" ? Fork(...) : null` comes and goes by OpenUI's own evaluation), `note.answers` is a mirror of OpenUI's `$variables`, an answer goes back through `holder.set` (the Renderer evaluates again before it returns), and the sentence in a row is the one the Renderer worded with `@Say` or `@Names`. Before an answer is made, the sentence under the thumb is looked up in `piece.sentences`, which the check worded with the same evaluator and the same function (`sentenceFrom`).

## Events the page keeps

`back`, `unback`, `keep`, `sent`, `named` and `gone` (a thrown note's six seconds are up) go to the notebook; `*` writes where the visitor is (`app/earful.tsx`). Answers are kept by OpenUI's `onStateUpdate`.
