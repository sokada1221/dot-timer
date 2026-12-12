export interface WakeLockController {
  readonly supported: boolean;
  isActive(): boolean;
  enable(): Promise<boolean>;
  disable(): Promise<void>;
  dispose(): void;
}

export function createWakeLockController(
  onStatusChange?: (active: boolean) => void,
): WakeLockController {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';

  let sentinel: WakeLockSentinel | null = null;
  let desired = false;

  const notify = (active: boolean): void => {
    onStatusChange?.(active);
  };

  const acquire = async (): Promise<boolean> => {
    if (!supported || !desired) {
      return false;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return false;
    }
    if (sentinel && !sentinel.released) {
      return true;
    }
    try {
      const next = await navigator.wakeLock.request('screen');
      sentinel = next;
      next.addEventListener('release', () => {
        if (sentinel === next) {
          sentinel = null;
          notify(false);
        }
      });
      notify(true);
      return true;
    } catch {
      notify(false);
      return false;
    }
  };

  const handleVisibilityChange = (): void => {
    if (desired && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void acquire();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  return {
    supported,
    isActive: () => Boolean(sentinel && !sentinel.released),
    enable: async () => {
      desired = true;
      return acquire();
    },
    disable: async () => {
      desired = false;
      const current = sentinel;
      sentinel = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors if the browser already dropped the lock.
        }
      }
      notify(false);
    },
    dispose: () => {
      desired = false;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (sentinel && !sentinel.released) {
        sentinel.release().catch(() => {});
      }
      sentinel = null;
    },
  };
}
