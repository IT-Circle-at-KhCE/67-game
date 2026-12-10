# 67 FRENZY: the 6-7 speed game

A webcam game for the IT Circle 18th College Anniversary stall. Players stand in front of the laptop and do the "6-7" hand move, palms up and hands alternating up and down, as fast as they can for 20 seconds. Every switch scores a point.

Everything runs in the browser on the laptop. The pose model, WASM runtime, fonts and sounds are bundled. There is no backend, no account and no cloud service. Camera frames never leave the browser. Nothing is recorded or saved; the only image kept is one results-screen photo, held in memory until the next round.

## Quick start

You need **Node.js 20+** and **Chrome, Chromium or Edge**. Linux and Windows both work.

```bash
npm install     # one time, needs internet: installs packages, copies MediaPipe WASM, downloads pose models
npm start       # builds and serves the game at http://localhost:4167
```

Open **http://localhost:4167** and allow camera access when asked. The browser remembers the choice for this address.

After `npm install`, the game needs no internet. `npm start` builds and serves entirely from local files.

### Stall launch (fullscreen kiosk)

Start the server with `npm start`, then open the browser in app or kiosk mode:

| OS | Command |
| --- | --- |
| Linux | `chromium --app=http://localhost:4167 --start-fullscreen` |
| Windows (Chrome) | `start chrome --app=http://localhost:4167 --start-fullscreen` |
| Windows (Edge) | `start msedge --kiosk http://localhost:4167 --edge-kiosk-type=fullscreen` |

Use the same browser, browser profile and address (`localhost:4167`) for the whole event. The leaderboard lives in that browser's storage for that exact address. Don't use incognito.

### Other commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with hot reload at http://localhost:5167 |
| `npm test` | Detection, game-flow, readiness and leaderboard tests |
| `npm run typecheck` | TypeScript check |
| `npm run build` / `npm run preview` | Build to `dist/` / serve the existing build |
| `npm run setup-assets` | Re-copy the WASM and re-download any missing pose models |

## How to play

1. **Home**: press **Enter**, or click START.
2. **Get in position**: type an optional nickname. Stand so your head, shoulders and both hands are inside the dashed guide, about 1.5–2.5 m from the laptop. The checklist turns green and the calibration bar fills. GO unlocks automatically once you're positioned.
3. **3-2-1-GO**: palms up, elbows bent, then alternate one hand up and the other down. Every switch is +1. The first position you take doesn't count; only real switches do.
4. **Results**: a photo of you mid 6-7, your final score, your rank for today and all-time, and a title. The results screen stays up until a volunteer moves on (Enter for the next player, R to try again). The title depends on your pace:

| Pace (points per second) | Title |
| --- | --- |
| < 1.0 | 67 Intern |
| 1.0 – 2.0 | Professional Brainrotter |
| 2.0 – 2.8 | Certified Six Sevener |
| 2.8 – 3.35 | Peak Brainrot |
| ≥ 3.35 (67+ in 20 s) | The 67 Final Boss |

Titles scale with the round length. Scoring exactly 67 gets a special message. A new day or all-time best triggers confetti and a fanfare.

## Keyboard shortcuts (for volunteers)

| Key | Action |
| --- | --- |
| **Enter** / **Space** | Main action: start → GO → next player |
| **Shift + Enter** | Force start, skipping calibration |
| **Esc** | Cancel the round (back to positioning) / go back. In the name box, the first press just leaves the box |
| **R** | Restart the current round / Try Again with the same player |
| **N** | Next participant (clears the name) |
| **L** | Leaderboard (on it: **1** Day 1, **2** Day 2, **3** Overall) |
| **H** | Home screen |
| **F** | Toggle fullscreen |
| **M** | Mute / unmute |
| **D** | Debug overlay |
| **T** | Keyboard test mode |
| **F2** | Operator panel (or the faint ⚙ top right) |
| **← / →** (or A / S) | Test mode: raise left / right hand (↑ both up, ↓ both down) |

Letter shortcuts are ignored while you're typing in the name box.

## Operator panel (F2)

- **Round**: event day (Day 1 / Day 2), round length (default 20 s).
- **Detection**: sensitivity slider (1 strict … 10 generous), debug overlay, and **Advanced tuning** (see below), including **Processor** (Auto / GPU / CPU, default Auto).
- **Camera**: pick a camera, see status, resolution and detection FPS, and reconnect.
- **Display & sound**: sound effects, fullscreen, keyboard test mode.
- **Leaderboard**: manage/remove entries, CSV export (Day 1, Day 2, Overall).
- **Emergency**: restart the game (keeps the camera warm), reload camera + detector, reload the page.

