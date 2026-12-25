# Speed: what is proven and still to do

**Where it stands since the join (December 24, 08:30):** everything in the table below is built. The five patches in `docs/speed` are in the code: do not apply them again. All four savings for slower computers are connected; `slowerCamera` looks at every second camera picture, 15 a second. What the joined app measures is under "The joined app" at the end. The rest of this page is how it got there.

For whoever joins the camera, drawing, rules and sound. The limits are at the top of `tools/perf.mts`. Line numbers are from December 24, about 05:00.

**How the numbers were made.** Chrome on the booth laptop (Intel UHD 630 drawing at 1920 by 1080, 60 Hz), a generated camera clip, old and new in turns while other programs kept the processor busy. Compare only inside a row. "x4" means the page's thread was slowed four times. No real person, webcam, long day or heat was measured, and the real drawing and rules were measured on their own pages, not in the joined app.

## Order, by gain

| # | What | Where | Before | After | Ready |
|---|---|---|---|---|---|
| 1 | Read back from the graphics chip once per picture | `src/vision/worker.ts:131, 145, 153` | round: outline age 79 to 97 ms, 15 to 22 answers a second. Home: 115 to 130 ms, 10 to 13 | 60 to 74 ms, 23 to 29. Home: 67 to 84 ms, 19 to 24 | steps below |
| 2 | Do not leave the graphics chip because it is slow | `src/vision/worker.ts:13, 263` | 0.5 s standstill in a round, then 84 ms per picture and 11.8 answers a second | none of that | reasoned, not built |
| 3 | Draw the strip one figure per picture | `src/render/strip.ts:98` | one task of 88 to 115 ms while the confetti flies | longest gap 17 ms, 4 of 4 | `docs/speed/strip.patch` |
| 4 | Warm the drawing up while Home waits | flow, after the join | first pictures of a screen 9 to 21 ms | 3 to 13 ms, with 6, 7 and 9 | list below |
| 5 | Do not blame the camera while the model is prepared | `src/vision/camera.ts:213` | "stalled" in 18 of 39 first starts, 1 to 2 s lost | not seen in the one start checked | one line, below |
| 6 | Computer's figure without comparing every cell with every limb | `src/render/figure.ts:330` | whole picture 2.8 to 3.1 ms, 757 KB of garbage a picture | 1.8 to 2.1 ms together with 7, 58 KB | `docs/speed/figure.patch` |
| 7 | Rules only around the body | `src/core/outline.ts:29, 46, 120` | 1.5 to 2.4 ms at 95% | 1.4 to 1.8 ms, limit is 1 | `docs/speed/outline.patch` |
| 8 | Codes made during the posing | flow and screens, after the join | 35 to 44 ms for two codes at the end of a round, 21 to 30 since today | 0 in that picture | below |
| 9 | Tutorial without pairs per cell | `src/render/tutorial.ts:298` | 496 KB of garbage a picture | 75 KB, no clear change in time | `docs/speed/tutorial.patch` |
| 10 | Replace a stuck worker sooner | `src/vision/camera.ts:19` | game back after 31 s | about 6 s, calculated | below |
| 11 | Ask for the font early | `index.html` | words after 398 to 437 ms at home, 831 to 928 on a phone | 285 to 324, 580 to 660 | one line, below |

The five patches are kept in `docs/speed`. They applied cleanly at 05:00: `git apply --check docs/speed/figure.patch`, then without `--check`. In their tests 0 pixels, characters or rule steps differed, apart from one sampled picture in some runs that old against old also showed. In a copy at 06:08 all five together passed the 346 unit tests, but `outline.patch` failed the typecheck (`WHOLE` and `NONE` need the type `Box`). `src/core/outline.ts` has since taken that change over with the type, so its patch no longer applies and is not needed. The browser tests have not been run on the other four: run them after each patch.

## Camera

