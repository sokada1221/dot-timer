# Dot — Minimal Pomodoro Timer (PWA)

A calm, phone-first Pomodoro and interval timer with a dot-matrix display and gentle alerts.

## Features
- **Pixel View (default) & Minutes-Only Number View:** Tap the timer face to switch between 1-dot-per-minute pixels (adaptive 5-wide for ≤25m, 10-wide for 26–120m) and minutes-only numbers without ticking seconds.
- **Quick Presets & Pomodoro Cycle:** One-tap `5`, `10`, `25`, `60` minute blocks plus custom durations (`1–120m`), or switch to a configurable Focus / Short Break / Long Break cycle.
- **Gentle Alerts:** Synthesized Web Audio chimes (*Felt*, *Wood*, *Bowl*), soft vibration, and silent pixel-flash. Audio stays idle while counting down so your music plays undisturbed.
- **Desk & OLED Ambient Mode:** Keeps the screen awake via the Screen Wake Lock API (Firefox, Chrome, Safari) and auto-dims into pure `#000000` OLED black with slow pixel drift to guard OLED screens.
- **Offline PWA & Android Shortcuts:** Works offline via Service Worker and defines Android long-press shortcuts (`25m Focus`, `5m Break`, `Pomodoro`).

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

## Hosting Later (HTTPS Required for PWA Install)

The static `dist/` output uses relative asset and Service Worker paths (`base: './'`), so it deploys unchanged to Cloudflare Pages, Vercel, Netlify, or GitHub Pages subpaths. To pin an explicit base path, set `VITE_BASE_PATH` before building:

```bash
VITE_BASE_PATH=/dot-timer/ npm run build
```
