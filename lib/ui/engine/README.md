# The engine

Plain ES modules, loaded by the page only in the browser (`app/earful.tsx` imports `../draw/draw.js`, which makes the engine). `../draw/` draws; the engine decides everything else: where her line lies, where it is at any moment of the pull, what a touch means, what she says and when, and every number. What a note asks and its answers are OpenUI's (see "OpenUI" below).

| File | Gives |
|---|---|
| `engine.js` | `createEngine()`: notes, both state machines (CONTRACT 5), the pull, every touch and key, `sync`, `restore`, `bridge` |
| `line.js` | `layout()`, `controls()`, `shelfLayout()`: all geometry. Per note `line.frame(pose)`: her line as typed arrays (a pose may add `squash`, a rect the whole frame is folded into at `thin` times its weight, and `shown`, the second from which a line never pulled is laid along its band); `trace()` to outline a run |
| `gestures.js` | `Hand` (slop, `lead`, `tapped`), `Fork` (two stacked slips), `Slide` (a strip of tags), `Beads` (tear-off tickets), `Carry` (her words, a Keep), `Toss` (throw away), `Hold`, `Press` |
| `voice.js` | Her voice, her room, tick, thud, pluck. `../draw/sounds.js` replaces the three made sounds |
| `letters.js` | `read`, `pair`, `fly`: the same letters from the end you chose to the page, as one body. Setting itself as its row is set, it closes up along its lines first and only then between them, so no letter lies over another. `hold` keeps it where it stands, `ease` is how it goes, and the handle's `body()` says where it is (a Keep's slip rides it) |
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

**The layout** (`layout(w, h)`). It starts under the pile: while a sheet is open the sheets of up to two other people show past its top edge, 22 px each (28 on a wide window), enough for that person's name, and the engine adds that to `safeTop`. Beside the rects: `wide` (760 px or more), `Z` (the one scale of a wide window, 1 on a phone), `second` (px of line for a second of her: 18 Z, less only in a window too low to hold her), `num` (the number's size), `roomy` (wide and at least 760 px tall: the band's own rows and heights; otherwise the phone's). Nothing reads a length of her line from anywhere else.

**The line.** `f.runs[i]` has `from`, `to`, `kind` (`PALE`, `BRIGHT`, `GOLD`, `KEEP`), `part` (`page`, `cord`, `kept`, `ask`), `piece`, `lit`. An `ask` run is a stretch that needs something, wherever it is now: on the page, left behind by the tear, or in its row of the queue.

**The pose** (`engine.pose`): `pour`, `bubble`, `field` (the open note's sheet on its way to its band and back; its top is under the pile), `pile` (how far the others' sheets show), `others` (whose they are, nearest first: `id`, `name`, `press`), `kind` (what that band shows: `"slip"` unheard, `"line"` heard), `slot` (its band on the shelf), `lights`, `cord`, `sway`, `t` (the tear as drawn: 0.02 at rest, once the loose end has dropped), `gap` (that resting value), `raw` (what the hand has done of it, 0 to 1), `dip { x, k }` (where the hanging sheet is held, and how much it still hangs open there), `lane { x, k }` (the lane the thread comes down in while her first question stands in the opening: `line.js`, `route`), `bead`, `ring`, `seconds` (what she has left to say), `count` (how many of her questions are still open; null until the tear has landed), `time` and `clock` (the number as it reads: the time, then the count), `second`, `talking`, `asks` (each `grow`, `open`, `home`, `y` its row, `x`, `fall` 0 on the page to 1 in its row, `tuck` 1 when it waits as its mark on the kept line because the band has no room, `left` the tear has passed), `queue` (rects of what waits and is not open), `gold` and `glow` per laugh, `send { show, clear }`, `sendPress`, `sendAt` (where the thumb pressed it), `after` (sent, her laugh playing), `lift` (a kept slip under the thumb: `id`, `dx`, `dy`), `gone` (a kept slip just thrown), `row`, `fold01`, `toss`, `name`, `empty` (the hole on the shelf: `press`, `held`, and while it listens `level`, `time`, `trace` [t, level, ...]), `ghost` (a note just thrown).

**An open piece** (`engine.panels`): `q.piece`, `q.k` (0..1 in), `q.open { top, bottom, words, control }`, `q.controls`, `q.down` (when the band came to rest around it: her words land then), `q.word` (the last of her words said), `q.last` (the last she will say: the question's, or her limit's when she says it in the same breath), `q.hand.v`, `q.carry.v`, `q.fling` (a Keep thrown away), `q.out`.

