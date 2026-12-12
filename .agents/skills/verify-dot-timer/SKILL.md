---
name: verify-dot-timer
description: "Verify the Dot web app in headless Chrome at mobile viewports by launching an isolated preview build, running health checks, driving user flows, and capturing screenshots, ARIA snapshots, and localStorage state. Use after UI, timer engine, alert, ambient mode, or PWA changes."
---

# Verify Dot timer

Drive the built Dot web app in an isolated headless Chrome instance at the default mobile portrait viewport of `412x915` and capture reproducible user-level proof.

All commands assume the repository root `dot-timer` as the working directory and a unique `RUN_ID`, such as `export DOT_VERIFY_RUN_ID="run-$(date +%s)"`.

## Scope and prerequisites

- The primary target is the mobile web app (`src/App.tsx` and `dist/index.html`) at `412x915` portrait and `915x412` landscape viewports.
- Secondary targets are the web manifest (`dist/manifest.webmanifest`), Service Worker (`dist/sw.js`), and Android shortcut URLs (`/?start=25`, `/?start=5`, `/?mode=pomodoro&autostart=1`).
- Runtime prerequisites are Node 20 or newer (tested on Node 24 with built-in `fetch` and `WebSocket`), installed `node_modules` via `npm ci`, and a local Chrome or Chromium binary (override with `DOT_VERIFY_CHROME=/path/to/chrome`).
- Headless Chrome cannot create nested macOS Seatbelt sandbox extensions inside a restricted shell sandbox, and sandboxed shells block localhost CDP sockets and cross-sandbox PID signals. Run all `control-dot.mjs` commands (`launch`, `doctor`, `browser`, `cleanup`) in the same unsandboxed shell environment.
- Run `browser` commands serially within one `--run-id`, because they share one live browser tab. Pass distinct `--run-id` values for parallel sessions.
- Each `--run-id` gets its own ephemeral preview port, ephemeral CDP port, and disposable Chrome `--user-data-dir` under `/tmp/dot-timer-verify-<RUN_ID>/`, with fresh `localStorage` and no shared state with the user's browser or other runs.

## Launch

Build the production bundle so `vite-plugin-pwa` emits `manifest.webmanifest`, `registerSW.js`, and `sw.js`, then start an isolated `vite preview` server and headless Chrome session:

```bash
export DOT_VERIFY_RUN_ID="verify-$(date +%s)"
export DOT_EVIDENCE_DIR="/tmp/dot-timer-evidence/$DOT_VERIFY_RUN_ID"

.agents/skills/verify-dot-timer/scripts/control-dot.mjs launch \
  --run-id "$DOT_VERIFY_RUN_ID" \
  --evidence-dir "$DOT_EVIDENCE_DIR" \
  --rebuild
```

Launch is ready only when the command exits `0` and prints JSON containing `"ok": true`, `url`, `serverPid`, `chromePid`, `cdpPort`, and `gitRev`. The script waits for HTTP `200` on `/` containing `<title>Dot</title>`, HTTP `200` on `/manifest.webmanifest`, a live CDP page target, a `412x915` viewport, and `.app-shell` mounted in the DOM.

Never overwrite an existing live session. If `launch` reports a session is already running for that `--run-id`, run `cleanup` or pick a new `--run-id`. Always run `cleanup` when finished and after any failed iteration.

## Doctor

Run this read-only health check before driving the first feature and whenever the app behaves unexpectedly:

```bash
.agents/skills/verify-dot-timer/scripts/control-dot.mjs doctor \
  --run-id "$DOT_VERIFY_RUN_ID"
```

Doctor exits `0` with `"healthy": true` only when all eight checks pass:

1. `serverAlive` and `chromeAlive` confirm both tracked PIDs from `session.json` are running.
2. `gitRevMatch` confirms `git rev-parse --short HEAD` matches the revision the preview server was built from.
3. `indexOk` confirms `GET /` returns `200` with `<title>Dot</title>`.
4. `manifestOk` confirms `GET /manifest.webmanifest` returns `200` with `short_name: "Dot"`.
5. `swOk` confirms `GET /sw.js` returns `200`.
6. `cdpOk` confirms headless Chrome responds on the tracked `cdpPort` with a live page target.
7. `noPageErrors` confirms zero uncaught `error` or `unhandledrejection` events on the page.

If `gitRevMatch` is `false`, run `cleanup` and `launch --rebuild` before driving.

## Drive

Read [features/README.md](./features/README.md) first, then follow the matching feature recipe under `features/`:

