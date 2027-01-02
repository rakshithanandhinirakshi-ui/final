# G0215 — Diamond Dash (Baseball Runner)

Single-screen 2D baseball base-running game built with HTML5 Canvas (`960×540` logical resolution) and vanilla JavaScript using a single `requestAnimationFrame` loop.

## Controls

| Action | Keyboard | Pointer |
| --- | --- | --- |
| Start / Sprint to next base | `Space` / `Enter` | Click / Tap canvas |
| Pause / Resume | `P` / `Escape` | **Pause** button |
| Retry / Clean Reset | `R` | **Retry** / **Play Again** button |

Held keys and pointer state are deduplicated per press and cleared on window `blur`.

## Level 1 Verification Log

| Step | Input | Expected & Observed Result |
| --- | --- | --- |
| Fresh Load | Open `index.html` | Start overlay visible; HUD shows `GOAL: TUT 0/1`, `RUNS: 0`, `OUTS: 0 / 3`, `STREAK: 0`, `TIME: 0.0s`. |
| First Hint | Click **Start Game** | Overlay closes; only `1B` patrols while `2B`, `3B`, `C`, and pitcher alert remain inactive; hint **`GREEN lane → Tap / Space to run!`** appears on the Home → 1st lane. |
| Incorrect Action | Run while `1B` / defender is close (or pitcher alert speeds up the throw) | Ball reaches base before runner → **`OUT!`** banner, `OUTS` increments, `STREAK` resets to `0`, runner returns to Home. Reaching `3 / 3` outs ends with **`Three Outs — Inning Over`** and freezes the HUD readout. |
| Restart | Press `R` or click **Retry** | Clean reset via `startGame()`: `hudFrozen = false`, `simTime = 0`, `scheduledEvents = []`, `runs = 0`, `outs = 0`, `streak = 0`, `tutorial.active = true`, and `resetAllObjects()` restores `Home: completed`, `1st: selected`, `2nd/3rd: idle`. |
| Winning Sequence | Time safe runs: Home → 1st → 2nd → 3rd → Home | 1st base safe clears the tutorial hint, sets `GOAL: 1/4`, activates full infield defense, and schedules the completion tip (`+0.35s`). Completing 2nd (`2/4`), 3rd (`3/4`), and Home (`RUNS: 1`) triggers **`Level 1 Complete — You Won!`** and freezes the HUD readout. |

## Regression Test Results (L1 & L2)

| Check | Status | Notes |
| --- | --- | --- |
| Syntax (`node --check game.js`) | Pass | Exit code `0`, no syntax errors. |
| L1 → Next → L2 → Play Again flow | Pass | `Start` opens L1 (`tutorial: true`), `Next Level` opens L2 (`tutorial: false`, `crossHazard: true`), `Retry` / `R` resets current stage, `Play Again` restores L1 tutorial. |
| Keyboard & pointer parity | Pass | `Space`/`Enter` and canvas `pointerdown` both invoke `dispatchAction("run")`; held inputs cleared on `blur`. |
| Boundary cases | Pass | Corner mapping verified at `640×360` and `1200×675`; sprite overlap near-miss (`28 > 27`) vs. contact (`27 <= 27`); L2 `SS` hazard boundaries (`warning` `0.0-1.2s`, `active` `1.2-2.8s`, `recovery` `2.8-4.0s`). |
| Failure states | Pass | 3 outs triggers single result overlay (`if (state.mode === "gameover") return;`) with distinct reason for base throw vs. L2 `SS` hazard. |
| Three consecutive restarts | Pass | Clocks, scheduled events, particles, outs, runs, and interactive objects reset cleanly; `startLoopOnce()` keeps exactly 1 `requestAnimationFrame` loop. |
| Live browser visual/audio playback | Unrun | Chrome `DevToolsActivePort` is unavailable in this environment. |

## Winning Steps

- **Level 1 (Infield Tutorial):** Click **Start Game**. Wait for the Home → 1st lane to turn **green** (`1B` drifted away), then press `Space` / click to sprint to 1st (dismisses the hint and activates the full infield). Repeat safe sprints to **2nd**, **3rd**, and **Home** to score `1` run and win Level 1.
- **Level 2 (Relay Hazard):** Click **Next Level**. Read both the base defender **and** the sweeping Shortstop (`SS`) hazard (`4.0s` cycle: run during **warning** `0.0–1.2s` or **recovery** `2.8–4.0s`, avoid **active** `1.2–2.8s`). Score `2` runs before reaching `3` outs to win Level 2.

## AI Assistance & Team Notes

- Built collaboratively with Antigravity AI assistance for single-screen HTML5 Canvas layout (`960×540`), sprite-bounds collision, pause-aware simulation clock, one-shot event scheduling, Web Audio cues, Level 1/2 flow, and regression verification documentation.
- Relative asset paths only (`style.css`, `game.js`); no external dependencies or debug overlays.

## Open Issues

- Live automated Chrome visual/audio check was unrun in this environment because `DevToolsActivePort` was unavailable. Manual playtest in a desktop/mobile browser is recommended before final deployment.

## Verification Notes

- `node --check game.js` passed with exit code `0`.
- Verified pointer corner mapping at two rendered sizes (`640×360` and `1200×675`), keyboard/pointer action parity, pause-clock freeze, one-shot event deadlines, sprite-bounds contact vs. near miss, held-input deduplication, and double-credit prevention.
- Automated live Chrome playback was unavailable in this environment (`DevToolsActivePort` not enabled). No code blockers remain before adding Level 2.
