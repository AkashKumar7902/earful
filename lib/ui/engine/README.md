# The engine

Plain ES modules, loaded by the page only in the browser (`app/earful.tsx` imports `../draw/draw.js`, which makes the engine). `../draw/` draws; the engine decides everything else: where her line lies, where it is at any moment of the pull, what a touch means, what she says and when, and every number. What a note asks and its answers are OpenUI's (see "OpenUI" below).

| File | Gives |
|---|---|
| `engine.js` | `createEngine()`: notes, both state machines (CONTRACT 5), the pull, every touch and key, `sync`, `restore`, `bridge` |
| `line.js` | `layout()`, `controls()`, `shelfLayout()`: all geometry. Per note `line.frame(pose)`: her line as typed arrays (a pose may add `squash`, a rect the whole frame is folded into at `thin` times its weight, and `shown`, the second from which a line never pulled is laid along its band); `trace()` to outline a run |
| `gestures.js` | `Hand` (slop, `lead`, `tapped`), `Fork` (two stacked slips), `Slide` (a strip of tags), `Beads` (tear-off tickets), `Carry` (her words, a Keep), `Toss` (throw away), `Hold`, `Press` |
| `voice.js` | Her voice, her room, tick, thud, pluck. `../draw/sounds.js` replaces the three made sounds |
| `letters.js` | `read`, `pair`, `fly`: the same letters from the end you chose to the page, as one body |
| `motion.js` | `Clock`, `Spring` (exact, any dt), `Glide`, `Run`, `rubber`, the spring presets |

Numbers, walls and `say` come from the app's own `lib/contract` (`check.ts`, `library.ts`), the same code the server checks with.

## Plugging in

```js
const engine = createEngine({ safe, measure, tall, still, where, reduced, bring });
engine.time.draw(paint);   // once per frame while anything moves, and after every change
engine.attach(stage);      // pointer, cursor, keys, resize, file drop: never add your own handlers on the stage
engine.sync(notes);        // the notebook's notes, after every change it makes
engine.restore(where);     // once: where the visitor was
```

- `safe()` gives `{ safeTop, safeBottom }`.
- `measure(piece, width, wide, note)` gives the height her words need, so the band of colour is exactly as tall as what stands in it.
- `tall(text, width, wide)` gives the height one of your sentences takes, so a Fork's slips are as tall as their sentences need.
- `still()` says whether the band of colour has stopped moving as drawn. Her words for an open piece land only then, and she asks a tenth of a second later.
- `where()` gives `{ send, rows, kept, name, reply }`: the rects of Send, of the reply's rows, of the kept slips (each with its `id`) and of her name as last drawn (the engine sends touches to them), and `reply { bottom, edge }`: where the reply ends and how far the band's torn edge stands above its own line. The band is kept clear of it (`retuck`).
- `bring(blob, source)`: a held, picked or dropped sound goes to the notebook, which resolves to the new note's id.
- `reduced`: no motion of its own. The pour, sway, the loose ends' tries, ring and flight are skipped, every spring is 150 ms with no bounce, a throw and the fold are cuts. The thumb still moves what it holds.

