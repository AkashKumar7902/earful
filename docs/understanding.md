# Understanding: how far it can be trusted

18 December 2026. Model: `google/gemini-3.6-flash-free`, one attempt per note, 16 calls in total (`eval/runs/log.jsonl`). No Monid spend.

## The test

Fourteen short written notes in `eval/notes.json`: angry, two asks in one breath, an ask inside a story, an ask she settles 37 words later, a withdrawn ask, "call me", three choices, a date, a place with hours, no ask, half said to a child, a polite indirect ask, money and a photo, who's coming plus which day. Each is labelled with its asks, the words expected in print, its decoys and anything optional. They were committed (ff5f789) before any rule changed. Eight were used while working; six were run only once, after the rules were frozen (94b3def). One person wrote the notes and the rules, so "unseen" means not run or scored before the freeze, not blind. Also run: the heard Mum note (4:03) and the heard landlord note. All are text or synthetic speech; no real voice yet.

## Results

**The model and the check together**, one call per note:

| | Seen, first pass (10 runs) | Unseen, first pass (6 runs) | All 16, today's code |
|---|---|---|---|
| Screens that passed the check | 9/10 | 5/6 | 16/16 |
| Asks found | 14/16 | 6/7 | 23/23 |
| Right piece | 14/14 | 6/6 | 23/23 |
| Exact words in print | 13/14 | 6/6 | 23/23 |
| Decoys lifted | 0/21 | 0/5 | 0/26 |

The last column is not a fresh test: code was fixed after seeing these answers, then rescored on the same answers.

Model time: 1.7 to 3.0 s on 15 of 16 notes; 4.4 s on Mum's 4:03 note, over the 4 s goal.

**Code alone**: a Fork placed on each decoy, with no model involved:

| | Before (ff5f789) | Frozen (94b3def) | Now |
|---|---|---|---|
| Our seen notes, heard Mum and landlord | 5/21 | 21/21 | 21/21 |
| Our unseen notes | 0/5 | 3/5 | 3/5 |
| Notes written by others before today | 10/40 | 36/40 | 36/40 |
| Mum's 13 | 4/13 | 13/13 | 13/13 |
| Real asks wrongly stopped, ours | 0/23 | 1/23 | 0/23 |
| Real asks wrongly stopped, others' | 0/21 | 1/21 | 1/21 |

The remaining wrong stop is "the green or the blue one" placed with no end words in a note with no question marks. With the model's own end words (the stored run), it stands.

**Failures in the first passes, all fixed in code afterwards:**
- n06: refused, because the decline said "today", which she never said. The app would have tried again. Code now leaves out a trailing today, tonight or tomorrow she did not say.
- n09: "Not after five" was read as 5 am, because "what am I like?" earlier counted as a.m. The wall was lost. The place came out as "at Boots on the high street"; it is now "Boots".
- n14, code alone: "which day's best for you, Friday or Saturday?" was counted as three choices. In the real run it was a Slide, so nothing was lost.
- n08 (seen): refused for "14th" and "9:10"; code now writes back her own "fourteenth" and "ten past nine" when she said them. n02 (seen): "put the bins out" was dropped by a new guard, now fixed. n01 (seen): the print ran on into "Tonight."

## The known weak spots

| Weak spot | Now |
|---|---|
| Cushions lifted at their first mention | The fresh Mum run took "green or blue?". When a Fork points at a mention with no question in it, code moves it to the short question that names both ends (2 of 2 old runs replayed) |
| A long story kept as a Keep | Code drops any Keep over 12 words (caught once in the unseen notes) |
| "Not before three, mind" inside the Slide's words | Code stops the print at the question and reads the limit itself when the model gives none. The page still lets her say it with the question: the wall's own clip plays straight after, and its words light on the wall |
| "the orange one" added to the pot | Code takes a trailing "the orange one" out of the print. The sentence stays as the program wrote it, "I'll bring the big orange pot on Sunday.": she said the colour in the words the program points at. Only a colour she named somewhere else in the note is taken out of a sentence. The page prints the stopped question with its own mark, "Can you bring the big pot?", never ending on the comma |
| Only 4 of Mum's 13 decoys stopped by code | 13/13: questions she answers herself in a word ("Jean's."), "You did, yeah", tags, "excuse me", a name she calls twice, quotes, a list of phrases that are never asks |
| "Sam's coming." says nothing of Nell | "Sam's coming. Not Nell." (n05, n14, Mum), once Nell has been pushed away. While a name is still untouched the page says nothing of it (`soFar`) |
| "No, don't. Forget that." | Taken back (n05) |
| The landlord's day sentence | "Friday suits me best for the boiler service." Code refuses a day Slide whose sentence names another day |

## Still open

- Code alone misses "what am I like?" and "do you remember last time?" (the model left both out), and three of Grandad's self-talk questions (the model left them out in the earlier runs).
- A choice of three has no piece. The model left it out (n07), and code drops a two-ended Fork over three options. "The red, the blue or the green" is still counted as two. A third end needs the owner's decision.
- Details in sentences other than colours stay: "the photo from Saturday by the lake" (n13).
- Small wording: "Just me coming." (n14).
- The landlord sample is built from the first screen again (the one the look was judged with: short sentences, two Keeps). Today's check passes it; the later run and its file are gone.
- One run per note. The second attempt was never needed in a test, and never run.
