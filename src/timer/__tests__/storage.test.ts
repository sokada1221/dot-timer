import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadSettings,
  loadTimerState,
  rehydrateTimerState,
  saveSettings,
  saveTimerState,
} from '../storage';
import { MS_PER_MINUTE, startQuickTimer } from '../timerEngine';
import { DEFAULT_SETTINGS } from '../types';

describe('storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists and restores custom settings cleanly', () => {
    const custom = {
      ...DEFAULT_SETTINGS,
      displayMode: 'numbers' as const,
      ambientDelaySeconds: 30,
      alerts: {
        ...DEFAULT_SETTINGS.alerts,
        tone: 'bowl' as const,
        volume: 0.4,
      },
    };
    saveSettings(custom);
    const loaded = loadSettings();
    expect(loaded.displayMode).toBe('numbers');
    expect(loaded.ambientDelaySeconds).toBe(30);
    expect(loaded.alerts.tone).toBe('bowl');
    expect(loaded.alerts.volume).toBe(0.4);
  });

  it('rehydrates a still-running timer accurately after reload', () => {
    const t0 = 10_000_000;
    const saved = startQuickTimer(25, t0);
    saveTimerState(saved);

    const restored = loadTimerState(DEFAULT_SETTINGS, t0 + 10 * MS_PER_MINUTE);
    expect(restored.expiredWhileAway).toBe(false);
    expect(restored.state.status).toBe('running');
    expect(restored.state.remainingMs).toBe(15 * MS_PER_MINUTE);
  });

  it('marks an already-expired running timer as completed on reload', () => {
    const t0 = 10_000_000;
    const saved = startQuickTimer(5, t0);
    const restored = rehydrateTimerState(saved, DEFAULT_SETTINGS, t0 + 6 * MS_PER_MINUTE);
    expect(restored.expiredWhileAway).toBe(true);
    expect(restored.state.status).toBe('completed');
    expect(restored.state.remainingMs).toBe(0);
    expect(restored.state.endTime).toBeNull();
  });
});
