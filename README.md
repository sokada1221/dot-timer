# Dot — Minimal Pomodoro Timer (PWA)

A calm, phone-first Pomodoro and interval timer with a dot-matrix display and gentle alerts.

Live app: https://sokada1221.github.io/dot-timer/

## Features
- **Pixel View (default) & Minutes-Only Number View:** Tap the timer face to switch between 1-dot-per-minute pixels (adaptive 5-wide for ≤25m, 10-wide for 26–120m) and minutes-only numbers without ticking seconds.
- **Quick Presets & Pomodoro Cycle:** One-tap `5`, `10`, `25`, `60` minute blocks plus custom durations (`1–120m`), or switch to a configurable Focus / Short Break / Long Break cycle.
- **Gentle Alerts:** Synthesized Web Audio chimes (*Felt*, *Wood*, *Bowl*), soft vibration, and silent pixel-flash. Audio stays idle while counting down so your music plays undisturbed.
- **Desk & OLED Ambient Mode:** Keeps the screen awake via the Screen Wake Lock API (Firefox, Chrome, Safari) and auto-dims into pure `#000000` OLED black with slow pixel drift to guard OLED screens.
- **Offline PWA & Android Shortcuts:** Works offline via Service Worker and defines Android long-press shortcuts (`25m Focus`, `5m Break`, `Pomodoro`).

## Install on Android (Pixel)
1. Open https://sokada1221.github.io/dot-timer/ in **Firefox** or **Chrome**.
2. Open the browser menu (⋮) and tap **Install** (or **Add to Home screen**).

## Local Development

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

Pushes to `main` run tests and deploy the static PWA to GitHub Pages via `.github/workflows/deploy.yml`. To build locally for a custom subpath:

```bash
VITE_BASE_PATH=/dot-timer/ npm run build
```
