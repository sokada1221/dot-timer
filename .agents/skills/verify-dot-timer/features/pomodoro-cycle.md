# Pomodoro cycle

Pomodoro cycle guides a user through alternating Focus, Short Break, and Long Break intervals with a subtle four-round indicator and a soft sage accent during breaks.

## Sub-features

- `pomo-switch-tab` switches from `Quick` to `Pomodoro` mode in the top segmented bar.
- `pomo-start-pause` starts and pauses the current Pomodoro phase without advancing the round.
- `pomo-skip-short-break` advances from `Focus` to `Short Break` with `5` dots (`5×1`) and sage accent (`data-break="true"`).
- `pomo-long-break-wrap` reaches `Long Break` (`15` dots, `5×3`) after the 4th Focus round and wraps back to Focus Round 1.

## How to get to it (user POV)

- Tap the `Pomodoro` tab in the top bar.
- Launch directly via `/?mode=pomodoro` (idle) or `/?mode=pomodoro&autostart=1` (running).

## Driving it with control-dot

Preconditions:

- `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` reports `"healthy": true`.
- Baseline state is restored with `control-dot.mjs browser reset-storage --run-id "$DOT_VERIFY_RUN_ID"` at viewport `412×915`.

- **Open Pomodoro tab.** Tap `Pomodoro`. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role tab --name "Pomodoro"`. `browser state` reports `phaseLabel: "Focus"`, `isBreak: false`, `display.dotCount: 25`, and `Start Focus` + `Skip to next phase` buttons appear.
- **Start Focus.** Tap `Start Focus`. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Start Focus"`. `browser state` shows `display.status: "running"`, `display.activeDots: 1`, and `localStorage.timerState.round: 1`.
- **Skip to Short Break.** Tap `Skip phase`. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Skip phase"`. `browser state` reports `phaseLabel: "Short Break"`, `isBreak: true`, `display.dotCount: 5`, `display.gridCols: "5"`, `display.gridRows: "1"`, and `Start Short Break` button appears.
- **Proof of Short Break.** Capture screenshot, ARIA snapshot, and state. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/pomodoro-cycle/short-break.png"`, `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser snapshot --aria --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/pomodoro-cycle/short-break.aria.txt"`, and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/pomodoro-cycle/short-break.state.json"`.
- **Advance to Long Break.** Click `Skip to next phase` six more times (`Short Break 1 → Focus 2 → Short Break 2 → Focus 3 → Short Break 3 → Focus 4 → Long Break`). After the 6th click, `browser state` reports `phaseLabel: "Long Break"`, `isBreak: true`, `display.dotCount: 15`, and `localStorage.timerState.round: 4`.
- **Wrap back to Round 1.** Click `Skip to next phase` once more. `browser state` reports `phaseLabel: "Focus"`, `isBreak: false`, and `localStorage.timerState.round: 1`.

## Gotchas

- The skip button's accessible name is `"Skip to next phase"` while idle, and `"Skip phase"` while running or paused. Use the matching name for the current state.
- Switching from `Pomodoro` back to `Quick` cancels any running Pomodoro countdown and resets to Quick idle mode.