**1. One readback.** Each `getImageData` waits until the chip has finished everything queued: 17 to 20 ms for the small picture and 19 to 24 for the answer.
1. One canvas of 160 by 270 with `willReadFrequently: false`.
2. In `draw`, paint the camera picture, mirrored, into the middle third. Not the brightened `view`. Do not read yet.
3. Run `model.find(view)`, and `model.find(near)` for a closer look. Paint the answers into the top and bottom thirds. Clear each third first, and give the closer one `imageSmoothingQuality = 'medium'`.
4. One `getImageData`: 160 by 180, or 160 by 270 with a closer look. Take the parts with `subarray`.
5. Update `brightness` after the read.
6. Keep today's `small` for when there is no model, and when `find` fails before the read.
7. While loading, paint and read this canvas once, so its first use is prepared too.

The mask then differs by at most 1 of 255 (203 pictures; the closer look was not compared). Making the two canvases `willReadFrequently: false` without joining them brought nothing. More answers cost the page a little: 55.9 to 60 pictures a second against 59.3 to 60. Check that with the real drawing.

**2. Staying on the chip.** After 1. Over the limit, first skip closer looks. Never change the method during a round because of slowness, only for a failure. Go back to the chip if the processor is not clearly faster. In the runs for this page the camera part left the chip in 3 of 6 longer runs, with old and new builds alike.

**5. False alarm.** Before line 213: `if (waiting > 0) quiet = 0`. `SILENT` still covers a stuck worker.

**10. Stuck worker.** Keep 60 ticks until a worker has given its first answer from the model, then 10. The start needs up to 8 s of silence.

**For the booth, no code:**
- `--force_high_performance_gpu` uses the RTX 2080. It brought much before the one readback (1) and next to nothing since, so it is not in `booth/start.mjs`: see "From the camera to the drawing". To try it anyway, start `node booth/start.mjs --force_high_performance_gpu`. More heat; hours were not tested.
- Start the booth once before the doors open, always with its own profile. The first start froze the picture for about 2 s and had its model after 5.8 s, later ones after 1.0 to 1.8 s.

## Drawing

**3. Strip.** Start `drawStrip` while the last pose is still on show and the confetti only when its promise is done, about 160 ms later. Do not call `createStripPicture` on the laptop: it still leaves gaps of 33 to 50 ms, and 133 the first time.

**4. Warm-up.** While Home waits with nobody there, or the model is still loading: a second renderer on a hidden canvas of 1920 by 1080, one step per picture, stopping as soon as somebody appears. 113 steps took 280 to 500 ms in all, the longest 12 to 37 ms.
- `drawHome`: 4 times with nobody, 6 with one person, 18 with four
- `drawIntro` for rounds 1 to 3, at 1.8, 2.1, 2.8, 3.8, 4.2, 4.8, 5.2 and 5.8 s
- `step` and `drawRound` 40 times against the computer in round 3, once with the events `throwBlocked`, `emberGrown` and `bombBurst`
- `maskToPose` twice, `drawBooth` 5 times with one person and 11 with two, `drawConfetti` 3 times
- then `dispose()`

It needs `docs/speed/index.patch` for the booth, which otherwise stays at 21 to 24 ms: the second new figure then comes one picture later.

**Slower computers.** `src/flow/pace.ts` turns the time between pictures into a level from 0 to 4. The loop in `src/flow/session.ts` gives it each picture once the camera is ready:
- `smallerCanvas`: `limitWidth(1280)` of the renderer, otherwise `limitWidth(Infinity)`. It relieves the graphics chip (17.5 to 20.3% down to 14.5 to 15.0%), not the processor.
- `slowerBackground`: fewer updates of people who are not playing.
- `fewerEffects`: no confetti.
- `slowerCamera`: fewer pictures to the model, never under 15 a second (`slowDown` of the camera source).

Take a level up only between rounds, because changing the canvas can cost a picture.

**Tried, do not build:** a glyph atlas with `drawImage` (6.1 to 6.5 ms a picture against 0.6 to 0.8 for text rows, although the plan names one), redrawing only changed cells, an opaque or `desynchronized` canvas, a coarser first solve (changes the look).

## Flow and screens after the join

- **Codes (8):** `qrCode` still takes 12 to 16 ms the first time. Call it in `requestIdleCallback` during the posing, keep the result by address, and let `Code` in `src/screens/controls.tsx` take it from there.
- **Countdowns:** the session tells React of a new state only if `looksSame` in `src/flow/looks-same.ts` says it looks different. A new field that counts down must be added to its `COUNTS`, or React renders with every picture again. A value that follows a hand, such as the hold, belongs on the canvas or in a transform.
- **Size of the canvas:** the stand-in reads it with every picture, which causes nearly all forced layout. The real renderer uses an observer, so this ends with the join.
- **Font (11):** in the head of `index.html`: `<link rel="preload" as="font" type="font/woff2" crossorigin href="/src/fonts/Satoshi-Variable.woff2">`. Vite puts in the built name.

