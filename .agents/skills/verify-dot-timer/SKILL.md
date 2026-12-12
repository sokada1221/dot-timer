---
name: verify-dot-timer
description: "Verify the Dot minimal Pomodoro PWA in real headless Chrome at mobile Pixel viewports — launch an isolated preview build, health-check it, drive user flows, and capture screenshots, ARIA snapshots, and localStorage proof. Use after UI, timer engine, alert, OLED ambient, or PWA changes."
---

# Verify Dot Timer

Drive the real built **Dot** PWA in an isolated headless Chrome instance (default Pixel portrait `412×915`) and capture reproducible user-level proof.

All commands assume the repository root (`dot-timer`) as the working directory and a unique `RUN_ID` (for example `export DOT_VERIFY_RUN_ID="run-$(date +%s)"`).

## Surface & Prerequisites

- **Primary surface:** Mobile-first web PWA (`src/App.tsx`, `dist/index.html`) targeting Pixel portrait (`412×915`) and landscape (`915×412`).
- **Secondary surfaces:** PWA manifest (`dist/manifest.webmanifest`), Service Worker (`dist/sw.js`), and Android home-screen shortcut URLs (`/?start=25`, `/?start=5`, `/?mode=pomodoro&autostart=1`).
- **Runtime prerequisites:** Node 20+ (tested on Node 24, uses built-in `fetch` and `WebSocket`), `node_modules` installed (`npm ci`), and a local Chrome/Chromium binary (override with `DOT_VERIFY_CHROME=/path/to/chrome`).
- **macOS sandbox note:** Headless Chrome cannot create nested macOS Seatbelt sandbox extensions inside a restricted shell sandbox, and sandboxed shells block localhost CDP sockets and cross-sandbox PID signals. Run all `control-dot.mjs` commands (`launch`, `doctor`, `browser`, `cleanup`) in the same unsandboxed shell environment.
- **Serial driving per run:** Run `browser` commands serially within a `--run-id` (they share one live browser tab); use distinct `--run-id` values if running parallel sessions.
- **Isolation:** Every `--run-id` gets its own ephemeral preview port, ephemeral CDP port, and disposable Chrome `--user-data-dir` under `/tmp/dot-timer-verify-<RUN_ID>/` (fresh `localStorage`, zero shared state with the user's browser or concurrent runs).

## Launch

Build the production PWA bundle (required so `vite-plugin-pwa` emits `manifest.webmanifest`, `registerSW.js`, and `sw.js`) and start an isolated `vite preview` server + headless Chrome session:

```bash
export DOT_VERIFY_RUN_ID="verify-$(date +%s)"
export DOT_EVIDENCE_DIR="/tmp/dot-timer-evidence/$DOT_VERIFY_RUN_ID"

.agents/skills/verify-dot-timer/scripts/control-dot.mjs launch \
  --run-id "$DOT_VERIFY_RUN_ID" \
  --evidence-dir "$DOT_EVIDENCE_DIR" \
  --rebuild
```

Launch is **ready** only when the command exits `0` and prints JSON with `"ok": true`, `url`, `serverPid`, `chromePid`, `cdpPort`, and `gitRev`. Internally it waits for HTTP `200` on `/` (containing `Dot — Minimal Timer`), HTTP `200` on `/manifest.webmanifest`, live CDP page target, mobile `412×915` viewport setup, and `.app-shell` mounted in the DOM.

Refuse to overwrite an existing live session: if `launch` reports a session is already running for that `--run-id`, run `cleanup` or pick a new `--run-id`. Always run `cleanup` when finished (and after any failed iteration).

## Doctor

Run this read-only health check before driving the first feature and any time the app behaves unexpectedly:

```bash
.agents/skills/verify-dot-timer/scripts/control-dot.mjs doctor \
  --run-id "$DOT_VERIFY_RUN_ID"
```

Doctor exits `0` (`"healthy": true`) only when all eight checks pass:

1. `serverAlive` and `chromeAlive` — both tracked PIDs from `session.json` are still running.
2. `gitRevMatch` — `git rev-parse --short HEAD` matches the revision the preview server was built from.
3. `indexOk` — `GET /` returns `200` with `Dot — Minimal Timer`.
4. `manifestOk` — `GET /manifest.webmanifest` returns `200` with `short_name: "Dot"`.
5. `swOk` — `GET /sw.js` returns `200`.
6. `cdpOk` — headless Chrome responds on the session's tracked `cdpPort` with a live page target.
7. `noPageErrors` — zero uncaught `error` or `unhandledrejection` events recorded on the page.

If `gitRevMatch` is `false`, run `cleanup` and `launch --rebuild` before driving.

## Drive

Read [features/README.md](./features/README.md) first, then follow the matching feature recipe under `features/`:

- [Quick timer](./features/quick-timer.md) — 1-tap presets (`5`, `10`, `25`, `60`), custom duration stepper, pause/resume/reset, reload persistence.
- [Display views](./features/display-views.md) — adaptive 5-col / 10-col pixel matrix, minutes-only number view, tap-to-toggle, persisted view preference.
- [Pomodoro cycle](./features/pomodoro-cycle.md) — Focus, Short Break, Long Break progression, round dots, sage break accent, skip/start controls.
- [OLED ambient & desk mode](./features/oled-ambient.md) — manual & auto-dim pure-black OLED mode, tap-to-wake without pausing, portrait & landscape ergonomics.
- [Settings, alerts & launcher shortcuts](./features/settings-and-shortcuts.md) — Settings dialog, alert presets & toggles, Pomodoro config, Android shortcut URLs (`/?start=25`, `/?mode=pomodoro&autostart=1`).

Drive only through real ARIA roles and accessible names:

```bash
# Click by ARIA role + accessible name
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser click \
  --run-id "$DOT_VERIFY_RUN_ID" \
  --role button --name "Start 25 minute timer"

# Switch viewport (e.g., Pixel landscape)
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser viewport 915 412 \
  --run-id "$DOT_VERIFY_RUN_ID"

# Navigate to a PWA launcher shortcut URL
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser open "/?start=25" \
  --run-id "$DOT_VERIFY_RUN_ID"

# Reload page to prove localStorage wall-clock persistence
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reload \
  --run-id "$DOT_VERIFY_RUN_ID"

# Inspect live UI + persisted localStorage + computed OLED styles
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser state \
  --run-id "$DOT_VERIFY_RUN_ID" \
  --path "$DOT_EVIDENCE_DIR/quick-timer/running.state.json"

# Reset back to clean empty-storage baseline between features
.agents/skills/verify-dot-timer/scripts/control-dot.mjs browser reset-storage \
  --run-id "$DOT_VERIFY_RUN_ID"
```

## Evidence

Store all proof artifacts under `$DOT_EVIDENCE_DIR/<feature-id>/` (default `/tmp/dot-timer-evidence/<RUN_ID>/<feature-id>/`), **outside** the run's scratch directory `/tmp/dot-timer-verify-<RUN_ID>/` and outside the git tree.

Proof standards:

- Exercise the real user path (clicks, taps, reloads, URL launches) — never call internal React setters or mutate `localStorage` to fake a transition.
- Capture **both** the action output and the resulting state:
  1. PNG screenshot (`browser screenshot --path ...`) showing visual layout and app identity.
  2. Live ARIA tree snapshot (`browser snapshot --aria --path ...`) showing accessible roles, names, and states.
  3. State JSON (`browser state --path ...`) proving DOM attributes, computed colors, `overflow.horizontal === false`, `pageErrors: []`, and real persisted side effects in `localStorage` (`dot_timer_settings_v1`, `dot_timer_state_v1`).
- For settings or timer persistence, prove the persisted side effect with `browser reload` followed by `browser state`.
- Audio chime synthesis (Web Audio API) and device haptics (`navigator.vibrate`) cannot be physically heard or felt in headless Chrome; verify the UI state, persisted `localStorage.settings.alerts`, and zero `pageErrors` on chime preview, and report hardware audio/vibration output as unverified in headless Chrome.

## Cleanup

Tear down only the processes and scratch state owned by this run:

```bash
.agents/skills/verify-dot-timer/scripts/control-dot.mjs cleanup \
  --run-id "$DOT_VERIFY_RUN_ID"
```

- Kills only the exact `chromePid` and `serverPid` recorded in `/tmp/dot-timer-verify-<RUN_ID>/session.json` — never kills by process name (`pkill`/`killall`).
- Deletes `/tmp/dot-timer-verify-<RUN_ID>/` (disposable Chrome profile, logs, `session.json`).
- **Never deletes** `$DOT_EVIDENCE_DIR`. After `cleanup`, always confirm proof artifacts still exist on disk (`ls -la "$DOT_EVIDENCE_DIR"`).

## Helpers

- **`.agents/skills/verify-dot-timer/scripts/control-dot.mjs`** (executable Node 24 ESM CLI, zero npm dependencies):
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
- Environment variables: `DOT_VERIFY_RUN_ID` (default `default`), `DOT_VERIFY_CHROME` (explicit Chrome/Chromium binary path).