## Keyboard test mode

Toggle with **T**, or use the panel. It needs no camera. The arrow keys move a simulated pair of hands, and those synthetic landmarks go through the **same** detector and game logic as the real camera. A TEST MODE badge stays on screen, and **test scores never enter the leaderboard**.

## Leaderboard and data

- Scores are kept in the browser's `localStorage` for `http://localhost:4167`. They survive page reloads, browser restarts and computer restarts.
- There are separate **Day 1**, **Day 2** and **Overall** boards. Ties share a rank, and the earlier score is listed first.
- Rounds that score 0 and test-mode rounds are not saved. Each round can be saved only once.
- **Remove an entry**: operator panel → *Manage / remove entries* → *Remove* (asks for confirmation).
- **Reset a board**: in manage mode → *Reset …*, then type `RESET` to confirm.
- **Export CSV** regularly as a backup, for example at lunch and at the end of each day. Files open directly in Excel or Sheets.

## How detection works

All detection lives in `src/detection/` as plain TypeScript with no browser or React code, so it can be tested and tuned on its own.

1. **Pose**: MediaPipe Pose Landmarker (lite model) gives the shoulders, elbows and wrists of the player. It runs in a **Web Worker** (`public/pose-worker.js`), off the page's main thread, so the screen, timer and score never freeze while the model works. The page sends a 640-px copy of a camera frame only when the worker is free, so frames never queue up and the result is always as fresh as possible. If the worker stalls for 4 s it is restarted on CPU. It tracks one person by default. Tracking more makes MediaPipe re-run its person detector on every frame, which slows every frame.
2. **Normalisation**: each wrist's height is measured relative to the shoulder midpoint and divided by **shoulder width**. Thresholds then mean the same thing for a tall adult up close and a small kid far away, and whole-body bobbing cancels out.
3. **Smoothing**: a One Euro filter on every landmark. It smooths jitter when hands are slow but adds almost no lag when they move fast.
4. **State machine with hysteresis**: the signal is `left height − right height`. A side is *armed* once the signal reaches the full threshold **±T** there. The point is scored the moment the hands cross back past **0.35 × T** on the other side, so you see the point as the hands swap, not after the swing finishes. To score again, that new side must itself reach the full ±T first. Jitter around the crossing can never double-count, and a swing that turns back halfway re-arms without scoring. The first position reached is the starting position and scores nothing.
5. **Rejections**:
   - *both hands moving together*: the difference stays flat, so no flip.
   - *one hand waving*: each hand must travel at least `minHandTravel` in opposite directions.
   - *chatter near the threshold*: hysteresis prevents it.
   - *impossibly fast double-counts*: a cooldown postpones the flip.
6. **Tracking loss**: low-visibility or missing landmarks score nothing. Short dropouts under 400 ms keep the rhythm. Longer ones re-arm the detector, so the position seen when tracking comes back doesn't score. A sudden jump to a different person also re-arms it. A red banner shows when tracking is lost.

The simulated-landmark tests in `tests/` cover alternating motion from 1–4 Hz, noise, small and distant players, frame-rate independence, jitter, tiny shakes, incomplete swings, simultaneous movement, body bobbing, single-hand waving, short and long tracking loss, low visibility, a switch to another person, cooldown and sensitivity.

## Tuning guide

Turn on the **debug overlay (D)** first. It shows raw landmarks (thin) and smoothed ones (thick), camera and detection FPS, pose time, camera-to-result latency, landmark confidence, the current state, the `diff` signal plotted against the ±T threshold lines, wrist heights, and each scoring event with how far each hand travelled. Rejected swings show their reason (`one-hand-only`, `cooldown`).

| Symptom | Change |
| --- | --- |
| Real switches are missed (small or lazy movements) | Raise **Sensitivity** (lower threshold) |
| Points for wobbly or half movements | Lower **Sensitivity** |
| Score feels laggy | See *Diagnosing lag* below |
| Fast players are under-counted | Check FPS (aim for 25+); raise *Smoothing speed boost (β)*; lower *Cooldown* |
| Jittery landmarks cause false points | Lower *Smoothing min cutoff* (e.g. 1.5); lower Sensitivity a step |
| Frequent "can't see your hands" | Better lighting; lower *Min landmark visibility* (e.g. 0.4); player steps back so wrists stay in frame |
| Someone in the background takes over | Keep the area behind the player clear; *People tracked* 2 picks the closest but costs speed |
| Low FPS on a weak laptop | Keep model **lite**, try **CPU** vs **GPU**, close other apps, plug in power |

### Diagnosing lag

