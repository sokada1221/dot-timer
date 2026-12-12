# Dot verification map

This directory documents how to verify the user-facing behavior of Dot. Read this index before driving the app, then follow the matching feature file as the recipe.

## Baseline preconditions

- Build and launch Dot with `.agents/skills/verify-dot-timer/scripts/control-dot.mjs launch --run-id "$DOT_VERIFY_RUN_ID" --evidence-dir "$DOT_EVIDENCE_DIR" --rebuild`.
- Use an isolated `--run-id` so each run gets its own preview port, CDP port, and disposable Chrome profile with empty `localStorage`.
- Keep the default viewport at mobile portrait `412x915` unless a recipe switches to landscape `915x412`.
- Run `control-dot.mjs doctor --run-id "$DOT_VERIFY_RUN_ID"` and require `"healthy": true` before driving.
- Never drive a browser or preview server that was not started by this verification run.

## Driving conventions

- Start every feature recipe from a clean baseline with `browser reset-storage` and `browser viewport 412 915` unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names over CSS selectors or coordinates.
- Treat every command as literal, keeping quoted accessible names and flags unchanged.
- Run all browser interactions through `.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser ...`.
- Save proof artifacts under `$DOT_EVIDENCE_DIR/<feature-id>/` and never delete them during cleanup.

## Proof and skip reporting

- Capture both the action and the resulting state, not only the final screen.
- UI proof includes a PNG screenshot, an ARIA snapshot (`*.aria.txt`), and a state JSON file (`*.state.json`) confirming zero page errors and zero unexpected overflow.
- Persistence proof includes `browser reload` followed by `browser state` checking `localStorage` and restored UI state.
- Record the feature ID and entry point used with each artifact.
- Report an unreachable path, such as physical speaker playback, device vibration, or OS lock-screen sleep behavior, with the unmet prerequisite. Never claim it passed in headless Chrome.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses four H2 sections in this order:

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-dot` starts with `Preconditions:` and uses labeled bullets pairing each user action with a command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation internals out of the map. Name only user paths, stable ARIA handles, required state, commands, and observable proof.

## Features

- [Quick timer](./quick-timer.md) covers one-tap presets (`5`, `10`, `25`, `60`), custom durations from 1 to 120 minutes, pause, resume, reset, and reload persistence.
- [Display views](./display-views.md) covers 5-column and 10-column pixel grids, minutes-only number view, view toggling, and persisted display preference.
- [Pomodoro cycle](./pomodoro-cycle.md) covers switching to Pomodoro mode, Focus, Short Break, and Long Break transitions, round dots, and the break theme.
- [Ambient and desk mode](./oled-ambient.md) covers manual and auto-dim black ambient mode, tap-to-wake without pausing, and landscape desk layout.
- [Settings, alerts, and launcher shortcuts](./settings-and-shortcuts.md) covers the Settings dialog, alert presets and preview, Pomodoro tuning, and Android PWA shortcut URLs.
