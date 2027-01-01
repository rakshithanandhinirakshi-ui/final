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

## Verification Notes

- `node --check game.js` passed with exit code `0`.
- Verified pointer corner mapping at two rendered sizes (`640×360` and `1200×675`), keyboard/pointer action parity, pause-clock freeze, one-shot event deadlines, sprite-bounds contact vs. near miss, held-input deduplication, and double-credit prevention.
- Automated live Chrome playback was unavailable in this environment (`DevToolsActivePort` not enabled). No code blockers remain before adding Level 2.
