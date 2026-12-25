# How we built Sparks with AI and WebStorm

We directed AI agents that designed, built and attacked the game, and WebStorm checked the code they handed back.

## The workflow

Every large piece went through the same four steps, each with its own agents.

1. **Decide.** We chose the idea, the name, the look and the rules of play. Our decisions went into a plan that every agent had to follow.
2. **Build.** Agents built the camera, rules, drawing and sound side by side, against one shared file of types: `src/contracts.ts`.
3. **Attack.** Fresh agents got the finished piece and tried to break it. They had not seen how it was built.
4. **Check.** The fixes had to pass the tests, a WebStorm inspection and a last look at the running game.

We steered the design on a live canvas. In one night it went from a terminal prompt to one floating tab, from detailed portraits to plain figures, and from a waiting screen to an eye that follows people around the room. Each turn took a sentence from us, and the new drawing was there minutes later.

## The bug our tests missed

The duel worked and its tests passed. Then an attacking agent wrote players that never look at the game and only wave their arms. In the first prototype, waving with short pauses beat the computer 96% of the time.

The builder gave the rules a memory: an arm that never rests, or repeats the same swing, goes dark, and its hits only bounce until it rests. The next attack brought hundreds of new blind patterns, and even the best of them now wins fewer than half its rounds.

The same attack exposed a second fault. A player whose hand was already up when the round began could never catch a spark. The fix tells an arm from a head by its shape alone, so it works from the first picture.

## What WebStorm did

- **Inspections as a second reviewer.** After each stage, WebStorm inspected the changed files. The first run on `src` found 1 error and 26 warnings. It went on to catch style variables without a resting value, uses of functions that return nothing, and loops with empty bodies, and we fixed them.
- **Direct access for the agents.** We turned on WebStorm's MCP server, so the agents could ask the IDE for its findings and get file and line back. The small client is in `tools/webstorm.mjs`.
- **Code review in JetBrains Air.** We opened a Claude agent in Air and gave it three hard bugs. It traced two to their lines: a wave that could start a game (`src/vision/raise.ts`) and a player who could vanish for one picture (`src/render/index.ts`). We fixed both, each with a test that fails on the old code. Its idea for the third helped in some places and hurt in others when we measured it, so we left it out. ([screenshot](docs/webstorm/02-air-review.jpg))
- **Shared run configurations.** The app, tests, typecheck and lint start from the IDE with one click. The settings are in `.idea/runConfigurations`.

The full record, with dates and counts, is in [docs/webstorm-log.md](docs/webstorm-log.md).

## What the agents did

- **Simulated visitors.** Agents drew people into a fake webcam: tall and small, in hats, in crowds and walking past. Whole visits run in Chrome this way, from the eye to the photo strip, with people who join late or leave in the middle of a round.
- **Simulated players.** `tools/sim.mts` plays thousands of rounds between scripted players of different skill, which is how the rules were balanced.
- **Speed.** `tools/perf.mts` plays the finished game and measures every picture. A round needs 1.9 ms of script per picture, inside a budget of 6.

## What we would tell another team

- Write the shared types first, so that several agents can build at once without getting in each other's way.
- Give the attack to an agent that has not seen the code being written.
- Ask agents for numbers they measured, such as the 155 ms pause while the strip is painted that one fix removed.
- Make the design decisions yourself. The agents drew the options, and we threw most of them away.