## Sound

Nothing left. The first `new AudioContext` of a browser holds the page up for up to 175 ms and is now made when the session starts. One event costs 0.1 to 0.8 ms, the hum 0.05 ms a picture.

## Measuring

`npm run perf` opens a full-screen window for about 8 minutes: whole games of two simulated people, the same with the page four times slower, and the start.

    npm run perf -- --only play --profile        also names the most expensive functions
    npm run perf -- --keep before                keeps a build in generated/perf/before
    npm run perf -- --compare before,after       three alternating pairs, about 20 minutes
    npm run perf -- --prove                      checks that the tool still finds trouble

- When a part of the trace is lost, the limits that depend on it say NOT SEEN. With `--profile` keep to 3 rounds.
- `--only weak` shows no limits: the plan sets them for normal speed.
- Compare with the same version of everyone else's files in both builds.
- Judge the camera part in a window. Headless flatters it: 30 and 36 ms against 49 and 50.
- It plays the joined app, hands-free. When the flow changes, change its route, screens and scene in the block at the top of `tools/perf.mts`.
- It cannot see the graphics chip's own time, a webcam's delay, sound dropouts, heat or a slow computer's camera part.

## The joined app

Production build in a full-screen window, 1920 by 1080, Intel UHD 630, two simulated people from a clip, three rounds, laptop otherwise calm (8 to 12% busy). One run on December 24, 12:45, after the fixes that followed the independent tests, so read it as an example and not as a guarantee.

| | Limit | Round | Posing | Strip |
|---|---|---|---|---|
| Script per picture, median / 95% | 6 / 8 ms | 1.9 / 3.0 | 3.2 / 4.2 | 0.2 / 0.6 |
| Longest time between two pictures | 34 ms in a round | 17.4 | 17.3 | 17.4 |
| Tasks over 50 ms | 0 in a round | 0 | 0 | 0 |
| Age of the outline drawn, median | 100 ms | 50.5 | 61.9 | 70.5 |
| Outlines a second | 15 | 30.0 | 30.0 | 30.0 |

- Memory grew by 0.08 MB a round on the page and 0.03 MB in the workers.
- Start with an empty browser profile: Home stands still three times, for about 1.4 s at 2 to 3 s, 0.6 to 0.7 s at 5 to 6 s, and 0.75 s at 7 to 8 s. The last two come from what reads faces. The tab says "loading..." until that is ready, so the game asks for a hand after 7.8 to 8.3 s and no standstill follows. Before, it asked after 6.4 s and stood still once more. If it is not ready 15 s after opening, the game asks anyway.
- With a kept profile the game asks after 2.6 to 2.8 s, as before, with nothing over 120 ms.
- A standstill used to count as a slow picture: on a busy computer two or three of them switched the closer looks off, and raised hands were no longer found. Now one picture counts as at most three times too slow (`src/vision/slowness.ts`).
- With the page four times slower, one run: 9.1 / 15.2 ms script in a round at 60 pictures a second. The strip is painted one frame per picture and has no long task left (155 to 158 ms before). Making the code still takes one task of about 115 ms there, 24 at normal speed.
- What reads faces now loads after the people model. Loading both at once had cost the first start about 2 s (5.2 and 5.4 s until the people model was ready, 3.4 and 3.4 after, headless); a start with a kept profile became about 0.2 s slower (0.6 to 0.8).

## From the camera to the drawing

December 24, evening. Production build, a round against drawn people from a clip, Intel UHD 630. Old and new in turns, four pairs in a full-screen window at 1920 by 1080, the laptop 49 to 100% busy with other work. Means in ms, from the moment the browser has the camera picture until the page begins to draw what was found in it.

