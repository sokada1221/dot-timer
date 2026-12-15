# Display views

Display views let a user switch between the 1-dot-per-minute nearest-square pixel grid and the minutes-only number view without interrupting a running timer or showing ticking seconds.

## Sub-features

- `view-nearest-square` arranges 1 to 120 minute blocks in a `k`-by-`k` square grid (`k = ceil(sqrt(N))`) with all `k * k - N` empty slots at the top left (5m is 3x3, 10m is 4x4, 25m is 5x5, 26m is 6x6, 60m is 8x8).
- `view-toggle-surface` switches between Pixel view and Minutes-only Number view by tapping the center timer display.
- `view-toggle-pill` switches between Pixel view and Minutes-only Number view by tapping the `Pixels` or `Minutes` pill below the frame.
- `view-no-seconds` displays only whole remaining minutes in Number view with no `MM:SS` countdown.
- `view-persist` preserves the chosen display mode in `localStorage` across page reloads.

## How to get to it (user POV)

- Tap anywhere on the square timer display while idle, running, or paused.
- Tap the pill button labeled `Pixels` or `Minutes` directly underneath the display frame.

## Driving it with control-dot

Preconditions:

- `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` reports `"healthy": true`.
- Baseline state is restored with `control-dot.mjs browser reset-storage --run-id "$DOT_VERIFY_RUN_ID"` at viewport `412x915`.

- **Nearest-square 5x5 baseline.** Inspect initial Quick idle state with `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/pixels-25m.state.json"`. `display.kind` is `"pixels"`, `display.gridCols` is `"5"`, `display.gridRows` is `"5"`, and `display.dotCount` is `25`.
- **Nearest-square 8x8 matrix.** Start a 60-minute block. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Start 60 minute timer"` and capture `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/pixels-60m.state.json"` plus `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/pixels-60m.png"`. `display.gridCols` is `"8"`, `display.gridRows` is `"8"`, `display.dotCount` is `60`, and `display.activeDots` is `1`.
- **Switch via timer display.** Tap the pixel display. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "/Tap to switch to number view/"`. `browser state` reports `display.kind: "numbers"`, `display.status: "running"`, `display.ariaLabel` contains `"60 minutes remaining"`, and `localStorage.settings.displayMode` is `"numbers"`.
- **Confirm persistence across reload.** Reload the page. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reload --run-id "$DOT_VERIFY_RUN_ID"` and capture `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser snapshot --aria --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/numbers-60m.aria.txt"` plus `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/numbers-60m.png"`. Number view remains active, the timer is still running, and no colon or seconds string appears.
- **Switch back via view pill.** Tap the pill button. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Switch to pixel view"`. `browser state` returns to `display.kind: "pixels"` and `localStorage.settings.displayMode: "pixels"`.

## Gotchas

- Clicking the display while OLED ambient mode is active wakes the controls instead of toggling the view. Wake ambient mode before toggling.
- Wait fewer than 60 seconds after starting `60 min` if asserting `"60 minutes remaining"`, because remaining minutes use ceiling rounding (`59:59` still shows `60`, dropping to `59` at `59:00`).
