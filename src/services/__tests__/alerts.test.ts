import { afterEach, describe, expect, it, vi } from 'vitest';
import { triggerCompletionAlerts } from '../alerts';
import { disposeAudioEngine, playChime, primeAudio } from '../soundEngine';

class FakeAudioContext {
  state: AudioContextState | 'interrupted' = 'suspended';
  currentTime = 0;
  sampleRate = 44100;
  destination = {};
  oscillatorStarts = 0;
  bufferSourceStarts = 0;

  resume = vi.fn(async () => {
    this.state = 'running';
  });

  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });

  close = vi.fn(async () => {
    this.state = 'closed';
  });

  createBuffer = vi.fn(() => ({}));

  createBufferSource = vi.fn(() => ({
    buffer: null as unknown,
    connect: vi.fn(),
    start: vi.fn(() => {
      this.bufferSourceStarts += 1;
    }),
    stop: vi.fn(),
  }));

  createOscillator = vi.fn(() => ({
    type: 'sine' as OscillatorType,
    frequency: { setValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(() => {
      this.oscillatorStarts += 1;
    }),
    stop: vi.fn(),
  }));

  createGain = vi.fn(() => ({
    gain: {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(),
  }));

  createBiquadFilter = vi.fn(() => ({
    type: 'lowpass' as BiquadFilterType,
    frequency: { setValueAtTime: vi.fn() },
    Q: { setValueAtTime: vi.fn() },
    connect: vi.fn(),
  }));
}

describe('soundEngine and alerts', () => {
  const originalAudioContext = window.AudioContext;
  const originalNotification = window.Notification;
  const originalVibrate = navigator.vibrate;
  const originalServiceWorker = navigator.serviceWorker;
  const originalHiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');

  afterEach(() => {
    disposeAudioEngine();
    vi.useRealTimers();
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: originalAudioContext,
    });
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: originalNotification,
    });
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: originalVibrate,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      writable: true,
      value: originalServiceWorker,
    });
    if (originalHiddenDescriptor) {
      Object.defineProperty(document, 'hidden', originalHiddenDescriptor);
    } else {
      delete (document as unknown as Record<string, unknown>).hidden;
    }
  });

  it('reuses one AudioContext across primeAudio and playChime, resumes from interrupted, and suspends after playback', async () => {
    vi.useFakeTimers();
    const instances: FakeAudioContext[] = [];

    class TrackingAudioContext extends FakeAudioContext {
      constructor() {
        super();
        instances.push(this);
      }
    }

    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: TrackingAudioContext,
    });

    primeAudio();
    await Promise.resolve();
    await Promise.resolve();

    expect(instances).toHaveLength(1);
    const ctx = instances[0];
    expect(ctx.bufferSourceStarts).toBe(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe('suspended');

    ctx.state = 'interrupted';

    await playChime('wood', 0.6, 'focus');

    expect(instances).toHaveLength(1);
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(ctx.state).toBe('running');
    expect(ctx.oscillatorStarts).toBeGreaterThan(0);

    await vi.advanceTimersByTimeAsync(1100);

    expect(ctx.suspend).toHaveBeenCalledTimes(2);
    expect(ctx.state).toBe('suspended');
  });

  it('shows a vibrating background notification and settles even when AudioContext.prototype.resume never resolves', async () => {
    vi.useFakeTimers();
    const instances: FakeAudioContext[] = [];
    const stalledResume = vi.fn(() => new Promise<void>(() => {}));

    class StalledAudioContext extends FakeAudioContext {
      constructor() {
        super();
        instances.push(this);
      }

      override resume = stalledResume;
    }

    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: StalledAudioContext,
    });

    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: vibrate,
    });

    const showNotification = vi.fn(async () => {});
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      writable: true,
      value: {
        getRegistration: vi.fn(async () => ({ showNotification })),
      },
    });

    const FakeNotification = Object.assign(vi.fn(), {
      permission: 'granted' as NotificationPermission,
    });
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: FakeNotification,
    });

    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => true,
    });

    let settled = false;
    const completion = triggerCompletionAlerts(
      {
        chime: true,
        vibrate: true,
        flash: true,
        tone: 'felt',
        volume: 0.55,
        preEndCue: false,
        notifications: true,
      },
      'quick',
      'focus',
    ).then(() => {
      settled = true;
    });

    await Promise.resolve();
    await Promise.resolve();

    expect(vibrate).toHaveBeenCalledWith([110, 140, 170]);
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(showNotification).toHaveBeenCalledWith(
      'Time is up',
      expect.objectContaining({
        vibrate: [110, 140, 170],
      }),
    );
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1500);
    await completion;

    expect(settled).toBe(true);
    expect(instances).toHaveLength(1);
    expect(instances[0].oscillatorStarts).toBe(0);
  });
});
