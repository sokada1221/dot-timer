import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { DEFAULT_SETTINGS } from '../timer/types';

const { completionAlertSpy, preEndAlertSpy, primeAudioSpy } = vi.hoisted(() => ({
  completionAlertSpy: vi.fn(async () => {}),
  preEndAlertSpy: vi.fn(async () => {}),
  primeAudioSpy: vi.fn(),
}));

vi.mock('../services/alerts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/alerts')>();
  return {
    ...actual,
    triggerCompletionAlerts: completionAlertSpy,
    triggerPreEndAlert: preEndAlertSpy,
  };
});

vi.mock('../services/soundEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/soundEngine')>();
  return {
    ...actual,
    primeAudio: primeAudioSpy,
  };
});

describe('App', () => {
  const originalWakeLock = Object.getOwnPropertyDescriptor(navigator, 'wakeLock');
  const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');

  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
    completionAlertSpy.mockClear();
    preEndAlertSpy.mockClear();
    primeAudioSpy.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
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

  it('starts a 25-minute countdown in one tap and toggles between pixel and number views', () => {
    render(<App />);

    const preset25 = screen.getByRole('button', { name: /start 25 minute timer/i });
    fireEvent.click(preset25);

    expect(screen.getByRole('button', { name: /pause timer/i })).toBeInTheDocument();

    const pixelSurface = screen.getByRole('button', {
      name: /25 minutes remaining\. tap to switch to number view/i,
    });
    fireEvent.click(pixelSurface);

    expect(
      screen.getByRole('button', {
        name: /25 minutes remaining\. tap to switch to pixel view/i,
      }),
    ).toBeInTheDocument();
  });

  it('switches to Pomodoro mode and opens Settings sheet', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: /pomodoro/i }));
    expect(screen.getByRole('button', { name: /start focus/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /open settings/i }));
    expect(screen.getByRole('dialog', { name: /timer settings/i })).toBeInTheDocument();
    expect(screen.getByText(/soft chime/i)).toBeInTheDocument();
  });

  it('enters and wakes from OLED ambient mode without pausing the timer', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start 10 minute timer/i }));
    fireEvent.click(screen.getByRole('button', { name: /enter oled ambient mode/i }));

    const wakeLayer = screen.getByRole('button', {
      name: /oled ambient mode active/i,
    });
    expect(wakeLayer).toBeInTheDocument();

    fireEvent.click(wakeLayer);
    expect(screen.getByRole('button', { name: /pause timer/i })).toBeInTheDocument();
  });

  it('acquires and releases wake lock under React StrictMode', async () => {
    const target = new EventTarget();
    let released = false;
    const release = vi.fn(async () => {
      released = true;
      target.dispatchEvent(new Event('release'));
    });
    const sentinel = {
      type: 'screen',
      get released() {
        return released;
      },
      onrelease: null,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
      release,
    };
    const request = vi.fn().mockResolvedValue(sentinel);
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request },
    });

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /start 25 minute timer/i }));
      await Promise.resolve();
    });

    expect(request).toHaveBeenCalledWith('screen');
    expect(screen.getByText('Awake')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /pause timer/i }));
      await Promise.resolve();
    });

    expect(release).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Paused')).toBeInTheDocument();
  });

  it('triggers completion alerts and Pomodoro auto-advance when pausing at or past endTime', async () => {
    vi.useFakeTimers();
    const t0 = 1_700_000_000_000;
    vi.setSystemTime(t0);

    window.localStorage.setItem(
      'dot_timer_settings_v1',
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        pomodoro: {
          ...DEFAULT_SETTINGS.pomodoro,
          focusMinutes: 1,
          shortBreakMinutes: 5,
          autoStartNext: true,
        },
      }),
    );

    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: /pomodoro/i }));
    fireEvent.click(screen.getByRole('button', { name: /start focus/i }));

    // Jump wall clock directly past endTime without letting the 500ms tick run first.
    vi.setSystemTime(t0 + 60_000);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /pause timer/i }));
    });

    expect(screen.getByRole('button', { name: /start short break/i })).toBeInTheDocument();
    expect(completionAlertSpy).toHaveBeenCalledTimes(1);
    expect(completionAlertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ chime: true }),
      'pomodoro',
      'focus',
    );

    await act(async () => {
      vi.advanceTimersByTime(2400);
    });

    expect(screen.getByText('Short Break')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pause timer/i })).toBeInTheDocument();
  });

  it('fires pre-end and completion alerts exactly once under React StrictMode', async () => {
    vi.useFakeTimers();
    const t0 = 1_700_000_000_000;
    vi.setSystemTime(t0);

    window.localStorage.setItem(
      'dot_timer_settings_v1',
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        alerts: {
          ...DEFAULT_SETTINGS.alerts,
          preEndCue: true,
        },
      }),
    );

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    fireEvent.click(screen.getByRole('button', { name: /start 5 minute timer/i }));

    await act(async () => {
      vi.advanceTimersByTime(4 * 60_000);
    });
    expect(preEndAlertSpy).toHaveBeenCalledTimes(1);
    expect(completionAlertSpy).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(completionAlertSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Session complete')).toBeInTheDocument();
  });

  it('cancels pending Pomodoro auto-advance when autoStartNext is disabled in Settings', async () => {
    vi.useFakeTimers();
    const t0 = 1_700_000_000_000;
    vi.setSystemTime(t0);

    window.localStorage.setItem(
      'dot_timer_settings_v1',
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        pomodoro: {
          ...DEFAULT_SETTINGS.pomodoro,
          focusMinutes: 1,
          shortBreakMinutes: 5,
          autoStartNext: true,
        },
      }),
    );

    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: /pomodoro/i }));
    fireEvent.click(screen.getByRole('button', { name: /start focus/i }));

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole('button', { name: /start short break/i })).toBeInTheDocument();

    // Midway through the 2.4s post-completion window, disable autoStartNext in Settings.
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.click(screen.getByRole('button', { name: /open settings/i }));
    fireEvent.click(screen.getByLabelText(/auto-start next interval/i));
    fireEvent.click(screen.getByRole('button', { name: /close settings/i }));

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    // Should remain on the completed screen rather than auto-starting Short Break.
    expect(screen.getByRole('button', { name: /start short break/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /pause timer/i })).not.toBeInTheDocument();
  });

  it('does not trigger completion alerts on cold load of an already-expired timer', () => {
    vi.useFakeTimers();
    const t0 = 1_700_000_000_000;
    vi.setSystemTime(t0);

    window.localStorage.setItem(
      'dot_timer_state_v1',
      JSON.stringify({
        mode: 'quick',
        status: 'running',
        phase: 'focus',
        round: 1,
        totalMs: 60_000,
        remainingMs: 60_000,
        endTime: t0 - 5000,
        preEndCueFired: false,
      }),
    );

    render(<App />);

    expect(screen.getByText('Session complete')).toBeInTheDocument();
    expect(completionAlertSpy).not.toHaveBeenCalled();
  });

  it('triggers completion alerts once when visibilitychange and tick coincide at endTime', async () => {
    vi.useFakeTimers();
    const t0 = 1_700_000_000_000;
    vi.setSystemTime(t0);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /start 5 minute timer/i }));

    vi.setSystemTime(t0 + 5 * 60_000);
    await act(async () => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(500);
    });

    expect(screen.getByText('Session complete')).toBeInTheDocument();
    expect(completionAlertSpy).toHaveBeenCalledTimes(1);
  });

  it('primes audio on user start gestures only when chime is enabled', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start 5 minute timer/i }));
    expect(primeAudioSpy).toHaveBeenCalledTimes(1);

    primeAudioSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /alerts: soft chime/i }));
    fireEvent.click(screen.getByRole('button', { name: /reset timer/i }));
    fireEvent.click(screen.getByRole('button', { name: /start 5 minute timer/i }));
    expect(primeAudioSpy).not.toHaveBeenCalled();
  });
});
