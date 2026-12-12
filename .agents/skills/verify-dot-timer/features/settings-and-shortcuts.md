# Settings, alerts & launcher shortcuts

Settings let a user customize gentle alert modes (chime tone/volume/preview, vibration, silent flash, 1-minute soft cue), Pomodoro lengths, and OLED dim delay, while PWA launcher shortcut URLs start sessions directly from the Android home screen.

## Sub-features

- `alert-quick-cycle` cycles the top-bar alert button across Soft chime → Vibrate only → Silent flash → Soft chime.
- `settings-alerts-persist` changes chime tone (`Felt` / `Wood` / `Bowl`), volume slider, and alert toggles, persisting across reload.
- `settings-pomodoro-live-idle` updates Pomodoro Focus/Break lengths and immediately refreshes an idle Pomodoro display.
- `settings-escape-close` closes the Settings dialog on `Escape` or the `Close settings` button.
- `shortcut-quick-start` launches `/?start=25` directly into a running 25m timer and strips the query string from the URL.
- `shortcut-pomodoro-autostart` launches `/?mode=pomodoro&autostart=1` directly into a running Pomodoro Focus round.

## How to get to it (user POV)

- Tap the alert icon in the top bar to cycle quick alert presets.
- Tap the settings sliders icon (`Open settings`) in the top bar.
- Long-press the installed Dot home-screen icon on Android and pick `25m Focus`, `5m Break`, or `Pomodoro` (equivalent to navigating to `/?start=25`, `/?start=5`, or `/?mode=pomodoro&autostart=1`).

## Driving it with control-dot

Preconditions:

- `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` reports `"healthy": true`.
- Baseline state is restored with `control-dot.mjs browser reset-storage --run-id "$DOT_VERIFY_RUN_ID"` at viewport `412×915`.

- **Cycle top-bar alert preset.** Tap the alert icon twice. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "/Alerts: soft chime/"`, check `browser state` (`localStorage.settings.alerts.chime: false`, `vibrate: true`), then run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "/Alerts: vibrate only/"`. `localStorage.settings.alerts` becomes `chime: false, vibrate: false, flash: true`.
- **Open Settings and tune alerts.** Open Settings, re-enable Soft chime, choose `Bowl`, adjust volume, and preview. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Open settings"`, `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role checkbox --name "Soft chime"`, `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Bowl"`, `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser set-range --run-id "$DOT_VERIFY_RUN_ID" --name "Volume" --value 0.4`, and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Preview"`. `browser state` shows `localStorage.settings.alerts.tone: "bowl"`, `volume: 0.4`, and `pageErrors: []`.
- **Proof of Settings.** Capture the open dialog. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/settings-and-shortcuts/settings.png"` and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser snapshot --aria --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/settings-and-shortcuts/settings.aria.txt"`.
- **Close with Escape and verify reload persistence.** Press `Escape` and reload. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser press --run-id "$DOT_VERIFY_RUN_ID" --key Escape` and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reload --run-id "$DOT_VERIFY_RUN_ID"`. `browser state` confirms `localStorage.settings.alerts.tone: "bowl"` and `volume: 0.4` survived reload.
- **Launcher shortcut `/?start=25`.** Open the shortcut URL. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser open "/?start=25" --run-id "$DOT_VERIFY_RUN_ID"` and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/settings-and-shortcuts/shortcut-25.state.json"`. `display.status` is `"running"`, `display.dotCount` is `25`, and `url` has no `?start=25` query string.
- **Launcher shortcut `/?mode=pomodoro&autostart=1`.** Open the Pomodoro shortcut. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser open "/?mode=pomodoro&autostart=1" --run-id "$DOT_VERIFY_RUN_ID"` and capture `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/settings-and-shortcuts/shortcut-pomo.state.json"`. `phaseLabel` is `"Focus"`, `display.status` is `"running"`, and the query string is stripped.

## Gotchas

- `Preview` synthesizes Web Audio in headless Chrome without audible speakers; verify `pageErrors: []` and persisted `alerts.tone`/`alerts.volume`, and report physical sound output as unverified in headless mode.
- `Background notification` requires browser notification permission; in headless Chrome the permission prompt is denied/default unless granted explicitly, so do not assert `alerts.notifications: true` unless permission is granted.
- Changing Pomodoro durations while a Pomodoro timer is already running or paused takes effect on the next phase or reset, not mid-countdown.
