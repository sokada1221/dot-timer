# Dot verification map

This directory is the maintained source for verifying the user-facing behavior of **Dot**. Read this index before driving the app, then follow the matching feature file as the recipe.

## Baseline preconditions

- Build and launch Dot with `.agents/skills/verify-dot-timer/scripts/control-dot.mjs launch --run-id "$DOT_VERIFY_RUN_ID" --evidence-dir "$DOT_EVIDENCE_DIR" --rebuild`.
- Use an isolated `--run-id` so each run gets its own preview port, CDP port, and disposable Chrome profile (empty `localStorage`).
- Keep default viewport at Pixel portrait `412×915` unless a recipe switches to landscape (`915×412`).
- Run `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` and require `"healthy": true` before driving.
- Never drive a browser or preview server that was not started by this verification run.

## Driving conventions

- Start every feature recipe from a clean baseline (`browser reset-storage` + `browser viewport 412 915`) unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names over CSS selectors or coordinates.
- Treat every command as literal; keep quoted accessible names and flags unchanged.
- Run all browser interactions through `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser ...`.
- Save proof artifacts under `$DOT_EVIDENCE_DIR/<feature-id>/` and never delete them during cleanup.

## Proof and skip reporting

- Capture both the action and the resulting state, not only the final screen.
- UI proof includes a PNG screenshot, an ARIA snapshot (`*.aria.txt`), and a state JSON (`*.state.json`) confirming zero page errors and zero unexpected overflow.
- Persistence proof includes `browser reload` followed by `browser state` verifying `localStorage` and restored UI state.
- Record the feature ID and entry point used with each artifact.
- Report an unreachable path (such as physical speaker playback, device vibration haptics, or OS lock-screen Doze behavior) explicitly with the concrete unmet prerequisite; never claim it passed in headless Chrome.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order:

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-dot` starts with `Preconditions:` and uses labeled bullets pairing each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation internals out of the map. Name only user paths, stable ARIA handles, required state, commands, and observable proof.

## Features

- [Quick timer](./quick-timer.md) covers 1-tap presets (`5`, `10`, `25`, `60`), custom durations (`1–120m`), pause/resume/reset, and reload persistence.
- [Display views](./display-views.md) covers adaptive 5-col / 10-col pixel grids, minutes-only number view, view toggling, and persisted display preference.
- [Pomodoro cycle](./pomodoro-cycle.md) covers switching to Pomodoro mode, Focus / Short Break / Long Break transitions, round dots, and break theme.
- [OLED ambient & desk mode](./oled-ambient.md) covers manual & auto-dim pure-black OLED ambient mode, tap-to-wake without pausing, and landscape desk layout.
- [Settings, alerts & launcher shortcuts](./settings-and-shortcuts.md) covers the Settings dialog, alert presets & preview, Pomodoro tuning, and Android PWA shortcut URLs.