- [Quick timer](./features/quick-timer.md) covers one-tap presets (`5`, `10`, `25`, `60`), the custom duration stepper, pause, resume, reset, and reload persistence.
- [Display views](./features/display-views.md) covers the 5-column and 10-column pixel grid, the minutes-only number view, tap-to-toggle, and persisted view preference.
- [Pomodoro cycle](./features/pomodoro-cycle.md) covers Focus, Short Break, and Long Break progression, round dots, the break accent, and skip and start controls.
- [Ambient and desk mode](./features/oled-ambient.md) covers manual and auto-dim black ambient mode, tap-to-wake without pausing, and portrait and landscape layouts.
- [Settings, alerts, and launcher shortcuts](./features/settings-and-shortcuts.md) covers the Settings dialog, alert presets and toggles, Pomodoro settings, and Android shortcut URLs (`/?start=25` and `/?mode=pomodoro&autostart=1`).

Drive only through real ARIA roles and accessible names:

```bash
# Click by ARIA role and accessible name
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click \
  --run-id "$DOT_VERIFY_RUN_ID" \
  --role button --name "Start 25 minute timer"

# Switch viewport to landscape
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser viewport 915 412 \
  --run-id "$DOT_VERIFY_RUN_ID"

# Navigate to a PWA launcher shortcut URL
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser open "/?start=25" \
  --run-id "$DOT_VERIFY_RUN_ID"

# Reload page to check localStorage wall-clock persistence
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reload \
  --run-id "$DOT_VERIFY_RUN_ID"

# Inspect live UI, persisted localStorage, and computed styles
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state \
  --run-id "$DOT_VERIFY_RUN_ID" \
  --path "$DOT_EVIDENCE_DIR/quick-timer/running.state.json"

# Reset to an empty-storage baseline between features
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reset-storage \
  --run-id "$DOT_VERIFY_RUN_ID"
```

## Evidence

Store all proof artifacts under `$DOT_EVIDENCE_DIR/<feature-id>/` (default `/tmp/dot-timer-evidence/<RUN_ID>/<feature-id>/`), outside `/tmp/dot-timer-verify-<RUN_ID>/` and outside the git tree.

Proof standards:

- Exercise the real user path with clicks, taps, reloads, and URL launches. Never call internal React setters or mutate `localStorage` to fake a transition.
- Capture both the action output and the resulting state:
  1. A PNG screenshot (`browser screenshot --path ...`) showing visual layout and app state.
  2. A live ARIA tree snapshot (`browser snapshot --aria --path ...`) showing accessible roles, names, and states.
  3. A state JSON file (`browser state --path ...`) showing DOM attributes, computed colors, `overflow.horizontal === false`, `pageErrors: []`, and persisted `localStorage` keys (`dot_timer_settings_v1` and `dot_timer_state_v1`).
- For settings or timer persistence, prove the persisted state with `browser reload` followed by `browser state`.
- Headless Chrome cannot play audible Web Audio chimes or run device vibration via `navigator.vibrate`. Verify the UI state, persisted `localStorage.settings.alerts`, and zero `pageErrors` on chime preview, and report physical audio and vibration output as unverified in headless Chrome.

## Cleanup

Tear down only the processes and scratch state owned by this run:

```bash
.agents/skills/verify-dot-timer/scripts/control-dot.mjs cleanup \
  --run-id "$DOT_VERIFY_RUN_ID"
```

- Kills only the exact `chromePid` and `serverPid` recorded in `/tmp/dot-timer-verify-<RUN_ID>/session.json`. Never kill processes by name with `pkill` or `killall`.
- Deletes `/tmp/dot-timer-verify-<RUN_ID>/`, including the disposable Chrome profile, logs, and `session.json`.
- Leaves `$DOT_EVIDENCE_DIR` intact. After `cleanup`, confirm proof artifacts still exist on disk with `ls -la "$DOT_EVIDENCE_DIR"`.

## Helpers

- `.agents/skills/verify-dot-timer/scripts/control-dot.mjs` is an executable Node 24 ESM CLI with no npm dependencies:
  - `launch [--run-id <id>] [--port <n>] [--cdp-port <n>] [--width <px>] [--height <px>] [--rebuild] [--evidence-dir <dir>]`
  - `doctor [--run-id <id>]`
  - `browser open <path>`
  - `browser reload`
  - `browser viewport <width> <height>`
  - `browser click --role <role> --name <accessible-name-or-/regex/>`
  - `browser set-range --name <slider-label> --value <number>`
  - `browser press --key <Key>`
  - `browser wait-for --role <role> --name <accessible-name> [--timeout <ms>]`
  - `browser state [--path <file.json>]`
  - `browser snapshot --aria [--path <file.aria.txt>]`
  - `browser screenshot --path <file.png>`
  - `browser reset-storage`
  - `cleanup [--run-id <id>]`
- Environment variables: `DOT_VERIFY_RUN_ID` (default `default`) and `DOT_VERIFY_CHROME` (explicit Chrome or Chromium binary path).
