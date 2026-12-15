# Quick timer

Quick timer lets a user start a countdown in one tap from four presets or a custom duration picker, pause, resume, reset, and keep wall-clock time across page reloads.

## Sub-features

- `quick-preset-start` starts a 5, 10, 25, or 60 minute countdown with one tap from idle.
- `quick-custom-duration` opens the inline stepper (`−5`, `−1`, `+1`, `+5`), adjusts duration from 1 to 120 minutes, and cancels or starts it.
- `quick-pause-resume` pauses a running countdown and resumes from the remaining wall-clock duration.
- `quick-reset` returns a running or paused countdown to the idle preset dock.
- `quick-reload-persist` restores an active countdown from `localStorage` after a full page reload without losing running status.

## How to get to it (user POV)

- Open Dot on the default `Quick` tab and tap `5 min`, `10 min`, `25 min`, or `60 min` in the bottom dock.
- Tap `+ set` in the bottom dock to open the custom stepper, adjust minutes, and tap `Start <N>m`.
- Launch directly via an Android shortcut URL (`/?start=25` or `/?start=5`).

## Driving it with control-dot

Preconditions:

- `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` reports `"healthy": true`.
- Baseline state is restored with `control-dot.mjs browser reset-storage --run-id "$DOT_VERIFY_RUN_ID"` at viewport `412x915`.

- **One-tap preset start.** Tap the 25-minute preset. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Start 25 minute timer"`. The bottom dock switches to `Reset timer` and `Pause timer`, and `browser state` shows `display.status: "running"`, `display.dotCount: 25`, `display.activeDots: 1`, and `localStorage.timerState.status: "running"`.
- **Pause and resume.** Pause then resume the countdown. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Pause timer"`, inspect `browser state` (`display.status: "paused"`, `phaseLabel: "Paused"`, `localStorage.timerState.endTime: null`), then run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Resume timer"`. The `Pause timer` button returns and `localStorage.timerState.endTime` is restored.
- **Reload persistence.** Reload while running. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reload --run-id "$DOT_VERIFY_RUN_ID"` followed by `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/quick-timer/reloaded.state.json"`. The app reopens with `display.status: "running"`, `Pause timer` visible, and `pageErrors: []`.
- **Reset to presets.** Tap reset. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Reset timer"`. The preset dock (`5`, `10`, `25`, `60`, `+ set`) reappears and `display.status` is `"idle"`.
- **Custom duration picker.** Open the custom picker, adjust from default `20m` to `26m`, and start it. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Custom duration"`, `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Increase 5 minutes"`, `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Increase 1 minute"`, and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Start 26m"`. `browser state` reports `display.dotCount: 26`, `display.gridCols: "6"`, `display.gridRows: "6"`, and `display.status: "running"`.
- **Proof.** Capture the running state and ARIA tree. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser snapshot --aria --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/quick-timer/running.aria.txt"` and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/quick-timer/running.png"`. Both show the active timer and zero overflow.

## Gotchas

- Leaving a running timer untouched for 15 seconds triggers auto-dim OLED ambient mode and covers controls with the wake overlay. Tap the wake overlay (`--role button --name "OLED ambient mode active"`) or disable auto-dim in Settings when stepping slowly through commands.
- The `Reset timer` button does not clear the last chosen duration; it resets to idle at that duration so the pixel matrix still previews that block size.
- Screen Wake Lock (`navigator.wakeLock`) may report `"Running"` instead of `"Awake"` in headless Chrome depending on document focus. Do not fail a run on `"Running"` versus `"Awake"` alone.
