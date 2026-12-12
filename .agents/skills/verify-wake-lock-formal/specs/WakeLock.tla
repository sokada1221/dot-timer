----------------------------- MODULE WakeLock -----------------------------
(*
 * TLA+ model of createWakeLockController in src/services/wakeLock.ts.
 *
 * Every atomic action matches one synchronous turn of the JavaScript event
 * loop between `await` points in src/services/wakeLock.ts (lines 17-91).
 *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  MaxLocks,      \* Bound on distinct WakeLockSentinel objects minted (e.g. 2)
  MaxInFlight    \* Bound on concurrent in-flight wakeLock.request calls (e.g. 2)

VARIABLES
  desired,       \* wakeLock.ts:18  let desired = false
  disposed,      \* wakeLock.ts:81  whether dispose() ran and removed visibilitychange listener
  visible,       \* document.visibilityState === 'visible'
  sentinel,      \* wakeLock.ts:17  let sentinel = null (0 = null, 1..MaxLocks = object id)
  osLocks,       \* Browser OS set of unreleased WakeLockSentinel ids keeping the screen awake
  nextId,        \* Next distinct WakeLockSentinel id to mint on request('screen') resolve
  reqInFlight,   \* Number of acquire() calls suspended at await navigator.wakeLock.request (line 35)
  relInFlight,   \* 0 or sentinel id suspended at await current.release() inside disable() (line 74)
  uiActive       \* React wakeLockActive state updated via notify(active) (lines 20-22)

vars == <<desired, disposed, visible, sentinel, osLocks, nextId, reqInFlight, relInFlight, uiActive>>

LockIds == 1..MaxLocks

HasLiveSentinel == sentinel # 0 /\ sentinel \in osLocks

TypeOK ==
  /\ desired \in BOOLEAN
  /\ disposed \in BOOLEAN
  /\ visible \in BOOLEAN
  /\ sentinel \in 0..MaxLocks
  /\ osLocks \subseteq LockIds
  /\ nextId \in 1..(MaxLocks + 1)
  /\ reqInFlight \in 0..MaxInFlight
  /\ relInFlight \in 0..MaxLocks
  /\ uiActive \in BOOLEAN

Init ==
  /\ desired = FALSE
  /\ disposed = FALSE
  /\ visible = TRUE
  /\ sentinel = 0
  /\ osLocks = {}
  /\ nextId = 1
  /\ reqInFlight = 0
  /\ relInFlight = 0
  /\ uiActive = FALSE

(* App.tsx:211-212 -> wakeLock.ts:64-67 enable() -> acquire() lines 24-35 up to await request('screen') *)
Enable ==
  /\ ~disposed
  /\ ~desired
  /\ desired' = TRUE
  /\ IF visible /\ ~HasLiveSentinel /\ reqInFlight < MaxInFlight
     THEN reqInFlight' = reqInFlight + 1
     ELSE UNCHANGED reqInFlight
  /\ UNCHANGED <<disposed, visible, sentinel, osLocks, nextId, relInFlight, uiActive>>

(* wakeLock.ts:35-44 await navigator.wakeLock.request('screen') fulfills *)
RequestResolves ==
  /\ reqInFlight > 0
  /\ visible
  /\ nextId <= MaxLocks
  /\ osLocks' = osLocks \cup {nextId}
  /\ sentinel' = nextId
  /\ uiActive' = TRUE
  /\ reqInFlight' = reqInFlight - 1
  /\ nextId' = nextId + 1
  /\ UNCHANGED <<desired, disposed, visible, relInFlight>>

(* wakeLock.ts:35,45-48 await navigator.wakeLock.request('screen') rejects *)
RequestRejects ==
  /\ reqInFlight > 0
  /\ reqInFlight' = reqInFlight - 1
  /\ uiActive' = FALSE
  /\ UNCHANGED <<desired, disposed, visible, sentinel, osLocks, nextId, relInFlight>>

(* App.tsx:213-214 -> wakeLock.ts:68-80 disable() synchronous part up to await current.release() *)
DisableStart ==
  /\ ~disposed
  /\ desired
  /\ relInFlight = 0
  /\ desired' = FALSE
  /\ sentinel' = 0
  /\ IF HasLiveSentinel
     THEN /\ relInFlight' = sentinel
          /\ UNCHANGED uiActive
     ELSE /\ uiActive' = FALSE
          /\ UNCHANGED relInFlight
  /\ UNCHANGED <<disposed, visible, osLocks, nextId, reqInFlight>>

(* wakeLock.ts:74-79 await current.release() completes inside disable() *)
ReleaseCompletes ==
  /\ relInFlight # 0
  /\ osLocks' = osLocks \ {relInFlight}
  /\ relInFlight' = 0
  /\ uiActive' = FALSE
  /\ UNCHANGED <<desired, disposed, visible, sentinel, nextId, reqInFlight>>

(* Browser hides tab: releases all screen wake locks and fires sentinel 'release' listeners (lines 37-42) *)
PageHide ==
  /\ visible
  /\ visible' = FALSE
  /\ osLocks' = {}
  /\ IF HasLiveSentinel
     THEN /\ sentinel' = 0
          /\ uiActive' = FALSE
     ELSE UNCHANGED <<sentinel, uiActive>>
  /\ UNCHANGED <<desired, disposed, nextId, reqInFlight, relInFlight>>

(* wakeLock.ts:51-55 visibilitychange handler when document becomes visible *)
PageShow ==
  /\ ~visible
  /\ visible' = TRUE
  /\ IF ~disposed /\ desired /\ ~HasLiveSentinel /\ reqInFlight < MaxInFlight
     THEN reqInFlight' = reqInFlight + 1
     ELSE UNCHANGED reqInFlight
  /\ UNCHANGED <<desired, disposed, sentinel, osLocks, nextId, relInFlight, uiActive>>

(* wakeLock.ts:81-90 dispose() removes listener, clears desired/sentinel, fire-and-forget release *)
Dispose ==
  /\ ~disposed
  /\ disposed' = TRUE
  /\ desired' = FALSE
  /\ IF HasLiveSentinel
     THEN osLocks' = osLocks \ {sentinel}
     ELSE UNCHANGED osLocks
  /\ sentinel' = 0
  /\ UNCHANGED <<visible, nextId, reqInFlight, relInFlight, uiActive>>

(* Valid settled terminal stutter once disposed and all async work has drained *)
Done ==
  /\ disposed
  /\ reqInFlight = 0
  /\ relInFlight = 0
  /\ UNCHANGED vars

Next ==
  \/ Enable
  \/ RequestResolves
  \/ RequestRejects
  \/ DisableStart
  \/ ReleaseCompletes
  \/ PageHide
  \/ PageShow
  \/ Dispose
  \/ Done

Spec == Init /\ [][Next]_vars

(*
 * Safety properties promised by WakeLockController:
 *)

(* 1. Every active OS wake lock is still referenced by sentinel or an in-flight release. *)
NoLeakedLock ==
  \A id \in osLocks : (id = sentinel \/ id = relInFlight)

(* 2. When wake lock is not desired and no release is still running, no OS lock stays held. *)
NoZombieWakeLock ==
  (~desired /\ relInFlight = 0) => (osLocks = {})

(* 3. When mounted and no async request/release is in flight, UI status matches OS lock state. *)
StatusMatchesLockWhenSettled ==
  (~disposed /\ reqInFlight = 0 /\ relInFlight = 0) => (uiActive <=> (osLocks # {}))

=============================================================================
