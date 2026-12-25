# What can go wrong

A checklist for testing the app through a 10 hour booth day (about 400 rounds) and on a judge's laptop. Each line says what happens, what the app must do, and which folder owns it. The lines are requirements, not a claim that the app already meets them. Tick a line only after seeing it work, and note the test or the run.

- **Owner "join":** `src/App.tsx`, which starts and stops the source, runs the drawing loop and passes events on.
- **Owner "booth sheet":** nothing the page can do. It belongs in the written instructions for staff.
- **Recovers by itself:** nobody clicks, the page is not reloaded, and today's scores are intact.

## 1. Camera

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| C1 | Permission refused | Status `refused` within 1 s of the answer. The screen says so in plain words and offers the mouse. Allowing it later in the browser's settings works without a reload. | vision, screens |
| C2 | The permission question is ignored | Stay in `starting`. The mouse is still offered. No timeout turns it into a wrong error. | vision, screens |
| C3 | No camera | `missing`, offer the mouse. Plugging one in is picked up by itself within 5 s. | vision, flow |
| C4 | Another program uses the camera | `busy`, offer the mouse. Recovers by itself within 5 s after the program closes. | vision, flow |
| C5 | Unplugged during a round | `unplugged` within 1 s. No frozen outline stays on the stage: masks are empty and `present` is false. Plugged in again within 3 s, the round goes on. Later, the normal rule for players who left applies. | vision, flow |
| C6 | Unplugged in Attract, StepIn or Result | The screen stays, the message appears, and it recovers by itself. | vision, flow, screens |
| C7 | Pictures stop but no error comes (sleep, driver, USB hub) | `stalled` after about 2 s without a new picture, then restart the camera, again and again with a pause between tries. | vision |
| C8 | Plugged into another port, or the default camera changes | A usable camera is found. The empty room counts as `changed`. | vision |
| C9 | Two cameras, or a virtual one that gives a black picture | A black or covered picture never counts as a person. Staff can choose the camera in the browser's own site settings. | vision, booth sheet |
| C10 | The camera gives another size, 4:3, upright, or only 10 to 15 pictures a second | Not stretched. The stage keeps its shape, drawing stays at the screen's speed, and holding still still catches sparks. | vision, core |
| C11 | Camera bumped or turned | Room becomes `changed`. Playing goes on without the learned room. Staff press C when they have time. | vision, flow |
| C12 | Two pages of the app open the camera | The later one shows `busy` or works. Neither crashes. | vision |
| C13 | The part that finds people does not load or start | `failed`, offer the mouse, try again by itself. The page never stays on an empty screen. | vision, screens |
| C14 | The graphics driver resets, or a worker crashes | Notice missing answers within 2 s, start the worker again, keep the round. | vision |
| C15 | The page is opened from an insecure address or inside a frame without camera rights | `unsupported`, offer the mouse, do not keep trying. | vision, screens |
| C16 | The camera light stays on after leaving the game or choosing the mouse | `stop()` ends every track. The light goes off within 1 s. | vision, join |
| C17 | `start` and `stop` in quick succession, or `stop` while permission is being asked | The last call wins. No second stream stays open. | vision |

