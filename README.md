# Dot

Dot is a Pomodoro and interval timer web app with a pixel grid display and Web Audio chimes.

Open Dot at https://sokada1221.github.io/dot-timer/.

## Features

- Tap the timer display to switch between a 1-dot-per-minute pixel grid and a minutes-only number readout with no seconds. The grid arranges 1 to 120 minutes into a `k`-by-`k` square (`k = ceil(sqrt(N))`) with any empty slots at the top left.
- Start a 5, 10, 25, or 60 minute timer in one tap, set a custom length from 1 to 120 minutes, or switch to a configurable Focus, Short Break, and Long Break cycle.
- Use synthesized Web Audio chimes in Felt, Wood, or Bowl tones, vibration, or a silent display flash. Audio stays idle during a countdown so music keeps playing.
- Keep the screen awake with the Screen Wake Lock API in Firefox, Chrome, and Safari. Auto-dim fades controls onto a `#000000` black background and shifts the display by up to 7 pixels horizontally and 9 pixels vertically each minute to reduce burn-in on OLED screens.
- A Service Worker caches the app for offline use. Installing Dot on Android registers long-press shortcuts for `25m Focus`, `5m Break`, and `Pomodoro`.

## Install on Android

Use Chrome to install Dot as a standalone app.

1. Open https://sokada1221.github.io/dot-timer/ in Chrome.
2. Open the browser menu and tap Add to Home screen.
3. Choose Install when Chrome asks whether to install or create a shortcut.

Firefox on Android only adds a home-screen shortcut and cannot install Dot as a standalone app.

## Local development

```bash
npm install
npm run dev
```

## Verification

```bash
npm test
npm run build
npm run preview
```

## Deployment

Pushes to `main` run tests and deploy the app to GitHub Pages via `.github/workflows/deploy.yml`. To build for a custom subpath:

```bash
VITE_BASE_PATH=/dot-timer/ npm run build
```
