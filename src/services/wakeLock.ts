export interface WakeLockController {
  readonly supported: boolean;
  isActive(): boolean;
  enable(): Promise<boolean>;
  disable(): Promise<void>;
  dispose(): void;
}

export function isWakeLockSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function'
  );
}

/**
 * Coordinates Screen Wake Lock acquisition, visibility re-acquisition, and release
 * without leaking sentinels or letting stale async continuations overwrite status.
 */
export function createWakeLockController(
  onStatusChange?: (active: boolean) => void,
): WakeLockController {
  const supported = isWakeLockSupported();

  let sentinel: WakeLockSentinel | null = null;
  let desired = false;
  let disposed = false;
  let acquireInFlight: Promise<boolean> | null = null;
  let acquireToken: object | null = null;
  let requestGen = 0;
  let lastNotified: boolean | null = null;

  const isVisible = (): boolean =>
    typeof document === 'undefined' || document.visibilityState === 'visible';

  const isActive = (): boolean => Boolean(sentinel && !sentinel.released);

  const syncStatus = (): void => {
    if (disposed) {
      return;
    }
    const active = isActive();
    if (lastNotified !== active) {
      lastNotified = active;
      onStatusChange?.(active);
    }
  };

  const releaseSentinel = async (target: WakeLockSentinel): Promise<void> => {
    if (target.released) {
      return;
    }
    try {
      await target.release();
    } catch {
      // Ignore release errors if the browser already dropped the lock.
    }
  };

  const acquire = (): Promise<boolean> => {
    if (!supported || disposed || !desired || !isVisible()) {
      return Promise.resolve(false);
    }
    if (isActive()) {
      return Promise.resolve(true);
    }
    if (acquireInFlight) {
      return acquireInFlight;
    }

    const token = {};
    acquireToken = token;
    const clearIfCurrent = (): void => {
      if (acquireToken === token) {
        acquireToken = null;
        acquireInFlight = null;
      }
    };

    const promise = (async (): Promise<boolean> => {
      while (!disposed && desired && isVisible()) {
        if (isActive()) {
          clearIfCurrent();
          return true;
        }
        const startedGen = requestGen;
        let next: WakeLockSentinel;
        try {
          next = await navigator.wakeLock.request('screen');
        } catch {
          // Retry once if visibility returned or enable() flipped desired while the request was pending.
          if (!disposed && desired && isVisible() && requestGen !== startedGen) {
            continue;
          }
          clearIfCurrent();
          syncStatus();
          return false;
        }

        // Clear single-flight tracking before releasing a cancelled lock so a subsequent enable() isn't blocked.
        if (disposed || !desired || !isVisible()) {
          clearIfCurrent();
          await releaseSentinel(next);
          syncStatus();
          return false;
        }

        if (next.released) {
          if (requestGen !== startedGen) {
            continue;
          }
          clearIfCurrent();
          syncStatus();
          return false;
        }

        clearIfCurrent();
        sentinel = next;
        next.addEventListener('release', () => {
          if (sentinel === next) {
            sentinel = null;
            syncStatus();
          }
        });
        syncStatus();
        return true;
      }

      clearIfCurrent();
      syncStatus();
      return false;
    })();

    if (acquireToken === token) {
      acquireInFlight = promise;
    }
    return promise;
  };

  const handleVisibilityChange = (): void => {
    if (isVisible()) {
      requestGen += 1;
      if (desired && !disposed) {
        void acquire();
      }
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  return {
    supported,
    isActive,
    enable: async () => {
      if (disposed) {
        return false;
      }
      if (!desired) {
        requestGen += 1;
      }
      desired = true;
      return acquire();
    },
    disable: async () => {
      if (disposed) {
        return;
      }
      desired = false;
      const current = sentinel;
      sentinel = null;
      if (current && !current.released) {
        await releaseSentinel(current);
      }
      syncStatus();
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      desired = false;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      const current = sentinel;
      sentinel = null;
      if (current && !current.released) {
        void releaseSentinel(current);
      }
    },
  };
}