## 2. The room and the people

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| P1 | Someone stands in view while the empty room is learned | Answer `occupied`, say so, let staff start again. Never store a person as part of the room. | vision, flow, screens |
| P2 | Lights change, the sun moves, a stage show flashes | No outline in an empty room for more than 1 s. Room becomes `changed` when it stays different. | vision |
| P3 | People walk behind the players | They do not become a player's body, steal a side, or start a round. | vision |
| P4 | A third person or a child steps between the two | Two bodies at most. Sides do not swap. | vision |
| P5 | Players hug, cross arms, or swap places | An arm over the middle stays with its owner. After a swap each side continues with whoever stands there. No crash, no score change. | vision, core |
| P6 | Clothes in the color of the wall | An outline with holes at worst, never a flickering start and stop of a round. | vision |
| P7 | A bag, chair, banner or cardboard figure stays in view | It does not start rounds all day. Attract comes back within the time in the plan. | vision, flow |
| P8 | Somebody stands still in the start area but does not want to play | A round starts, the computer plays the free side, and the booth returns to Attract. | flow |
| P9 | One player leaves | Outline and count on that side for 3 s, then the computer takes over. Coming back before the end of the count cancels it. | flow, screens, core |
| P10 | A player leaves and returns every 2 s | The count starts fresh each time. No sound or message piles up. | flow, audio |
| P11 | A new person takes over a side the computer plays | Follow the plan's rule. The score belongs to the round, not to two people. | flow |
| P12 | Both leave | Back to Attract. Nothing saved, no cards, no result sound. | flow, data |
| P13 | Both leave in the last second, or as the bomb bursts | One outcome only: a result or Attract, never both. | flow, core |
| P14 | Someone steps in during Result | The result keeps its 8 s. The next start is not triggered by the player who is still standing there celebrating, unless the plan says so. | flow |
| P15 | Wheelchair user, small child, person very close or very far | The outline is accepted, a catch is possible with the arms only. | vision, core |
| P16 | Only an arm or a shirt is visible | No crown when the head cannot be found. No jump of the crown across the stage. | core |

## 3. The round

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| R1 | The laptop slows down to 15 pictures a second | Game speed stays right. A round lasts 60 s, plus at most what `step` cuts off. | core, join |
| R2 | One long pause (0.5 s or more) | `step` takes 0.1 s at most. No spark jumps through a body. No burst of sounds. | core, join |
| R3 | The page is hidden or minimized during a round | The round pauses, no sound goes on, and it continues when shown. After a long absence the rule for leaving decides. | join, flow, audio |
| R4 | The laptop sleeps during a round and wakes after an hour | Within 5 s: camera back, sound back, a normal round or Attract. The hour is not counted as played time or as a countdown in one step. | flow, join, vision |
| R5 | A flickering outline throws sparks | A throw needs real speed and the crossing of the middle. | core |
| R6 | A spark gets stuck on a body or in a corner | It is removed or freed within seconds. The number of sparks has a limit. | core |
| R7 | Tie, tie with the bomb on the line, 0 to 0 | The rule of the plan. A draw has its own words and its own sound. | core, screens, audio |
| R8 | A round ends twice, or `roundOver` arrives for an old round | Ignored, by the round's id. | flow, data |
| R9 | A score above 99 or 999 | Still fits its place on the stage, result, leaderboard and card. | render, screens |
| R10 | An error is thrown inside the drawing loop | The next picture is still drawn. After repeated errors the booth goes back to Attract by itself. | join |
| R11 | A person sees flashing | No large area flashes more than three times a second, also in the bomb's last seconds. | render |

## 4. Sound

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| S1 | No click yet | Silent and without errors. The booth's first click is the camera setup button, at home the start button. Every click and key calls `unlock()`. | join, audio |
| S2 | The page reloads by itself, so there is no click | The game runs silently until the next click or key. A booth browser can be started with `--autoplay-policy=no-user-gesture-required` and the app may call `unlock()` at load. | booth sheet, join |
| S3 | The system puts the audio to sleep | Resumed within about 1 s. If that fails, replaced within about 2 s, then tried less and less often, at most once a minute. | audio |
| S4 | Speakers, headphones or HDMI plugged in or out | The next idle moment moves to the current device. A round in progress is not interrupted unless the audio stopped. | audio |
| S5 | No audio device, or a browser without Web Audio | Silent and without errors. The game is fully playable without sound. | audio, screens |
| S6 | Many events at once | 8 sounds at most, details give way, nothing above 0.9 of full scale. | audio |
| S7 | Burst, result and new best in the same moment | Played one after the other. | audio |
| S8 | An ember is held while the page freezes or hides | The hum ends within half a second. | audio |
| S9 | Muted yesterday, new day | Still muted. The state must be visible somewhere to staff, since a silent booth looks like a fault. | audio, screens |
| S10 | M pressed while a key is held down | Repeats of a held key are ignored, so it does not switch on and off. | join |
| S11 | The hall is loud, or a neighbor complains | Volume belongs to the system. Every sound has a visual as well. | booth sheet, render |
| S12 | Attract for an hour | No sound at all. If Attract shows a sample round, its events are not passed to `play`. | join |