| Step | Before | After |
|---|---|---|
| Picture waits for the page | 8.6 | 1.4 |
| To the worker | 0.4 | 0.3 |
| Model: pictures drawn, model started | 3.3 | 3.1 |
| Waiting for the graphics chip and reading the answer | 11.9 | 11.7 |
| Finding the players in it | 8.0 | 7.9 |
| Back to the page | 0.4 | 0.5 |
| Waiting for the screen's next picture | 7.5 | 7.8 |
| **Together** | **40.0** | **32.7** |

The outline on show was 51 ms old at the median before and 40 after. 60 pictures a second on the screen in both, 24 to 30 outlines before and 28 to 30 after, memory alike.

- **Pictures come straight from the camera** (`MediaStreamTrackProcessor` in `src/vision/camera.ts`). A video hands them out only with the next picture of the screen. Browsers without it use the video as before. The camera's own count gives the time between two pictures (`src/vision/moment.ts`).
- **Comparing with the room** takes 0.8 instead of 1.5 ms with the same result, measured alone.

Tried and left out:
- **The faster chip.** In 6 pairs at a similar load a round was drawn between 2 ms later and 5 ms sooner, which the load explains as well. Home gained about 3 ms. The graphics process took 50 MB more, and one of 8 runs never reached a round, cause unknown. Most of the wait is not computing on the chip. A page cannot ask for it either: Chrome on Windows gave the Intel chip for every `powerPreference`.
- **60 pictures a second from the camera.** With a 60 Hz clip the worker, which needs 17 to 29 ms, was seldom free in time. The outline was as old or older (37 to 57 ms against 37 to 40), and the computer busier.
- **Drawing moving parts ahead.** Calculated with the smoothest natural reach, 17 ms ahead already goes 11 px past the point where the hand stops, more than a cell, and 43 px when it stops dead.

A second series the same evening, by somebody else and with the laptop 36 to 89% busy: 41.4 ms before and 27.3 after in a window (four pairs), 34.3 and 28.0 headless (four pairs). On a calm laptop the gain is smaller.

A real webcam was not measured. Its own delay (exposure, cable, unpacking) comes on top and is not in any number here.

## A simulated booth day

Production build in headless Chrome, 1920 by 1080, Intel UHD 630, drawn people, the game plus the second screen, on December 24. One run of 121.6 minutes with 68 visits, 132 rounds and 54 photo booths. No crash, page error, reload or stuck screen. Memory was read on an empty Home after a forced clean-up.

| | First quarter | Last quarter |
|---|---|---|
| Visits / rounds | 17 / 35 | 16 / 34 |
| Memory of the page / its workers, MB | 7.00 / 6.57 | 7.48 / 6.69 |
| Memory of the second screen, MB | 3.07 | 3.19 |
| Whole process of the game / second screen, MB | 241 / 41 | 274 / 53 |
| Graphics process, MB | 618 | 633 |
| Longest gap in a round, median / worst, ms | 17.4 / 18.2 | 17.4 / 22.3 |
| Rounds with a gap over 34 ms | 0 | 0 |
| Pictures / outlines a second in rounds, median | 60.0 / 30.0 | 60.0 / 30.0 |
| Raised hand to joining, median / worst, s | 1.84 / 1.89 | 1.85 / 2.37 |
| Whole computer busy | 9% | 11% |

- The process of the game grew by about 22 MB an hour. The cause is open.
- In a later run other programs kept the computer 23 to 45% busy: one round had a gap of 800 ms, one photo booth 717 ms. The cause is not proven. Close other programs at the event.
- With 1,280 stored games there was no gap over 33 ms after the start. With the clock moved past midnight both lists on Home were empty 18 s later, and numbers began at 1 again.
- The run found two faults, both fixed since. The numbers above are from before the fixes, and the long run was not repeated.
  - The model that reads faces now and then reports a face without a single point, once in 3,841 drawn pictures. That ended the worker, in 3 of 54 photo booths, and the rest of that photo booth showed only smiles.
  - After a camera dropout while joining, the first player had lost their place, and a hand that went up in the first moment was learned as part of the wall and not seen.
- Not checked: a real webcam, real people, a visible window, a second monitor, heat, sound, sleep, full storage, and more than 2 hours in one go.

To run it again: `node --experimental-strip-types --disable-warning=ExperimentalWarning tools/soak.mts --minutes 120`.
