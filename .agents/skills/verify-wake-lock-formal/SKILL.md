---
name: verify-wake-lock-formal
description: "Formally model-check Dot's screen wake lock lifecycle (src/services/wakeLock.ts and its caller effect in src/App.tsx) in TLA+ with TLC via /statechart. Use before or after changing wake lock acquisition, release, visibilitychange re-acquire, unmount cleanup, or the wake-lock effect in App.tsx."
---

# Verify Wake Lock Lifecycle (Formal Model Check)

Model-checks every interleaving of async screen wake lock requests, releases, tab visibility changes, and unmounts in `createWakeLockController` using TLA+ and TLC.

## Coverage & Sync Record

Check `git diff <sync_commit>..HEAD -- src/services/wakeLock.ts src/App.tsx` to see whether a change touches verified code.

- **Sync commit:** `0b231b2`
- **Model files:**
  - Spec: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.tla`
  - Config: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.cfg`
  - Plain-English view: `.agents/skills/verify-wake-lock-formal/specs/WakeLock.view.mjs`
- **Covered code:**
  - `src/services/wakeLock.ts` — `createWakeLockController` (`acquire`, `handleVisibilityChange`, `enable`, `disable`, `dispose`, lines 9–92)
  - `src/App.tsx` — wake-lock lifecycle effect (`useEffect` calling `controller.enable()` / `controller.disable()` on `timer.status` and `settings.keepScreenAwake`, lines 206–216) and unmount `controller.dispose()` (line 115)

| TLA+ element | Code anchor |
| :--- | :--- |
| `desired`, `sentinel` | `src/services/wakeLock.ts:17-18` |
| `uiActive` (`notify`) | `src/services/wakeLock.ts:20-22` (`setWakeLockActive` in `src/App.tsx:78,90`) |
| `Enable` | `src/App.tsx:211-212` → `src/services/wakeLock.ts:64-67`, `24-35` up to `await request('screen')` |
| `RequestResolves` | `src/services/wakeLock.ts:35-44` continuation after `await request('screen')` |
| `RequestRejects` | `src/services/wakeLock.ts:35,45-48` `catch` branch |
| `DisableStart` | `src/App.tsx:213-214` → `src/services/wakeLock.ts:68-74` up to `await current.release()` |
| `ReleaseCompletes` | `src/services/wakeLock.ts:74-79` continuation after `await current.release()` |
| `PageHide` | Browser drops active wake locks on hide and invokes `'release'` listeners (`src/services/wakeLock.ts:37-42`) |
| `PageShow` | `src/services/wakeLock.ts:51-55` `visibilitychange` listener |
| `Dispose` | `src/App.tsx:115` → `src/services/wakeLock.ts:81-90` |

## Properties Checked

1. **`NoLeakedLock`** — Every active OS wake lock stays referenced by `sentinel` or an in-flight `release()` call.
   - *Harm if broken:* An active OS `WakeLockSentinel` loses its only JS reference and cannot be released by `disable()` or `dispose()`, keeping the Pixel screen awake until the tab is closed.
2. **`NoZombieWakeLock`** — When `desired` is false and no `release()` call is still running, no OS wake lock remains held.
   - *Harm if broken:* Pausing, resetting, disabling "Keep screen awake", or unmounting leaves the phone screen locked awake indefinitely, draining battery and risking OLED burn-in.
3. **`StatusMatchesLockWhenSettled`** — When mounted and no acquire or release call is in flight, the UI `"Awake"` flag (`wakeLockActive`) matches whether an OS wake lock is actually held.
   - *Harm if broken:* The UI tells the user the screen is `"Awake"` when it will sleep, or hides `"Awake"` while the screen is still locked awake.

`TypeOK` and `NoDeadlock` are also checked on every run.

## Bounds, Assumptions & Out-of-Scope

- **Bounds (`WakeLock.cfg`):** `MaxLocks = 2` distinct `WakeLockSentinel` objects minted; `MaxInFlight = 2` concurrent `navigator.wakeLock.request('screen')` calls; at most one `disable()` `await current.release()` in flight at a time.
- **Assumptions:** Matches the `App.tsx` caller contract where `enable()` runs when transitioning into desired state and `disable()` runs when leaving it. Models the W3C Screen Wake Lock rule that the browser only grants a lock while `document.visibilityState === 'visible'` and releases active locks when hidden.
- **Not covered:** Unsupported browsers (`navigator.wakeLock` missing), OS battery-saver throttling outside visibility changes, multiple overlapping `disable()` calls, or React render-cycle scheduling in `App.tsx`.

## How to Run the Check

Run the pstack `/statechart` skill on the spec, config, and view files listed above, directing its output to a scratch directory outside this repository (never inside the checkout). Read `/statechart`'s `report.md` and `chart.mmd` to see whether every rule holds or to inspect the shortest plain-English counterexample for each failing rule.

## Telling a Real Bug from Modeling Drift

1. **Before judging a failure, check sync:** Diff `src/services/wakeLock.ts` and `src/App.tsx:206-216` against the sync commit above. If the code changed without updating `WakeLock.tla`, update `WakeLock.tla` directly from the code first (one JS synchronous turn between `await` points = one TLA+ action), then rerun `/statechart`.
2. **Replay every counterexample against real code:** Drive `createWakeLockController` with a deferred fake `navigator.wakeLock.request` following each step in the `/statechart` counterexample.
   - If a step cannot happen in real JS/DOM, the model has a modeling error—tighten `WakeLock.tla` to match the code and rerun.
   - If every step reproduces against real `src/services/wakeLock.ts`, it is a real bug. Report it honestly; never weaken an invariant or the model to make a failing check pass.

## Updating After an Intended Change

1. Update `WakeLock.tla` (and `WakeLock.view.mjs` if user-facing states or steps changed) so every action and comment matches the new code.
2. Run `/statechart` and verify the result. If the check now passes, test that it can still fail by temporarily removing one guard in a scratch edit, verifying `/statechart` catches the break, and reverting the scratch edit.
3. Update the **Sync commit** and **Known Findings** below only after confirming `WakeLock.tla` accurately describes the code at the new commit.

## Known Findings at Sync Commit `0b231b2`

At `0b231b2`, `src/services/wakeLock.ts` breaks all three properties (all three replayed and confirmed against real `createWakeLockController`):

- **`NoZombieWakeLock` (3 steps):** Timer starts (`enable()` awaits `request`) → user pauses/resets (`disable()` sets `desired = false`, `sentinel` is still `null`) → `request` resolves (`acquire()` sets `sentinel = next` without re-checking `desired`).
- **`StatusMatchesLockWhenSettled` (5 steps):** Start → pause while request #1 is in flight → resume (starts request #2) → request #1 resolves (`sentinel = lock 1`, `uiActive = true`) → request #2 rejects (`catch` calls `notify(false)` while lock 1 is still held).
- **`NoLeakedLock` (5 steps):** Start → pause while request #1 is in flight → resume (starts request #2) → request #1 resolves (`sentinel = lock 1`) → request #2 resolves (`sentinel = lock 2`, overwriting the only reference to lock 1 so `disable()` can never release lock 1).
