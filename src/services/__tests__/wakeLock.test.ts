import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWakeLockController } from '../wakeLock';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface FakeSentinel extends WakeLockSentinel {
  emitRelease(): void;
  releaseCalls(): number;
}

function createFakeSentinel(releaseOverride?: () => Promise<void>): FakeSentinel {
  let released = false;
  let releaseCount = 0;
  const target = new EventTarget();

  const sentinel = {
    type: 'screen' as WakeLockType,
    get released() {
      return released;
    },
    onrelease: null,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
    release: async () => {
      releaseCount += 1;
      if (releaseOverride) {
        await releaseOverride();
      }
      if (!released) {
        released = true;
        target.dispatchEvent(new Event('release'));
      }
    },
    emitRelease: () => {
      if (!released) {
        released = true;
        target.dispatchEvent(new Event('release'));
      }
    },
    releaseCalls: () => releaseCount,
  };

  return sentinel as unknown as FakeSentinel;
}

function setVisibilityState(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('createWakeLockController concurrency', () => {
  const originalWakeLock = Object.getOwnPropertyDescriptor(navigator, 'wakeLock');
  const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');

  let requestSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    requestSpy = vi.fn();
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: requestSpy },
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });

  afterEach(() => {
    if (originalWakeLock) {
      Object.defineProperty(navigator, 'wakeLock', originalWakeLock);
    } else {
      Reflect.deleteProperty(navigator, 'wakeLock');
    }
    if (originalVisibility) {
      Object.defineProperty(document, 'visibilityState', originalVisibility);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }
  });

  it('releases a late-resolving sentinel when disable() runs before request() fulfills (NoZombieWakeLock)', async () => {
    const req = createDeferred<WakeLockSentinel>();
    requestSpy.mockReturnValueOnce(req.promise);
    const sentinel = createFakeSentinel();
    const statuses: boolean[] = [];

    const controller = createWakeLockController((active) => statuses.push(active));
    const enablePromise = controller.enable();

    await controller.disable();
    req.resolve(sentinel);

    await expect(enablePromise).resolves.toBe(false);
    expect(sentinel.releaseCalls()).toBe(1);
    expect(sentinel.released).toBe(true);
    expect(controller.isActive()).toBe(false);
    expect(statuses.at(-1)).toBe(false);
    expect(statuses).not.toContain(true);

    controller.dispose();
  });

  it('releases a late-resolving sentinel and avoids notifying after dispose() (NoZombieWakeLock)', async () => {
    const req = createDeferred<WakeLockSentinel>();
    requestSpy.mockReturnValueOnce(req.promise);
    const sentinel = createFakeSentinel();
    const onStatusChange = vi.fn();

    const controller = createWakeLockController(onStatusChange);
    const enablePromise = controller.enable();
    controller.dispose();

    req.resolve(sentinel);

    await expect(enablePromise).resolves.toBe(false);
    expect(sentinel.releaseCalls()).toBe(1);
    expect(sentinel.released).toBe(true);
    expect(controller.isActive()).toBe(false);
    expect(onStatusChange).not.toHaveBeenCalled();
  });

  it('coalesces enable -> disable -> enable while request is in flight without leaking locks (NoLeakedLock)', async () => {
    const req1 = createDeferred<WakeLockSentinel>();
    requestSpy.mockReturnValueOnce(req1.promise);
    const sentinel1 = createFakeSentinel();
    const statuses: boolean[] = [];

    const controller = createWakeLockController((active) => statuses.push(active));
    const firstEnable = controller.enable();
    await controller.disable();
    const secondEnable = controller.enable();

    expect(requestSpy).toHaveBeenCalledTimes(1);

    req1.resolve(sentinel1);
    await expect(firstEnable).resolves.toBe(true);
    await expect(secondEnable).resolves.toBe(true);

    expect(controller.isActive()).toBe(true);
    expect(statuses.at(-1)).toBe(true);

    await controller.disable();
    expect(sentinel1.releaseCalls()).toBe(1);
    expect(sentinel1.released).toBe(true);
    expect(controller.isActive()).toBe(false);
    expect(statuses.at(-1)).toBe(false);

    controller.dispose();
  });

  it('does not issue duplicate request(' + "'screen'" + ') calls when visibilitychange fires while acquiring (NoLeakedLock)', async () => {
    const req = createDeferred<WakeLockSentinel>();
    requestSpy.mockReturnValueOnce(req.promise);
    const sentinel = createFakeSentinel();

    const controller = createWakeLockController();
    const enablePromise = controller.enable();

    setVisibilityState('visible');
    expect(requestSpy).toHaveBeenCalledTimes(1);

    req.resolve(sentinel);
    await expect(enablePromise).resolves.toBe(true);

    await controller.disable();
    expect(sentinel.releaseCalls()).toBe(1);
    expect(sentinel.released).toBe(true);

    controller.dispose();
  });

  it('keeps wakeLockActive true when slow release() from disable() finishes after a later enable() (StatusMatchesLockWhenSettled)', async () => {
    const req1 = createDeferred<WakeLockSentinel>();
    const req2 = createDeferred<WakeLockSentinel>();
    const slowRelease1 = createDeferred<void>();
    requestSpy.mockReturnValueOnce(req1.promise).mockReturnValueOnce(req2.promise);

    const sentinel1 = createFakeSentinel(() => slowRelease1.promise);
    const sentinel2 = createFakeSentinel();
    const statuses: boolean[] = [];

    const controller = createWakeLockController((active) => statuses.push(active));
    const p1 = controller.enable();
    req1.resolve(sentinel1);
    await expect(p1).resolves.toBe(true);
    expect(statuses).toEqual([true]);

    const disablePromise = controller.disable();
    const p2 = controller.enable();
    req2.resolve(sentinel2);
    await expect(p2).resolves.toBe(true);

    slowRelease1.resolve();
    await disablePromise;

    expect(sentinel1.released).toBe(true);
    expect(sentinel2.released).toBe(false);
    expect(controller.isActive()).toBe(true);
    expect(statuses.at(-1)).toBe(true);
    expect(statuses).not.toContain(false);

    await controller.disable();
    expect(sentinel2.released).toBe(true);
    expect(statuses.at(-1)).toBe(false);

    controller.dispose();
  });

  it('does not block a subsequent enable() while releasing a cancelled sentinel', async () => {
    const req1 = createDeferred<WakeLockSentinel>();
    const req2 = createDeferred<WakeLockSentinel>();
    const slowRelease1 = createDeferred<void>();
    requestSpy.mockReturnValueOnce(req1.promise).mockReturnValueOnce(req2.promise);

    const sentinel1 = createFakeSentinel(() => slowRelease1.promise);
    const sentinel2 = createFakeSentinel();
    const statuses: boolean[] = [];

    const controller = createWakeLockController((active) => statuses.push(active));
    const p1 = controller.enable();
    await controller.disable();

    // First request resolves while desired is false, starting slow release of sentinel1.
    req1.resolve(sentinel1);
    await Promise.resolve();

    // Re-enabling starts request #2 without waiting for sentinel1.release().
    const p2 = controller.enable();
    expect(requestSpy).toHaveBeenCalledTimes(2);
    req2.resolve(sentinel2);
    await expect(p2).resolves.toBe(true);

    slowRelease1.resolve();
    await expect(p1).resolves.toBe(false);

    expect(sentinel1.released).toBe(true);
    expect(sentinel2.released).toBe(false);
    expect(controller.isActive()).toBe(true);
    expect(statuses.at(-1)).toBe(true);

    controller.dispose();
    expect(sentinel2.released).toBe(true);
  });

  it('retries acquisition when a stale pre-visibility request rejects after PageShow', async () => {
    const req1 = createDeferred<WakeLockSentinel>();
    const req2 = createDeferred<WakeLockSentinel>();
    requestSpy.mockReturnValueOnce(req1.promise).mockReturnValueOnce(req2.promise);
    const sentinel2 = createFakeSentinel();
    const statuses: boolean[] = [];

    const controller = createWakeLockController((active) => statuses.push(active));
    const enablePromise = controller.enable();

    setVisibilityState('hidden');
    setVisibilityState('visible');

    req1.reject(new DOMException('Document hidden', 'NotAllowedError'));
    await Promise.resolve();
    await Promise.resolve();

    expect(requestSpy).toHaveBeenCalledTimes(2);
    req2.resolve(sentinel2);

    await expect(enablePromise).resolves.toBe(true);
    expect(controller.isActive()).toBe(true);
    expect(statuses).toEqual([true]);

    controller.dispose();
  });

  it('handles synchronous request() throws without wedging acquireInFlight', async () => {
    const sentinel2 = createFakeSentinel();
    requestSpy
      .mockImplementationOnce(() => {
        throw new Error('sync failure');
      })
      .mockResolvedValueOnce(sentinel2);
    const statuses: boolean[] = [];

    const controller = createWakeLockController((active) => statuses.push(active));
    await expect(controller.enable()).resolves.toBe(false);
    expect(statuses).toEqual([false]);

    await expect(controller.enable()).resolves.toBe(true);
    expect(controller.isActive()).toBe(true);
    expect(statuses).toEqual([false, true]);

    controller.dispose();
  });

  it('drops status on external sentinel release and ignores late release events from superseded sentinels', async () => {
    const sentinel1 = createFakeSentinel();
    const sentinel2 = createFakeSentinel();
    requestSpy.mockResolvedValueOnce(sentinel1).mockResolvedValueOnce(sentinel2);
    const statuses: boolean[] = [];

    const controller = createWakeLockController((active) => statuses.push(active));
    await expect(controller.enable()).resolves.toBe(true);

    sentinel1.emitRelease();
    expect(controller.isActive()).toBe(false);
    expect(statuses).toEqual([true, false]);

    await expect(controller.enable()).resolves.toBe(true);
    expect(controller.isActive()).toBe(true);
    expect(statuses).toEqual([true, false, true]);

    // Re-emitting release on old sentinel must not affect sentinel2.
    sentinel1.emitRelease();
    expect(controller.isActive()).toBe(true);
    expect(statuses).toEqual([true, false, true]);

    controller.dispose();
  });
});