## 5. Scores, names and cards

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| D1 | Browser or laptop restarts at 3 pm | Today's scores are there, in the same order. | data |
| D2 | Midnight passes during a round, in Result, or in Attract | The list starts empty for the new day by itself. The round counts for the date it ended. | data, join |
| D3 | The system clock is wrong, corrected, or the time zone changes | No crash, no entry shown twice, no negative place. | data |
| D4 | Storage is full, blocked or cleared (private window) | The day's list works in memory. Playing is not affected. | data |
| D5 | Stored data is damaged or from an older version | Bad entries are dropped, good ones kept, nothing thrown. | data |
| D6 | The same result is saved twice | One entry. | data |
| D7 | 800 scores in a day, several days in a row | Storage stays small: older days are removed. Adding a score takes under 10 ms. | data |
| D8 | Two game windows on one computer | Neither overwrites the other's scores. | data |
| D9 | Equal scores | The earlier one stays ahead. | data |
| D10 | The computer wins | It never appears in the list and gets no card. | data, screens |
| D11 | A card link is cut off, changed or made up | The page says the card cannot be read. Text from the link is never treated as HTML, and very long links do not freeze the phone. | data, screens |
| D12 | The hosted address is not set | No code that leads to `localhost` is offered to a phone at the booth. | data, screens |
| D13 | The visitor's phone has no connection | The card needs the hosted page once. The booth itself is not affected. | booth sheet |
| D14 | The code is scanned from 2 m, at an angle, from a shiny screen | Large enough, dark on light, four light cells around it. | screens, data |
| D15 | The hosted page is newer or older than the booth | Card links carry a version or stay readable. | data |

## 6. Second screen

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| B1 | Opened before the game, after it, or in the middle of a round | Shows the current list within 1 s. | data, join |
| B2 | Closed, reloaded or crashed | The game does not notice. A new window shows everything again. | data |
| B3 | The game window reloads | The list and, if possible, the last cards are back. The second screen needs no click. | data, join |
| B4 | Opened in another browser, profile or address | It stays empty: the two can only talk inside one browser and address. The instructions say so. | booth sheet |
| B5 | The monitor is unplugged and windows move | Both windows fit any size again. The game window stays usable. | screens, booth sheet |
| B6 | A next round ends while someone is scanning | Cards stay until the next round ends, as planned. At least 60 s in practice. | flow, data |
| B7 | Its window is hidden behind another | It is up to date as soon as it is visible. | screens |

## 7. The computer over a long day

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| L1 | 400 rounds without a reload | Memory after round 400 is within 20% of round 50. No growing number of timers, listeners, canvases, streams or audio contexts. | all |
| L2 | The machine gets hot and slows down | Finding people may drop to 15 a second. The game stays fluid. | vision, render |
| L3 | The display turns off or the screen saver starts | The page asks for a screen wake lock, and again each time it becomes visible. A refusal is ignored. The contract has no place for this yet. | join, booth sheet |
| L4 | System updates, notifications, low battery, sleep on lid close | Switched off beforehand: power plugged in, sleep off, focus mode on. | booth sheet |
| L5 | The hall's connection fails, or was never there | Everything works after the first load, including a reload and a restart of the browser. No request leaves the app. | join, all |
| L6 | A new version is put online during the day | The running page keeps its version. Never reload in the middle of a round. | join |
| L7 | React or a screen crashes | A boundary catches it and returns to Attract by itself. Scores are intact. | join, screens |
| L8 | Someone presses F5, closes the window or uses Back | Booth: back to CameraSetup or Attract, never an empty page. Scores are intact. | join, flow |
| L9 | Esc leaves full screen | The game goes on in the window. F brings full screen back. A refusal of full screen is ignored. | join, screens |
| L10 | A visitor leans on the keyboard | Only C, M and F do something. C opens the camera setup, so it needs a way back without staff: when nobody touches anything, return to Attract. | flow, join |
| L11 | Ctrl, Alt or Cmd with C, M or F | Left to the browser. | join |
| L12 | The mouse pointer lies over the stage all day | Hidden after a few seconds without movement at the booth. | screens |
| L13 | An unchanging picture for hours on the big screen | Attract moves, so nothing burns in. | screens |
| L14 | The page is open past the browser's memory saver or tab sleep | Installed or pinned, and the memory saver is off for this page. If the page was dropped, it comes back as L8. | booth sheet |

