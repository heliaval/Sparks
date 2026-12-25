![sparks.](design/banner/banner.png)

A hands-free webcam duel for event booths. Two people walk up to a laptop, raise a hand, and fight over falling sparks with their bodies. Three minutes later they leave with a photo strip on their phones.

**Play it:** https://heliaval.github.io/Sparks/

| Everyone in view becomes a figure | Fighting over sparks in round 1 |
|---|---|
| ![Four figures made of characters stand on a black screen, and the tab says: Raise a hand to play](docs/pictures/home.png) | ![Two figures reach for white sparks between their goals, with 24 seconds left](docs/pictures/round-1.png) |

Players need no controller or sign-in, and the booth runs without staff. The screen draws everyone in the room as a live figure made of characters, so people passing by are already in the game before they decide to play.

## How a visit goes

1. **The eye.** While nobody is there, a large eye looks around the room. It follows the nearest person and says "Come closer".
2. **Raise a hand.** The eye blinks, a light moves from person to person, and everyone appears on the screen. Whoever raises a hand is in. A second player joins the same way, or the computer takes the other side.
3. **Best of three.** Each round lasts 30 seconds and adds one thing:
   - **Round 1:** swat sparks into the opening on your side. Hold one still on your hand and it grows from 1 point to 5, until it burns out.
   - **Round 2:** the leader wears a crown. Throw a spark at it to steal points, or duck.
   - **Round 3:** a bomb drops with 13 seconds left. Push it to the other side before it bursts.
4. **The photo booth.** Both players pose twice. Their figures smile, laugh, wink or look surprised along with them.
5. **The strip.** Two moments from the game and both poses come out as a strip. Scan the code to save it. A raised hand starts the next game.

A full visit takes 2 minutes 43 seconds, and the next one can start from the strip screen.

## Run it

You need Node 22.13 or newer, Chrome or Edge, and a webcam.

```
npm ci
npm run build
npm run preview
```

Open the address it prints and allow the camera. The first click fills the screen, and F switches it on and off. Without a camera you can play the same game with the mouse.

| Address | What it is |
|---|---|
| `#/` | The game |
| `#/booth` | The game for an unattended booth |
| `#/board` | A second screen with today's best scores and the last strip. Open it in a second window on the same computer |

For an event, double-click **Start booth** in the `booth` folder. [docs/booth.md](docs/booth.md) covers where to put the laptop, light and sound. To show the code for the strip, build with the public address of the page:

```
VITE_PUBLIC_URL=https://your-address.example npm run build
```

## How it works

- **Your picture stays on your computer.** The camera picture goes to a worker in the browser, which returns only outlines. Nothing is recorded or uploaded.
- **The strip is its own link.** The code holds the whole strip as at most 500 characters: outlines, faces and scores. No server stores it.
- **It runs without a network.** After the first visit the game, the models and the scores all live in the browser.
- **Waving blindly does not pay.** An arm that waves without a rest, or repeats the same swing, goes dark until it rests.
- **It keeps its speed.** In a round the page needs 1.9 ms of script per picture, measured at 1920 by 1080 on a laptop. On slower computers it lowers the cost step by step and gives quality back when it can.

| Folder | What is in it |
|---|---|
| `src/vision` | Finds people, outlines, raised hands and faces in the camera picture |
| `src/core` | The rules, the computer player and the best of three, with no drawing or clock inside |
| `src/render` | Everything drawn in characters: people, eye, tutorial, photo booth, strip |
| `src/audio` | Every sound, made in code |
| `src/flow` | What happens when, from the eye to the strip |
| `src/data` | Scores, strip links and codes |

## Check it

```
npm test
npm run e2e
npm run typecheck
npm run lint
npm run perf
```

The browser tests play whole games in Chrome, with people drawn into a simulated camera.

## How it was built

[AI_SHOWCASE.md](AI_SHOWCASE.md) tells how we directed AI agents and WebStorm through this project.

## Credits

- Lettering based on Apfel Grotezk by Luigi Gorlero, Collletttivo.
- Type: Satoshi by Indian Type Foundry, Inconsolata by Raph Levien. `npm install` gets Satoshi from [Fontshare](https://www.fontshare.com/fonts/satoshi), under the ITF Free Font License.
- People and faces are found with MediaPipe Selfie Segmentation and Face Mesh by Google.
- Codes are made with qrcode-generator by Kazuhiko Arase.

## License

The code is under the [MIT License](LICENSE). Typefaces, models and packages keep their own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).

---

Made with :heart: for the [Cloud9 x JetBrains: Sky's The Limit Hackathon](https://cloud9.devpost.com/).

**Sparks**<br>
An interactive webcam game for event booths
