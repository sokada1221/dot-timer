---
name: verify-wake-lock-formal
description: "Formally model-check Dot's screen wake lock lifecycle (src/services/wakeLock.ts and its caller effect in src/App.tsx) in TLA+ with TLC via /statechart. Use before or after changing wake lock acquisition, release, visibilitychange re-acquire, unmount cleanup, or the wake-lock effect in App.tsx."
---

# Verify Wake Lock Lifecycle (Formal Model Check)

Model-checks every interleaving of async screen wake lock requests, releases, tab visibility changes, and unmounts in `createWakeLockController` using TLA+ and TLC.

## Coverage & Sync Record

Check `git diff <sync_commit>..HEAD -- src/services/wakeLock.ts src/App.tsx` to see whether a change touches verified code.

- **Sync commit:** `4902c1c`
- **Model files:**
  - Spec: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.tla`
  - Config: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.cfg`
  - Plain-English view: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.view.mjs`
- **Covered code:**
  - `src/services/wakeLock.ts` — `createWakeLockController` (`acquire`, `releaseSentinel`, `syncStatus`, `handleVisibilityChange`, `enable`, `disable`, `dispose`, lines 21–195)
  - `src/App.tsx` — controller mount/unmount effect (`useEffect` creating and disposing `wakeLockRef.current`, lines 110–118) and wake-lock sync effect (`useEffect` calling `controller.enable()` / `controller.disable()` on `timer.status` and `settings.keepScreenAwake`, lines 219–229)

| TLA+ element | Code anchor |
| :--- | :--- |
| `desired`, `sentinel`, `disposed`, `reqInFlight`, `staleGen` | `src/services/wakeLock.ts:26-31` |
| `uiActive` (`syncStatus`) | `src/services/wakeLock.ts:39-48` (`setWakeLockActive` in `src/App.tsx:78,111`) |
| `Enable` | `src/App.tsx:224-225` → `src/services/wakeLock.ts:157-166`, `61-90` up to `await request('screen')` |
| `RequestResolves` | `src/services/wakeLock.ts:90,102-127` continuation after `await request('screen')` |
| `RequestRejects` | `src/services/wakeLock.ts:90-99` `catch` branch (with `requestGen` retry) |
| `DisableStart` | `src/App.tsx:226-227` → `src/services/wakeLock.ts:167-177` up to `await releaseSentinel(current)` |
| `ReleaseCompletes` | `src/services/wakeLock.ts:50-59`, `104-106`, `175-177` continuation after `await target.release()` |
| `PageHide` | Browser drops active wake locks on hide and invokes `'release'` listeners (`src/services/wakeLock.ts:120-125`) |
| `PageShow` | `src/services/wakeLock.ts:141-148` `visibilitychange` listener |
| `Dispose` | `src/App.tsx:113-117` → `src/services/wakeLock.ts:179-193` |

## Properties Checked

1. **`NoLeakedLock`** — Every active OS wake lock stays referenced by `sentinel` or an in-flight `release()` call.
   - *Harm if broken:* An active OS `WakeLockSentinel` loses its only JS reference and cannot be released by `disable()` or `dispose()`, keeping the Pixel screen awake until the tab is closed.
2. **`NoZombieWakeLock`** — When `desired` is false and no `release()` call is still running, no OS wake lock remains held.
   - *Harm if broken:* Pausing, resetting, disabling "Keep screen awake", or unmounting leaves the phone screen locked awake indefinitely, draining battery and risking OLED burn-in.
3. **`StatusMatchesLockWhenSettled`** — When mounted and no acquire or release call is in flight, the UI `"Awake"` flag (`wakeLockActive`) matches whether an OS wake lock is actually held.
   - *Harm if broken:* The UI tells the user the screen is `"Awake"` when it will sleep, or hides `"Awake"` while the screen is still locked awake.

`TypeOK` and `NoDeadlock` are also checked on every run.

## Bounds, Assumptions & Out-of-Scope

- **Bounds (`WakeLock.cfg`):** `MaxLocks = 2` distinct `WakeLockSentinel` objects minted; `MaxInFlight = 2` upper bound on `reqInFlight` (the controller now holds at most 1 in-flight request via single-flight deduplication); overlapping `release()` calls are modeled as a subset `relInFlight` of `1..MaxLocks`.
- **Assumptions:** Matches the `App.tsx` caller contract where `enable()` runs when transitioning into desired state and `disable()` runs when leaving it. Models the W3C Screen Wake Lock rule that the browser only grants a lock while `document.visibilityState === 'visible'` and releases active locks when hidden.
- **Not covered:** Unsupported browsers (`navigator.wakeLock` missing), OS battery-saver throttling outside visibility changes, or React render-cycle scheduling in `App.tsx`.

## How to Run the Check

Run the pstack `/statechart` skill on the spec, config, and view files listed above, directing its output to a scratch directory outside this repository (never inside the checkout). Read `/statechart`'s `report.md` and `chart.mmd` to see whether every rule holds or to inspect the shortest plain-English counterexample for each failing rule.

## Telling a Real Bug from Modeling Drift

1. **Before judging a failure, check sync:** Diff `src/services/wakeLock.ts` and `src/App.tsx` against the sync commit above. If the code changed without updating `WakeLock.tla`, update `WakeLock.tla` directly from the code first (one JS synchronous turn between `await` points = one TLA+ action), then rerun `/statechart`.
2. **Replay every counterexample against real code:** Drive `createWakeLockController` with a deferred fake `navigator.wakeLock.request` following each step in the `/statechart` counterexample.
   - If a step cannot happen in real JS/DOM, the model has a modeling error—tighten `WakeLock.tla` to match the code and rerun.
   - If every step reproduces against real `src/services/wakeLock.ts`, it is a real bug. Report it honestly; never weaken an invariant or the model to make a failing check pass.

## Updating After an Intended Change

1. Update `WakeLock.tla` (and `WakeLock.view.mjs` if user-facing states or steps changed) so every action and comment matches the new code.
2. Run `/statechart` and verify the result. If the check now passes, test that it can still fail by temporarily removing one guard in a scratch edit, verifying `/statechart` catches the break, and reverting the scratch edit.
3. Update the **Sync commit** and **Known Findings** below only after confirming `WakeLock.tla` accurately describes the code at the new commit.

## Known Findings at Sync Commit `4902c1c`

All five properties (`TypeOK`, `NoDeadlock`, `NoLeakedLock`, `NoZombieWakeLock`, `StatusMatchesLockWhenSettled`) hold (250 states, 984 transitions in TLC).

The three bugs previously found at `0b231b2` are fixed and covered by Vitest regression tests in `src/services/__tests__/wakeLock.test.ts`:

- **`NoZombieWakeLock`:** `acquire()` now re-checks `disposed || !desired || !isVisible()` after `await navigator.wakeLock.request('screen')` and releases cancelled locks immediately.
- **`NoLeakedLock`:** Single-flight `acquireInFlight` coalesces concurrent `enable()` and `visibilitychange` acquisitions so two `request('screen')` calls cannot race and overwrite `sentinel`.
- **`StatusMatchesLockWhenSettled`:** `syncStatus()` derives UI state from `isActive()` after every async settlement (and stops notifying after `dispose()`), so stale rejections and slow `release()` calls cannot overwrite `wakeLockActive` while a newer lock is held.
