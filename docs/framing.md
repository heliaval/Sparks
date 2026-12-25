# Framing: from the camera to the window

Three steps, each in one place. All lengths are stage pixels: 1280 by 720, scaled to the height of the window.

1. **A person in the camera picture to a person on the stage.**
   - *Home and joining* (`src/render/lens.ts`): one virtual camera for everybody, `x' = x * zoom + ox`, zoom 1 to 1.4. It only draws. Sides are still given by where people stand in the camera picture.
   - *Rounds* for two (`src/flow/framing.ts`, applied by `src/flow/stage-view.ts`): each player has a framing of their own, `x' = home + (x - at) * scale`. Mask, outline, head and hands go through it together, so the rules and the drawing see the same body. Homes are 330 and 950. A single player is still framed in `src/vision/players.ts`.
   - Both rest at "as the camera sees it" and leave it only when somebody is far off. In a round a head that would stand over the side of the window is brought in as well, even if it is not far off. Neither pulls the border of the camera picture far into view: it would show as a straight cut through a body.
2. **The stage to the window.** `stretch` is how much wider the window is than 16:9, from 1 to 2.25 / 1.78 (`src/wide.ts`). In a round a player is drawn at `x + A * (stretch - 1)`. The anchor A is the middle, 640, so the two stand as far apart as at 16:9, with their arms at the same sparks, and the additional width lies outside of them. A moves to the border when the camera cuts a player off, or the cut would stand inside the window.
3. **The rules and the window.** The world of the rules stays 1280 wide. `drawnAt` says where a place of it is in the window, `ruleAt` is the way back, and `spreadAt` is how much faster something goes there. Up to 250 from the middle all of it is as at 16:9. From there on the places spread more and more, up to the walls at the sides of the window, without a step in speed. Sparks, embers, crown, bomb and goals are drawn at `drawnAt`. Circles, letters and characters keep their size. The mask, head and hand that the rules get are the drawn ones at `ruleAt` (`src/flow/narrow.ts`), so a spark bounces where the body is drawn. The computer and the mouse player are made by the rules, so their joints go to `drawnAt` and their thickness stays.

The mouse is measured across the wide stage, the parent of the canvas, and `createNarrow` takes that place to the rules.

At 16:9 and in taller windows `stretch` is 1, and steps 2 and 3 change nothing.

## Why the additional width is not spread evenly

Blind drawn arm swings in round 1, two kinds of swing, the same seeds in every window, as a share of 16:9:

| Window, 48 seeds for each kind | Points | Contacts with bodies |
|---|---|---|
| 1.18 times as wide, spread evenly around 330 and 950 | 49% | 56% |
| 1.25 times as wide, spread evenly around 330 and 950 | 36% | 47% |
| 1.18 times as wide, as it is now | 98% | 99% |
| 1.25 times as wide, as it is now | 99% | 99% |

With an even spread no anchor kept both numbers: the sparks fell further apart, so with the players further out they were hit less, and with the players at the middle the way home was longer than a swat carries.

Words, logo, tab, photo booth, strip and demos are laid out on 1280 by 720 in the middle of the wide stage. Moments for the strip are kept in that layout too, without the stretch.

When two players change sides, framing, anchor and place go along with each of them, so nobody jumps. In a round the drawn place follows its anchor and the window at once, because the rules do.
