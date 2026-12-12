# Display views

Display views let a user switch cleanly between the 1-dot-per-minute adaptive pixel matrix and the minutes-only number view without interrupting a running timer or showing ticking seconds.

## Sub-features

- `view-adaptive-5col` renders `1–25` minute blocks with up to 5 columns (25m is 5×5; 5m is 5×1).
- `view-adaptive-10col` renders `26–120` minute blocks with 10 columns (60m is 10×6).
- `view-toggle-surface` switches between Pixel view and Minutes-only Number view by tapping the center display surface.
- `view-toggle-pill` switches between Pixel view and Minutes-only Number view by tapping the `Pixels` / `Minutes` pill below the frame.
- `view-no-seconds` displays only whole remaining minutes in Number view (no `MM:SS` countdown).
- `view-persist` preserves the chosen display mode in `localStorage` across page reloads.

## How to get to it (user POV)

- Tap anywhere on the square timer display surface while idle, running, or paused.
- Tap the pill button labeled `Pixels` or `Minutes` directly underneath the display frame.

## Driving it with control-dot

Preconditions:

- `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` reports `"healthy": true`.
- Baseline state is restored with `control-dot.mjs browser reset-storage --run-id "$DOT_VERIFY_RUN_ID"` at viewport `412×915`.

- **Adaptive 5×5 baseline.** Inspect initial Quick idle state with `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/pixels-25m.state.json"`. `display.kind` is `"pixels"`, `display.gridCols` is `"5"`, `display.gridRows` is `"5"`, and `display.dotCount` is `25`.
- **Adaptive 10×6 matrix.** Start a 60-minute block. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Start 60 minute timer"` and capture `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/pixels-60m.state.json"` plus `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/pixels-60m.png"`. `display.gridCols` is `"10"`, `display.gridRows` is `"6"`, `display.dotCount` is `60`, and `display.activeDots` is `1`.
- **Switch via display surface.** Tap the pixel surface. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "/Tap to switch to number view/"`. `browser state` reports `display.kind: "numbers"`, `display.status: "running"`, `display.ariaLabel` contains `"60 minutes remaining"`, and `localStorage.settings.displayMode` is `"numbers"`.
- **Confirm persistence across reload.** Reload the page. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reload --run-id "$DOT_VERIFY_RUN_ID"` and capture `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser snapshot --aria --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/numbers-60m.aria.txt"` plus `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/display-views/numbers-60m.png"`. Number view remains active, the timer is still running, and no colon/seconds string appears.
- **Switch back via view pill.** Tap the pill button. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Switch to pixel view"`. `browser state` returns to `display.kind: "pixels"` and `localStorage.settings.displayMode: "pixels"`.

## Gotchas

- Clicking the display surface while OLED ambient mode is active wakes the controls instead of toggling the view; wake ambient mode first before toggling.
- Wait fewer than 60 seconds after starting `60 min` if asserting `"60 minutes remaining"`, because remaining minutes use ceiling rounding (`59:59` still shows `60`, dropping to `59` at `59:00`).
