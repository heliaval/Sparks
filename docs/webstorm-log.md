# WebStorm log

Working notes for the bonus prize (Best AI-Powered Workflow Story) and the "which JetBrains tools did what" answer. The public write-up, `AI_SHOWCASE.md`, is drafted from this.

Add an entry each time a JetBrains tool does something useful. Take the screenshot at the time.

| When | Who | Tool | Task | What happened | Result, with a number | Screenshot |
|---|---|---|---|---|---|---|
| 2026-12-24 | Claude, with the user | WebStorm 2026.3.2 | Opened the project | Indexed the app and picked up its ESLint rules. JetBrains Air is ready with Claude | Setup only | |
| 2026-12-24 | Claude | WebStorm Inspect Code | First inspection of `src`, before the modules were joined | CSS: 1 invalid element, 1 unused selector. TypeScript: 17 unused symbols, 6 undesirable constructs, 1 control flow, 1 try statement | Baseline: 1 error, 26 warnings, 12 typos. Run again after joining and fixing | [01](webstorm/01-inspection-results.png) |
| 2026-12-24 | Claude | WebStorm run configurations | Saved shared settings for the app, tests, typecheck and lint, then ran the finished modules in the IDE | Flow, screens, scores, sound and card links, including QR codes read back by a second decoder | 12 test files, 110 of 110 tests passed | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected every file in `src` after the modules were joined | 1 CSS custom property it cannot trace, 8 warnings, mostly style. This run leaves out the unused-code and spelling checks of the first one, so the two totals are not comparable | 9 open | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected all 28 files of `src/render` and `tests/render` after the fixes to the drawing | No errors and no bug. 7 style warnings in the tests and 1 weak warning in `src/render` (six similar lines). One was in a new test, a loop with an empty body, and is fixed | 8 to 7 | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected the 12 files of `src` changed for speed (flow, codes, outlines, result bar) | No bug. 2 new CSS custom properties in `screens.css` that it could not trace, fixed by giving them defaults. Left: the known `--scale` and 3 style warnings in `src/App.test.tsx` that were there before | 6 to 4 | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected 27 changed files of `src` after the new flow, scores and strip links | No errors and no bug. 9 style warnings; one, a loop with an empty body in the new `src/data/strip.ts`, was rewritten | 9 to 8 | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected the 22 files of the joined app (session, warm-up, screens, page) | No bug. 4 CSS custom properties it could not trace, fixed by declaring them with their resting values, which also removed the repeated defaults, and 2 uses of a function without a result. Left: the known `--scale` and 5 comma expressions in `src/App.test.tsx` | 12 to 6 | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected 22 files of `src/vision` and `tests/vision` after the camera speed fixes and face reading | No errors and no bug. 4 style warnings, left as they are: 3 imports that could be shorter, 1 comma expression that is needed | 4 open | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected 25 files after the join and the new whole-game tests (session, camera, gesture, drawing, e2e, speed tool) | No errors and no bug, nothing to fix. Left: 5 comma expressions in `src/App.test.tsx`, 2 findings in the trouble the speed tool makes on purpose, 1 weak one in a sound test | 8 open | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected the 33 files changed after the three independent tests (players, gesture, drawing, session, e2e, speed tool) | No errors and no bug. One new style warning in a test, a comma expression, was rewritten. Left: 9 known style warnings, 5 of them in `src/App.test.tsx` | 10 to 9 | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected the 8 files changed after the code review (model loading, face reading, pose outlines, tests) | No errors and no bug. Left: 1 comma expression in `src/vision/library.ts` that is needed | 1 open | |
| 2026-12-24 | Claude | WebStorm inspections through its MCP server | Inspected the 12 files changed after the simulated booth day (players, camera, room, face reading, tests) | No errors. 1 warning about `this` in a class inside a test, which is correct code and was left | 1 open | |
| 2026-12-25 | Claude in JetBrains Air, asked by Claude Code | JetBrains Air in WebStorm 2026.3.2 | Read-only review of three open bugs: a wave that starts a game, a raised hand that is missed, a figure that blinks | Named file, line, cause, fix and proof for each. The wave and the blink were confirmed with tests that fail on the old code, and fixed. The idea for the missed hand was measured at 6 places in the real model: faster in the middle, slower or never at others, so it was left out | 2 of 3 fixed | [02](webstorm/02-air-review.jpg) |

## Stories to look for
1. A bug the debugger or profiler exposed, and the fix.
2. A design made in Air: what we asked for, what we rejected, what shipped.
3. Inspections or a refactor that removed real problems, counted before and after.
