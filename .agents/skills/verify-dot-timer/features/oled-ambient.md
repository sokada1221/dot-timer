# OLED ambient & desk mode

OLED ambient mode turns the screen into a pure `#000000` black desk display with faded controls and dimmed pixels while a timer runs, waking controls on a single tap without pausing, and adapts cleanly to portrait and landscape desk stands.

## Sub-features

- `ambient-disabled-idle` keeps the OLED ambient moon button disabled while idle or paused.
- `ambient-manual-enter` switches immediately to pure `#000000` black, hides chrome (`opacity: 0`), updates `<meta name="theme-color">` to `#000000`, and dims dots.
- `ambient-tap-wake` restores interactive controls on the first tap without pausing or switching display views.
- `ambient-auto-dim` enters OLED ambient mode automatically after the configured idle delay (`10s`, `15s`, or `30s`) while running.
- `desk-landscape` reflows cleanly into a horizontal side-by-side desk layout at `915×412` with zero horizontal or vertical overflow.

## How to get to it (user POV)

- Start any timer and tap the moon icon (`Enter OLED ambient mode`) in the top bar.
- Start any timer with `Auto-dim OLED mode` enabled and leave the phone untouched for the dim delay (default `15s`).
- Rotate the phone to landscape (`915×412`) for desk-stand viewing.

## Driving it with control-dot

Preconditions:

- `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` reports `"healthy": true`.
- Baseline state is restored with `control-dot.mjs browser reset-storage --run-id "$DOT_VERIFY_RUN_ID"` at viewport `412×915`.

- **Start a session.** Tap `10 min`. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Start 10 minute timer"`. The `Enter OLED ambient mode` button becomes enabled.
- **Enter ambient manually.** Tap the moon icon. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "Enter OLED ambient mode"`. Wait ~600ms for the fade transition, then run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/oled-ambient/ambient.state.json"`. `ambient` is `true`, `backgroundColor` is `"rgb(0, 0, 0)"`, `themeColor` is `"#000000"`, and `topBarOpacity` is `"0"`.
- **Proof of OLED ambient.** Capture screenshot and ARIA tree. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/oled-ambient/ambient.png"` and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser snapshot --aria --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/oled-ambient/ambient.aria.txt"`. The ARIA snapshot includes `"OLED ambient mode active. Tap anywhere to wake controls."`.
- **Tap once to wake without pausing.** Tap the wake overlay. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click --run-id "$DOT_VERIFY_RUN_ID" --role button --name "OLED ambient mode active"`. `browser state` confirms `ambient: false`, `themeColor: "#121212"`, `display.status: "running"`, and `display.kind` is still `"pixels"`.
- **Landscape desk layout.** Switch viewport to Pixel landscape. Run `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser viewport 915 412 --run-id "$DOT_VERIFY_RUN_ID"`, capture `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/oled-ambient/landscape.state.json"` and `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser screenshot --run-id "$DOT_VERIFY_RUN_ID" --path "$DOT_EVIDENCE_DIR/oled-ambient/landscape.png"`. `overflow.horizontal` and `overflow.vertical` are both `false`.
- **Auto-dim verification (optional timing check).** Set dim delay to `10s` in Settings, close Settings while running, wait `11s` without interaction, and run `browser state`. `ambient` becomes `true` automatically.

## Gotchas

- `backgroundColor` and `topBarOpacity` animate over `500–600ms`. Wait ~600ms after clicking the moon button before capturing `ambient.png` and `ambient.state.json` so the screenshot shows settled pure black rather than mid-fade charcoal.
- Opening Settings or pausing the timer immediately exits ambient mode by design.
- Restore viewport back to `412 915` before moving to portrait feature recipes.
