---
name: verify-wake-lock-formal
description: "Formally model-check Dot's screen wake lock lifecycle (src/services/wakeLock.ts and its caller effect in src/App.tsx) in TLA+ with TLC via /statechart. Use before or after changing wake lock acquisition, release, visibilitychange re-acquire, unmount cleanup, or the wake-lock effect in App.tsx."
---

# Verify wake lock lifecycle

Model-checks every interleaving of async screen wake lock requests, releases, tab visibility changes, and unmounts in `createWakeLockController` using TLA+ and TLC.

## Coverage and sync record

Check `git diff <sync_commit>..HEAD -- src/services/wakeLock.ts src/App.tsx` to see whether a change touches verified code.

- Sync commit is `4902c1c`.
- Model files:
  - Spec: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.tla`
  - Config: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.cfg`
  - Plain-English view: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.view.mjs`
- Covered code:
  - `src/services/wakeLock.ts` (`createWakeLockController`: `acquire`, `releaseSentinel`, `syncStatus`, `handleVisibilityChange`, `enable`, `disable`, `dispose`, lines 21 to 195)
  - `src/App.tsx` (controller mount and unmount `useEffect` on lines 110 to 118, and wake-lock sync `useEffect` on lines 219 to 229)

| TLA+ element | Code anchor |
| :--- | :--- |
| `desired`, `sentinel`, `disposed`, `reqInFlight`, `staleGen` | `src/services/wakeLock.ts:26-31` |
| `uiActive` (`syncStatus`) | `src/services/wakeLock.ts:39-48` (`setWakeLockActive` in `src/App.tsx:78,111`) |
| `Enable` | `src/App.tsx:224-225` calls `src/services/wakeLock.ts:157-166`, `61-90` up to `await request('screen')` |
| `RequestResolves` | `src/services/wakeLock.ts:90,102-127` continuation after `await request('screen')` |
| `RequestRejects` | `src/services/wakeLock.ts:90-99` `catch` branch with `requestGen` retry |
| `DisableStart` | `src/App.tsx:226-227` calls `src/services/wakeLock.ts:167-177` up to `await releaseSentinel(current)` |
| `ReleaseCompletes` | `src/services/wakeLock.ts:50-59`, `104-106`, `175-177` continuation after `await target.release()` |
| `PageHide` | Browser drops active wake locks on hide and invokes `'release'` listeners (`src/services/wakeLock.ts:120-125`) |
| `PageShow` | `src/services/wakeLock.ts:141-148` `visibilitychange` listener |
| `Dispose` | `src/App.tsx:113-117` calls `src/services/wakeLock.ts:179-193` |

## Properties checked

1. `NoLeakedLock` requires every active OS wake lock to stay referenced by `sentinel` or an in-flight `release()` call. If broken, an active OS `WakeLockSentinel` loses its only JS reference and cannot be released by `disable()` or `dispose()`, keeping the screen awake until the tab closes.
2. `NoZombieWakeLock` requires no OS wake lock to stay held when `desired` is false and no `release()` call is running. If broken, pausing, resetting, disabling "Keep screen awake", or unmounting leaves the screen locked awake, draining battery and risking OLED burn-in.
3. `StatusMatchesLockWhenSettled` requires the UI `"Awake"` flag (`wakeLockActive`) to match whether an OS wake lock is held when mounted and no acquire or release call is in flight. If broken, the UI tells the user the screen is `"Awake"` when it will sleep, or hides `"Awake"` while the screen is still locked awake.

`TypeOK` and `NoDeadlock` also run on every check.

## Bounds, assumptions, and out of scope

- `WakeLock.cfg` bounds the model to `MaxLocks = 2` distinct `WakeLockSentinel` objects and `MaxInFlight = 2` concurrent requests (the controller holds at most 1 in-flight request via single-flight deduplication). Overlapping `release()` calls are modeled as a subset `relInFlight` of `1..MaxLocks`.
- The model matches the `App.tsx` caller contract where `enable()` runs when entering the desired state and `disable()` runs when leaving it. It follows the W3C Screen Wake Lock rule that the browser only grants a lock while `document.visibilityState === 'visible'` and releases active locks when hidden.
- Unsupported browsers without `navigator.wakeLock`, OS battery-saver throttling outside visibility changes, and React render-cycle scheduling in `App.tsx` are out of scope.

## How to run the check

Run the pstack `/statechart` skill on the spec, config, and view files listed above, writing its output to a scratch directory outside this repository. Read `report.md` and `chart.mmd` to see whether every rule holds or to inspect the shortest counterexample for any failing rule.

## Telling a real bug from modeling drift

1. Before judging a failure, diff `src/services/wakeLock.ts` and `src/App.tsx` against the sync commit above. If the code changed without updating `WakeLock.tla`, update `WakeLock.tla` from the code first so each JS synchronous turn between `await` points maps to one TLA+ action, then rerun `/statechart`.
2. Replay every counterexample against real code by driving `createWakeLockController` with a deferred fake `navigator.wakeLock.request` following each step in the `/statechart` counterexample.
   - If a step cannot happen in real JS or DOM, the model drifted. Tighten `WakeLock.tla` to match the code and rerun.
   - If every step reproduces against `src/services/wakeLock.ts`, it is a real bug. Report it without weakening an invariant or the model to make a failing check pass.

## Updating after an intended change

1. Update `WakeLock.tla` and `WakeLock.view.mjs` (if user-facing states or steps changed) so every action and comment matches the new code.
2. Run `/statechart` and verify the result. If the check passes, test that it can still fail by removing one guard in a scratch edit, verifying `/statechart` catches the break, and reverting the scratch edit.
3. Update the sync commit and known findings below only after confirming `WakeLock.tla` describes the code at the new commit.

## Known findings at sync commit `4902c1c`

All five properties (`TypeOK`, `NoDeadlock`, `NoLeakedLock`, `NoZombieWakeLock`, `StatusMatchesLockWhenSettled`) hold across 250 states and 984 transitions in TLC.

The three bugs found at `0b231b2` are fixed and covered by Vitest regression tests in `src/services/__tests__/wakeLock.test.ts`:

- `NoZombieWakeLock` holds because `acquire()` re-checks `disposed || !desired || !isVisible()` after `await navigator.wakeLock.request('screen')` and releases cancelled locks immediately.
- `NoLeakedLock` holds because single-flight `acquireInFlight` coalesces concurrent `enable()` and `visibilitychange` acquisitions so two `request('screen')` calls cannot race and overwrite `sentinel`.
- `StatusMatchesLockWhenSettled` holds because `syncStatus()` derives UI state from `isActive()` after every async settlement and stops notifying after `dispose()`, so stale rejections and slow `release()` calls cannot overwrite `wakeLockActive` while a newer lock is held.