The second and third lines of the debug overlay show the live pipeline:
`detect N fps  camera N fps` and `pose N ms  camera→result N ms`.

| Reading | Meaning and fix |
| --- | --- |
| camera fps well below 30 (often 15) | The webcam slows down in dim light to expose longer. This is the most common cause of lag and blur. Add light on the player's face and hands, and avoid a bright window behind them |
| detect fps below camera fps, or pose > 30 ms | The laptop can't keep up. Plug in power, close other apps, compare **Processor** Auto / GPU / CPU in the panel, keep the lite model and *People tracked* at 1 |
| camera→result above ~120 ms | Usually one of the two above. A USB webcam is often quicker than a built-in one |

The scoring itself adds about 30–45 ms after the hands cross (covered by tests). Lowering *Trigger point* (e.g. 0.2) scores slightly earlier; raising *Smoothing min cutoff* reduces smoothing lag at the cost of more jitter.

Sensitivity maps to a swing threshold (in shoulder widths) of 0.34 at level 1, 0.19 at level 5 (default) and 0.08 at level 10. *Restore default tuning* in the panel resets the advanced values.

## Offline operation and privacy

- MediaPipe WASM (`public/mediapipe/wasm`) and both pose models (`public/models`) are served by the local server. Fonts are bundled through `@fontsource`. Sounds are synthesised live with Web Audio, so there are no sound files.
- The pose worker blocks any `fetch`/XHR that isn't to the local server. The page's security policy below doesn't apply inside workers, so the worker enforces this itself.
- The production build carries a **Content-Security-Policy that only allows connections to the page's own address**. MediaPipe has a built-in usage-statistics logger that tries to POST to a Google endpoint once a minute. The browser blocks it, so you may see a "Refused to connect … Content Security Policy" line in DevTools. That is expected and harmless.
- Camera frames are processed in memory, one at a time, and are never recorded, saved or sent anywhere.
- **Results photo**: just after the 10-second mark (or the halfway point of shorter rounds), the game keeps the frame from the next 1.5 s where the player's hands are furthest apart. It is mirrored like the live preview and shown on the results screen. It exists only in browser memory: it is discarded as soon as the next round, the next player or the home screen starts, and it is never written to disk, the leaderboard or the CSV.

**Verify offline before the event:**

1. Run `npm install` and `npm start` once while online.
2. Disconnect Wi-Fi and Ethernet.
3. Restart the server with `npm start`, open http://localhost:4167 and play a round in test mode (T) and one with the camera.
4. Optionally open DevTools → Network: every request goes to `localhost:4167`.

To prepare a second laptop with no internet, copy the whole project folder, including `node_modules` and `public/models`, then run `npm start`.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Camera permission was denied" | Click the camera icon in the address bar → Allow → Retry camera |
| "The camera is busy" | Close Zoom, Meet, OBS or other camera apps → Retry |
| Camera unplugged | Plug it back in; the game reconnects automatically |
| "Camera access needs a secure page" | Use `http://localhost:4167`, not the laptop's IP address |
| Detector failed to load | Run `npm run setup-assets` while online, then reload |
| No sound | Press any key once (browsers unlock audio after the first interaction); check the M toggle |
| Screen stutters or score lags | Turn on debug (D) and read *Diagnosing lag*. Make sure **Processor** is on *Auto* (it picks CPU when the browser only has software graphics, which is often the case for Chromium/Brave on Linux) |
| Brave misbehaves | Turn Shields off for `localhost`, or use Chrome/Chromium |
| `INFO: Created TensorFlow Lite XNNPACK delegate` in the console | Normal MediaPipe start-up message, not an error |
| Something stuck | F2 → *Restart game*; if that doesn't help, *Reload camera + detector* |

## Project layout

```
src/
  detection/   pose-agnostic gesture detector, One Euro filter, readiness/calibration
  pose/        camera + frame loop (main thread), worker client, keyboard test source
public/pose-worker.js   MediaPipe inference worker (plain JS, loaded as-is)
  game/        round state machine and timer, performance titles, results photo capture
  leaderboard/ ranking and CSV (pure) + localStorage store
  audio/       Web Audio sound effects
  screens/     Home, Prep, Game, Results, Leaderboard
  components/  camera view, pose and debug overlay, operator panel, etc.
  runtime.ts   wires engine, controller, settings and sound together
tests/         vitest suites with a simulated-landmark generator
scripts/       setup-assets.mjs (WASM copy and model download)
```

Branding text (title word, org, event name, ticker phrases) lives in `src/brand.ts`, and the colors are the CSS variables at the top of `src/styles/app.css`.
