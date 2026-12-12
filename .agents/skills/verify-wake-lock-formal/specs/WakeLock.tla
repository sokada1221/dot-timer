----------------------------- MODULE WakeLock -----------------------------
(*
 * TLA+ model of createWakeLockController in src/services/wakeLock.ts.
 *
 * Every atomic action matches one synchronous turn of the JavaScript event
 * loop between `await` points in src/services/wakeLock.ts (lines 21-195).
 *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  MaxLocks,      \* Bound on distinct WakeLockSentinel objects minted (e.g. 2)
  MaxInFlight    \* Bound on concurrent in-flight wakeLock.request calls (e.g. 2)

VARIABLES
  desired,       \* wakeLock.ts:27  let desired = false
  disposed,      \* wakeLock.ts:28  let disposed = false
  visible,       \* document.visibilityState === 'visible'
  sentinel,      \* wakeLock.ts:26  let sentinel = null (0 = null, 1..MaxLocks = object id)
  osLocks,       \* Browser OS set of unreleased WakeLockSentinel ids keeping the screen awake
  nextId,        \* Next distinct WakeLockSentinel id to mint on request('screen') resolve
  reqInFlight,   \* wakeLock.ts:29  0 or 1: single-flight acquireInFlight awaiting request('screen')
  staleGen,      \* wakeLock.ts:31  TRUE if requestGen advanced while acquireInFlight was suspended
  relInFlight,   \* wakeLock.ts:50  Set of lock ids currently suspended at await target.release()
  uiActive       \* React wakeLockActive state updated via syncStatus() (lines 39-48)

vars == <<desired, disposed, visible, sentinel, osLocks, nextId, reqInFlight, staleGen, relInFlight, uiActive>>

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
  /\ staleGen \in BOOLEAN
  /\ relInFlight \subseteq LockIds
  /\ uiActive \in BOOLEAN

Init ==
  /\ desired = FALSE
  /\ disposed = FALSE
  /\ visible = TRUE
  /\ sentinel = 0
  /\ osLocks = {}
  /\ nextId = 1
  /\ reqInFlight = 0
  /\ staleGen = FALSE
  /\ relInFlight = {}
  /\ uiActive = FALSE

(* App.tsx:224-225 -> wakeLock.ts:157-166, 61-90 enable() -> acquire() up to await request('screen') *)
Enable ==
  /\ ~disposed
  /\ ~desired
  /\ desired' = TRUE
  /\ IF visible /\ ~HasLiveSentinel
     THEN IF reqInFlight = 0
          THEN /\ reqInFlight' = 1
               /\ staleGen' = FALSE
          ELSE /\ staleGen' = TRUE
               /\ UNCHANGED reqInFlight
     ELSE UNCHANGED <<reqInFlight, staleGen>>
  /\ UNCHANGED <<disposed, visible, sentinel, osLocks, nextId, relInFlight, uiActive>>

(* wakeLock.ts:90, 102-127 await navigator.wakeLock.request('screen') fulfills *)
RequestResolves ==
  /\ reqInFlight > 0
  /\ visible
  /\ nextId <= MaxLocks
  /\ osLocks' = osLocks \cup {nextId}
  /\ nextId' = nextId + 1
  /\ reqInFlight' = 0
  /\ staleGen' = FALSE
  /\ IF ~disposed /\ desired
     THEN /\ sentinel' = nextId
          /\ uiActive' = TRUE
          /\ UNCHANGED relInFlight
     ELSE /\ relInFlight' = relInFlight \cup {nextId}
          /\ UNCHANGED <<sentinel, uiActive>>
  /\ UNCHANGED <<desired, disposed, visible>>

(* wakeLock.ts:90-99 await navigator.wakeLock.request('screen') rejects *)
RequestRejects ==
  /\ reqInFlight > 0
  /\ IF ~disposed /\ desired /\ visible /\ staleGen
     THEN /\ reqInFlight' = 1
          /\ staleGen' = FALSE
          /\ UNCHANGED uiActive
     ELSE /\ reqInFlight' = 0
          /\ staleGen' = FALSE
          /\ uiActive' = IF ~disposed THEN HasLiveSentinel ELSE uiActive
  /\ UNCHANGED <<desired, disposed, visible, sentinel, osLocks, nextId, relInFlight>>

(* App.tsx:226-227 -> wakeLock.ts:167-177 disable() synchronous part up to await releaseSentinel(current) *)
DisableStart ==
  /\ ~disposed
  /\ desired
  /\ desired' = FALSE
  /\ IF HasLiveSentinel
     THEN /\ relInFlight' = relInFlight \cup {sentinel}
          /\ sentinel' = 0
          /\ UNCHANGED uiActive
     ELSE /\ sentinel' = 0
          /\ uiActive' = FALSE
          /\ UNCHANGED relInFlight
  /\ UNCHANGED <<disposed, visible, osLocks, nextId, reqInFlight, staleGen>>

(* wakeLock.ts:50-59, 104-106, 175-177 await target.release() completes *)
ReleaseCompletes ==
  \E id \in relInFlight :
    /\ osLocks' = osLocks \ {id}
    /\ relInFlight' = relInFlight \ {id}
    /\ IF ~disposed
       THEN uiActive' = (sentinel # 0 /\ sentinel \in osLocks')
       ELSE UNCHANGED uiActive
    /\ UNCHANGED <<desired, disposed, visible, sentinel, nextId, reqInFlight, staleGen>>