| Piece | `q.hand.v` |
|---|---|
| Fork | `a`, `b` (how flooded each slip is), `x`, `y` (where the flood starts), `press`, `end` |
| Slide | `tags[]` with `value`, `says`, `x`, `y`, `w`, `h`, `first`, `last`, `flood`, `fx`, `fy`; `pick`, `thin`, `show`, `held`, `value`; `caps[]` (the strip's ends, as her words or a place's hour) with `side`, `by`, `text`, `at`, `n`, `rect`, `hit` |
| Beads | `tickets[]` with `name`, `x`, `y`, `w`, `h`, `up`, `lift`, `turn`, `press`, `left`, `right`; `pull`, `tag { x, y, w, h }` (the sentence's tag), `washer { x, y, press, r, thread { x, y, on } }` (its eyelet), `ink` (0 a draft, 1 said), `flood`, `fx`, `fy`, `across[]`, `done` |

**Events** (`engine.on(type, fn)`): `open`, `lit`, `land`, `pluck`, `show`, `shows`, `tick`, `thud`, `wall`, `answer` (with `sentence`, `before`, `panel`), `grow`, `keep`, `unkeep`, `aside`, `back`, `bare`, `laugh`, `sent`, `shelf`, `note`, `thrown`, `untoss`, `arrive`, `stage`, `unback`, `named`, `gone`, `change`.

## Rules of the hand

- A press becomes a slide past 12 px, or past 6 px at 300 px/s. A press that rolled under 12 px and lifted within 350 ms is a tap.
- The tear is already started: when the loose end has dropped, the sheet under her last row hangs open below her line (40 px, 52 on a wide window), and her first question stands in the opening in her own words (`draw.js`, `peek`). The thread never crosses them: the washer hangs straight under where her line stops, what comes off her last row lies along that row, and it comes down to the washer in one lane the words keep clear. Her words go between 9% and 12.5% of a pull, and only then does the thread leave its lane (`pose.lane`). None of her line is under it. No pull moves the number.
- The number is a time, then a count. While she talks it is what she has left to say and counts down with her; no pull and no try moves it. On the frame the tear lands it becomes how many of her questions are still open (`life.asking()`): the pieces that ask (Fork, Slide, Beads) that OpenUI renders now, are not put back and have no answer. A Keep and a laugh are not counted. A branch counts only while it shows, so an answer that grows one leaves the count where it was. A sentence touched to change it still has its answer and is not counted again. A note that asks nothing never lands and keeps its time.
- The number moves downwards, as the sheet does (`draw.js`, `figures`). Landing: the time's figures fall away one after another from the minutes on, each 0.15 s and 25 ms apart (gone at 0.225 s). Then her waiting questions are counted in the place of the last figure, top row first: 1 is set down as the first row's words are written beside its slip, 2 with the second, and so on, 80 ms a row (less when more than four wait, so the counting never takes over 0.24 s), the last in 0.12 s. Mum's four take 0.585 s in all, inside the 0.6 s before her first question opens. The number is seen to count the rows, so a 4 after 3:55 is not read as her time rounded. Until that question opens every waiting row stands in the band, on a low phone too (`aim` only works out how many the band will hold; `show` sends the rest to their marks on the kept line). An answer: the old count drops out (0.14 s) and then the new one is set down from just above (0.3 s in all). A figure is gone before the next is seen, so two figures never lie over one another. Nothing bounces. With motion reduced both are a cross-fade of 0.15 s in place, and the rows' words are there at once. A note found already pulled (a reload, a sheet opened from the shelf) shows its count at once, and its packet shows no length while it is not yet known whether it was pulled.
- At 0 the number stands until the reply is whole, then goes as it comes down to her name's size and the reply grows. It is back only when something asks again. The shelf's bands always show each note's own length.
- A touch on the dot that rides her line stops her, and starts her again: a ring while she talks, a full dot while she waits.
- A tap pulls only on the washer (its radius and 27 px: 88 px across). A drag may start anywhere under it, and a low start is geared so the whole pull stays in reach.
- Untouched, the loose end tries the pull itself once it has dropped, and once more after 6 s (`Nudge`): the pull's own value goes to 0.085 and back, twice. A touch takes over at any frame.
- Her first question opens 0.6 s after the tear lands, as the rows come to rest. The engine knows which it will be from the landing (`life.ahead { id, top }`), and the sheet's edge comes down once, to where that question's band will begin: it opens into a band that is already still, and takes an answer as soon as she begins to ask it (0.22 s later).
- Once the tear has landed it stays landed. The seated washer gives up to 18 px under a thumb and stops dead; nothing pushes her line back over the reply. A note with an answer on it wakes landed.
- A note that asked nothing has no loose end, and nothing in it answers a pull. Its laughs turn to foil where they lie, and a Keep in it is kept as she finishes saying it.
- Her name and the turned corner of the sheet go back to the shelf. A touch on one of the others' sheets above goes to that person: this sheet folds to its band and theirs opens.
- A phone on its side (coarse pointer, landscape, under 520 px tall): the stage keeps its upright layout and is turned with the phone; touches and the flying letters are mapped back (`attach`, `letters.read`).
- A piece takes no touch for its first 500 ms, nor before she has begun to ask it. She asks once the band has stopped. The question the landing opens waits only for her: nothing stood under the thumb before it.
- A Slide's tag answers on the lift, a slide across moves the choice (the tag left behind drains towards the thumb), a slide off cancels. A touch on the words under the strip is that end: she says it, and no tag is chosen.
- A ticket tapped tears off (coming) and stands above its own place, where a tap puts it back. Under the strip, on its thread, hangs a tag with the sentence that would be sent now, the washer its eyelet: a tap on the tag, or the washer pulled one ticket's height, drops what is left (not coming). Untouched, the sentence is a draft in half ink. The tag tries the pull itself once she has asked, and once more after 6 s. When the last ticket is torn off there is 0.7 s to take one back. While the strip is open the page's own washer is out of sight. Drawn down, the tag goes under the bottom strip and under a waiting row's island, and over that row's words (`draw.js`, `cover`). Answered, the strip leaves by the clock (`draw.js`, `leave`): the tickets torn off are past the edge and the rest has dropped behind the tag within 0.14 s; the tag stands that long with the sentence on it, then the sentence goes up and the tag drops. The sentence crosses nothing on its way.
- What is written on a control (a slip's sentence, a tag's hour, a name) is read only once her own words have landed. An answer that already stands leaves the other choices at full strength.
- A Slide's last tag is the one before the place shuts.
- A Keep is kept by itself 0.9 s after she has said it. It closes to its one line where it stands (0.1 s) and then drops in 0.28 s, slowly at first and fastest as it lands, so it is small before it reaches a row that waits and past that row's words in two frames. A tap keeps it at once; let go 90 px away, or flicked, it is thrown and not kept. A kept slip pulled 56 px off her line is thrown too, and its stub on her line brings it back.
- The reply is written on the sheet, so a sentence is drawn only where the sheet is. On a screen too low for an open question and the whole reply, the sentences the band of colour would cover wait, and are back as the sheet's edge comes down past them. Where the next question would cover the sentence just given, the sheet comes down first (`bare`), the sentence lands and can be read, and she asks 1.3 s after the answer and not 0.44. With nothing open the whole reply stands between her name and Send: where it would not at full size it is set smaller (`draw.js`, `replyFit`), and a sentence a word too long for one line sets it up to a seventh smaller, never in two halves. While questions are open it is four fifths of that, or smaller where that keeps a sentence on one line, never under 16 px (`replySmall`). Its lines break at its own measure at whatever size it is set, and its last word never stands alone. As it starts to grow its lines are broken for the full size at once, and a sentence that takes a line more pushes the ones under it down with it.
- Send stands only when everything is answered and nothing is open, and takes no touch for its first 500 ms. It is ink from the thumb until the share or the copy is known, and then says Sent or Copied for at least 2.4 s. A share sheet that never answers leaves it ink for two seconds, or until the next touch; then it is paper again and nothing was sent.
- On the shelf a tag under the name says what became of the reply: Sent or Copied in ink, or Send in white when it is whole and has not gone (`engine.replyOf`).
- A throw needs 200 px or a flick over 1400 px/s. Its place stays open 6 s and a touch there brings it back. Cmd-Z does the same.
- On a phone a touch that starts in the outer 24 px is read as starting just inside.

## Keys

Space pulls, and pushes back a pull still under way; where there is nothing to pull she talks or stops. Arrows choose (a Fork: Up or Left, Down or Right; a Slide: Left and Right along the strip; the tickets: Left and Right choose one, Up tears it off, Down puts it back), Enter commits (the tickets: what is still on the strip is not coming), Enter with nothing open sends, Backspace puts the open piece back (a Keep: throws it), Tab moves between questions (Up and Down too when nothing is open), `r` replays her, Escape goes to the shelf, Cmd-Z undoes a throw or a put-back.

## OpenUI

Each ready note's program is rendered by OpenUI's Renderer with Earful's library (`lib/client/screen.tsx`). Its components draw nothing: each puts a holder `{ var, value, sentence, set }` in `engine.bridge` under its note and piece. So a piece stands on the page only while the Renderer renders it (a branch such as `$home == "b" ? Fork(...) : null` comes and goes by OpenUI's own evaluation), `note.answers` is a mirror of OpenUI's `$variables`, an answer goes back through `holder.set` (the Renderer evaluates again before it returns), and the sentence in a row is the one the Renderer worded with `@Say` or `@Names`. Before an answer is made, the sentence under the thumb is looked up in `piece.sentences`, which the check worded with the same evaluator and the same function (`sentenceFrom`).

## Events the page keeps

`back`, `unback`, `keep`, `unkeep`, `sent`, `named` and `gone` (a thrown note's six seconds are up) go to the notebook; `*` writes where the visitor is (`app/earful.tsx`). Answers are kept by OpenUI's `onStateUpdate`.