## 8. A judge's laptop

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| J1 | No camera, or the judge does not want to allow it | A complete round with the mouse, two clicks from the link. | flow, screens, core |
| J2 | A mouse without a wheel, a trackpad, a touch screen | Moving is enough. A finger works like the mouse and does not scroll the page. | vision, screens |
| J3 | The pointer leaves the stage or the window during a round | The hand stays at the nearest place. The round goes on. | vision |
| J4 | Safari or Firefox | Everything works, or a missing part leads to the mouse. Rounded corners fall back to plain ones. | all |
| J5 | Company rules block the camera or WebAssembly | `refused`, `unsupported` or `failed`, and the mouse. | vision |
| J6 | Slow connection | The first screen shows within 3 s on 5 Mbit/s. The part that finds people loads behind it, with an honest waiting state. | join, vision |
| J7 | Weak laptop without a graphics card | At least 30 pictures a second with the mouse. With the camera, finding people slows down first. | render, vision |
| J8 | Small window, 1366 by 768, zoom at 150%, 4K, very wide screen | The stage keeps 16 to 9, nothing is cut off, text is readable, the pointer still meets the right place. | screens, render, vision |
| J9 | Phone in upright position | Cards read well at 360 px. The start page works or says kindly that it needs a larger screen. | screens |
| J10 | Seated, 50 cm from the camera, in a dim room with a window behind | A round against the computer is playable with head and arms. | vision, core |
| J11 | Reduced motion | Interface animation shows its end state. The game itself still moves. | screens, render |
| J12 | Keyboard only, screen reader | Every button can be reached and has a name and a focus ring. Countdowns are not read out every second. | screens |
| J13 | Color blindness | Sides differ in place, lightness and sound, not only in color. | render, screens, audio |
| J14 | Headphones | Clear left and right, and no sound louder than the others by much. Nothing passes 0.9 of full scale. | audio |
| J15 | Sound is off | Everything can be understood from the picture. | render, screens |
| J16 | The link is opened from a folder, not the root of a site | All files load. No fixed addresses. | join |
| J17 | The judge opens `#/booth` or `#/board` directly | Both explain themselves: the booth starts at camera setup, the board shows its empty state. | screens |
| J18 | Several rounds in a row, then Back | Play again works at once each time. Back leaves cleanly and the camera light goes off. | flow, vision |
| J19 | An unknown address after `#/` | The start screen. | join |

## 9. Privacy

| # | What happens | What the app must do | Owner |
|---|---|---|---|
| V1 | Someone asks where the pictures go | Nothing is sent or stored. Check: no request after the first load, and storage holds only scores, names, outlines and the mute setting. | vision, data |
| V2 | A picture could reach a log, an error message or the second screen | Never. The empty room stays in memory and is gone after a reload. | vision |
| V3 | A visitor does not want to be on the list | Names are invented and the outline shows no face. | data, screens |

## A simulated booth day

Run with the simulated camera, sped up where the flow allows it, and record memory at rounds 50, 200 and 400.

1. Start without a network after one load. Do the camera setup with a click.
2. Play 400 rounds in this mix: two players 50%, one player 35%, one leaves 10%, both leave 5%.
3. Every 25 rounds one disturbance, in turn: camera unplugged for 10 s, pictures stop for 10 s, page hidden for 60 s, audio context closed, second screen reloaded, game window reloaded, local date moved to the next day, storage writes failing.
4. Pass when: no page error, no request leaves the app, every round ends in Result or Attract, every person's score is saved once (except while storage is failing), and L1 holds.