(* Browser hides tab: releases all screen wake locks and fires sentinel 'release' listeners (lines 120-125) *)
PageHide ==
  /\ visible
  /\ visible' = FALSE
  /\ osLocks' = {}
  /\ IF HasLiveSentinel
     THEN /\ sentinel' = 0
          /\ uiActive' = IF ~disposed THEN FALSE ELSE uiActive
     ELSE UNCHANGED <<sentinel, uiActive>>
  /\ UNCHANGED <<desired, disposed, nextId, reqInFlight, relInFlight, staleGen>>

(* wakeLock.ts:141-148 visibilitychange handler when document becomes visible *)
PageShow ==
  /\ ~visible
  /\ visible' = TRUE
  /\ IF ~disposed /\ desired /\ ~HasLiveSentinel
     THEN IF reqInFlight = 0
          THEN /\ reqInFlight' = 1
               /\ staleGen' = FALSE
          ELSE /\ staleGen' = TRUE
               /\ UNCHANGED reqInFlight
     ELSE UNCHANGED <<reqInFlight, staleGen>>
  /\ UNCHANGED <<desired, disposed, sentinel, osLocks, nextId, relInFlight, uiActive>>

(* App.tsx:113-117 -> wakeLock.ts:179-193 dispose() removes listener, clears desired/sentinel, releases lock *)
Dispose ==
  /\ ~disposed
  /\ disposed' = TRUE
  /\ desired' = FALSE
  /\ IF HasLiveSentinel
     THEN relInFlight' = relInFlight \cup {sentinel}
     ELSE UNCHANGED relInFlight
  /\ sentinel' = 0
  /\ UNCHANGED <<visible, osLocks, nextId, reqInFlight, uiActive, staleGen>>

(* Valid settled terminal stutter once disposed and all async work has drained *)
Done ==
  /\ disposed
  /\ reqInFlight = 0
  /\ relInFlight = {}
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
  \A id \in osLocks : (id = sentinel \/ id \in relInFlight)

(* 2. When wake lock is not desired and no release is still running, no OS lock stays held. *)
NoZombieWakeLock ==
  (~desired /\ relInFlight = {}) => (osLocks = {})

(* 3. When mounted and no async request/release is in flight, UI status matches OS lock state. *)
StatusMatchesLockWhenSettled ==
  (~disposed /\ reqInFlight = 0 /\ relInFlight = {}) => (uiActive <=> (osLocks # {}))

=============================================================================