**The layout** (`layout(w, h)`). It starts under the pile: while a sheet is open the sheets of up to two other people show 16 px (20 on a wide window) past its top edge, and the engine adds that to `safeTop`. Beside the rects: `wide` (760 px or more), `Z` (the one scale of a wide window, 1 on a phone), `second` (px of line for a second of her: 18 Z, less only in a window too low to hold her), `num` (the number's size), `roomy` (wide and at least 760 px tall: the band's own rows and heights; otherwise the phone's). Nothing reads a length of her line from anywhere else.

**The line.** `f.runs[i]` has `from`, `to`, `kind` (`PALE`, `BRIGHT`, `GOLD`, `KEEP`), `part` (`page`, `cord`, `kept`, `ask`), `piece`, `lit`. An `ask` run is a stretch that needs something, wherever it is now: on the page, left behind by the tear, or in its row of the queue.

**The pose** (`engine.pose`): `pour`, `bubble`, `field` (the open note's sheet on its way to its band and back; its top is under the pile), `pile` (how far the others' sheets show), `kind` (what that band shows: `"slip"` unheard, `"line"` heard), `slot` (its band on the shelf), `lights`, `cord`, `sway`, `t` (the tear as drawn: 0.07 at rest, once the loose end has dropped), `raw` (what the hand has done of it, 0 to 1), `dip { x, k }` (where the hanging sheet is held, and how much it still gives there), `bead`, `ring`, `seconds`, `clock`, `second`, `talking`, `asks` (each `grow`, `open`, `home`, `y` its row, `x`, `fall` 0 on the page to 1 in its row, `tuck` 1 when it waits as its mark on the kept line because the band has no room, `left` the tear has passed), `queue` (rects of what waits and is not open), `gold` and `glow` per laugh, `send { show, clear }`, `sendPress`, `sendAt` (where the thumb pressed it), `after` (sent, her laugh playing), `lift` (a kept slip under the thumb: `id`, `dx`, `dy`), `gone` (a kept slip just thrown), `row`, `fold01`, `toss`, `name`, `empty` (the hole on the shelf: `press`, `held`, and while it listens `level`, `time`, `trace` [t, level, ...]), `ghost` (a note just thrown).

**An open piece** (`engine.panels`): `q.piece`, `q.k` (0..1 in), `q.open { top, bottom, words, control }`, `q.controls`, `q.down` (when the band came to rest around it: her words land then), `q.word` (the last of her words said), `q.last` (the last she will say: the question's, or her limit's when she says it in the same breath), `q.hand.v`, `q.carry.v`, `q.fling` (a Keep thrown away), `q.out`.

| Piece | `q.hand.v` |
|---|---|
| Fork | `a`, `b` (how flooded each slip is), `x`, `y` (where the flood starts), `press`, `end` |
| Slide | `tags[]` with `value`, `says`, `x`, `y`, `w`, `h`, `first`, `last`, `flood`, `fx`, `fy`; `pick`, `thin`, `show`, `held`, `value`; `caps[]` (the strip's ends, as her words or a place's hour) with `side`, `by`, `text`, `at`, `n`, `rect`, `hit` |
| Beads | `tickets[]` with `name`, `x`, `y`, `w`, `h`, `up`, `lift`, `turn`, `press`, `left`, `right`; `pull`, `washer { x, y, top, press, on, r }`, `across[]`, `done` |

**Events** (`engine.on(type, fn)`): `open`, `lit`, `land`, `pluck`, `show`, `shows`, `tick`, `thud`, `wall`, `answer` (with `sentence`, `before`, `panel`), `grow`, `keep`, `unkeep`, `aside`, `back`, `laugh`, `sent`, `shelf`, `note`, `thrown`, `untoss`, `arrive`, `stage`, `unback`, `named`, `gone`, `change`.

## Rules of the hand

- A press becomes a slide past 12 px, or past 6 px at 300 px/s. A press that rolled under 12 px and lifted within 350 ms is a tap.
- The tear is already started: when the loose end has dropped, the sheet under her last row hangs 7% of the pull open, and a stretch the tear has passed stands in the opening. The number counts only what a hand has pulled.
- A tap pulls only on the washer (its radius and 27 px: 88 px across). A drag may start anywhere under it, and a low start is geared so the whole pull stays in reach.
- Untouched, the loose end tries the pull itself once it has dropped, and once more after 6 s (`Nudge`): the pull's own value goes to 0.085 and back, twice. A touch takes over at any frame.
- Once the tear has landed it stays landed. The seated washer gives up to 18 px under a thumb and stops dead; nothing pushes her line back over the reply. A note with an answer on it wakes landed.
- A note that asked nothing has no loose end, and nothing in it answers a pull. Its laughs turn to foil where they lie, and a Keep in it is kept as she finishes saying it.
- Her name, the turned corner of the sheet and the others' sheets above it go back to the shelf.
- A phone on its side (coarse pointer, landscape, under 520 px tall): the stage keeps its upright layout and is turned with the phone; touches and the flying letters are mapped back (`attach`, `letters.read`).
- A piece takes no touch for its first 500 ms, nor before she has begun to ask it. She asks once the band has stopped.
- A Slide's tag answers on the lift, a slide across moves the choice, a slide off cancels. A touch on the words under the strip is that end: she says it, and no tag is chosen.
- A ticket tapped tears off (coming) and stands above its own place, where a tap puts it back. The strip's washer, pulled one ticket's height or tapped, drops what is left (not coming). It tries itself once she has asked, and once more after 6 s. When the last ticket is torn off there is 0.7 s to take one back.
- A Keep is kept by itself 0.9 s after she has said it. A tap keeps it at once; let go 90 px away, or flicked, it is thrown and not kept. A kept slip pulled 56 px off her line is thrown too, and its stub on her line brings it back.
- Send stands only when everything is answered and nothing is open, and takes no touch for its first 500 ms.
- A throw needs 200 px or a flick over 1400 px/s. Its place stays open 6 s and a touch there brings it back. Cmd-Z does the same.
- On a phone a touch that starts in the outer 24 px is read as starting just inside.

## Keys

Space pulls, and pushes back a pull still under way; where there is nothing to pull she talks or stops. Arrows choose (a Fork: Up or Left, Down or Right; a Slide: Left and Right along the strip; the tickets: Left and Right choose one, Up tears it off, Down puts it back), Enter commits (the tickets: what is still on the strip is not coming), Enter with nothing open sends, Backspace puts the open piece back (a Keep: throws it), Tab moves between questions (Up and Down too when nothing is open), `r` replays her, Escape goes to the shelf, Cmd-Z undoes a throw or a put-back.

## OpenUI

Each ready note's program is rendered by OpenUI's Renderer with Earful's library (`lib/client/screen.tsx`). Its components draw nothing: each puts a holder `{ var, value, sentence, set }` in `engine.bridge` under its note and piece. So a piece stands on the page only while the Renderer renders it (a branch such as `$home == "b" ? Fork(...) : null` comes and goes by OpenUI's own evaluation), `note.answers` is a mirror of OpenUI's `$variables`, an answer goes back through `holder.set` (the Renderer evaluates again before it returns), and the sentence in a row is the one the Renderer worded with `@Say` or `@Names`. Before an answer is made, the sentence under the thumb is looked up in `piece.sentences`, which the check worded with the same evaluator and the same function (`sentenceFrom`).

## Events the page keeps

`back`, `unback`, `keep`, `unkeep`, `sent`, `named` and `gone` (a thrown note's six seconds are up) go to the notebook; `*` writes where the visitor is (`app/earful.tsx`). Answers are kept by OpenUI's `onStateUpdate`.
