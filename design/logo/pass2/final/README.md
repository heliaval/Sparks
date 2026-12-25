# sparks. logo, second pass

Look at `../board.png` first. It shows the present logo (A) and the three new routes (B, C, D). C is recommended. The letters on the board are not the letters of the first round: the symbol you picked then was also called C.

## The idea
Two players lean in from either side, one higher and one lower, with the spark between them. The symbol now ends the word and takes the place of the full stop: `sparks(•)`. In running text the name is still "sparks."

## What changed

| Before | Now |
|---|---|
| The symbol stood in front and could read "s sparks". | It stands after the word, so there is no extra s. |
| Two dots, the spark and the full stop. | One dot. The spark is the full stop. |
| Heavy letters: the stem was 28% of the height of the small letters. | 21%. |
| Thick brackets wrapped around the spark, a little like a hurricane sign. | Slimmer, more upright brackets, like typed parentheses. This suits figures made of characters. |
| One drawing for every size. | A separate drawing for 24 to 30 px. |

Kept from your pick: two identical brackets, one the half turn of the other, around a solid round spark. The symbol leans the same way, but it looks less like an s than before.

**Changed from route C as first drawn:** the brackets are rounder and their ends are cut at 30 degrees, like the ends of s, a and r. Slanted ends came from D. There is a little more room between the word and the symbol. The small version follows B: its straight stems sit on whole pixels.

## Files

| File | Use |
|---|---|
| `lockup.svg`, `lockup-reversed.svg` | Word and symbol above 30 px high, black or white. |
| `lockup-small.svg`, `lockup-small-reversed.svg` | The same for 24 to 30 px. Sharpest at exactly 28 px. |
| `symbol.svg`, `symbol-reversed.svg` | Symbol alone, above 24 px. |
| `symbol-small.svg` | Symbol alone, 16 to 24 px, with wider gaps. |
| `symbol-parts.svg` | The symbol in three parts for animation: `bracket-left` (upper), `bracket-right` (lower), `spark`. The centre is 128, 128. |
| `icon.svg` | App icon, a full black square. The phone rounds the corners. |
| `icon-small.svg` | Browser tab icon with its own rounded corners. |
| `icon-16.png`, `icon-32.png` | Made from `icon-small.svg`. |
| `icon-180.png`, `icon-192.png`, `icon-512.png` | Made from `icon.svg`. |
| `LICENSES.md` | Font license and credit line. |

## On the game screen
Use `lockup-small-reversed.svg`, 28 px high (113 px wide), 32 px from the left and 28 px from the top, at whole-pixel positions. All white. If you want blue, use `#6d60ff` on the spark only. The blue version is not made or tested here.

## Measurements

| Part | `lockup.svg`, 256 high | `lockup-small.svg`, 28 high |
|---|---|---|
| Width | 1021 | 113 |
| Height of the small letters | 135 | 15 |
| Letter stem | 28.4 | 3 |
| Symbol, wide by high | 202 x 240 | 22 x 26 |
| Each bracket, height | 184 | 20 |
| Upper bracket above the lower one | 56 | 6 |
| Bracket thickness in the middle | 31 | 3 |
| Bracket curve, outer / inner radius | 120 / 130 | 13 / 14 |
| Spark, across | 72 | 8 |
| Spark to bracket, closest point | 27.8 | 3.3 |
| Last s to bracket | 40 | 4.5 |

The symbol reaches from the top of the k to the foot of the p.

## Rules
- Keep one spark width clear on every side: 8 px at 28 px high. The files have almost no margin.
- Below 24 px use the symbol alone.
- Keep the height difference between the brackets. Level brackets look like a live-broadcast sign.
- Do not add a full stop after the symbol, retype the word in a font, or put the symbol in front.
- Black on white or white on black, with no outline, shadow or gradient, and not over a figure.

## Checked
- Viewed large, at 28 px on black and on white, in the corner of the game screen, and as an icon at 128 and 32 px.
- Viewed enlarged pixel by pixel: the small lockup at 24, 28 and 30 px, the small symbol at 16, 20, 24 and 32 px, and the 16 and 32 px icons.
- Audit script: 100 out of 100 for every lockup and symbol, 99 for the two icon files. The icons get a note for white on a black tile, which is intended. The score covers how the files are drawn, not whether the logo is good.

## Weak points
- It moves further from the symbol you picked than a touch-up would.
- Someone may read "sparks(o)", or ask whether the brackets belong to the name.
- Alone, the symbol can recall an eye or a broadcast sign.
- At 16 px the bracket ends are soft on an ordinary screen.

## Not checked
Trademarks, lookalikes, print, and a booth screen from a distance.

## Rebuild
In `work/`: `python build.py`, then `bash icons.sh`. For the board: `python board.py ../../../fonts/apfel-grotezk/ApfelGrotezk-Satt.otf`, then `bash shot.sh board.html ../../board.png 1920 1080`. The letters are read from `pass2/symbol/lockup.svg`, so keep that file. `work/try.png` shows the six bracket shapes compared.
