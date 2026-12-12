import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type TimerState,
} from './types';
import { clampMinutes, createInitialState } from './timerEngine';

const SETTINGS_KEY = 'dot_timer_settings_v1';
const STATE_KEY = 'dot_timer_state_v1';

export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return DEFAULT_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const presets = Array.isArray(parsed.quickPresets) && parsed.quickPresets.length === 4
      ? parsed.quickPresets.map((m) => clampMinutes(Number(m)))
      : DEFAULT_SETTINGS.quickPresets;

    return {
      displayMode: parsed.displayMode === 'numbers' ? 'numbers' : 'pixels',
      quickPresets: presets,
      pomodoro: {
        focusMinutes: clampMinutes(parsed.pomodoro?.focusMinutes ?? DEFAULT_SETTINGS.pomodoro.focusMinutes),
        shortBreakMinutes: clampMinutes(parsed.pomodoro?.shortBreakMinutes ?? DEFAULT_SETTINGS.pomodoro.shortBreakMinutes),
        longBreakMinutes: clampMinutes(parsed.pomodoro?.longBreakMinutes ?? DEFAULT_SETTINGS.pomodoro.longBreakMinutes),
        roundsPerCycle: Math.max(
          2,
          Math.min(8, Math.round(parsed.pomodoro?.roundsPerCycle ?? DEFAULT_SETTINGS.pomodoro.roundsPerCycle)),
        ),
        autoStartNext: Boolean(parsed.pomodoro?.autoStartNext ?? DEFAULT_SETTINGS.pomodoro.autoStartNext),
      },
      alerts: {
        chime: Boolean(parsed.alerts?.chime ?? DEFAULT_SETTINGS.alerts.chime),
        vibrate: Boolean(parsed.alerts?.vibrate ?? DEFAULT_SETTINGS.alerts.vibrate),
        flash: Boolean(parsed.alerts?.flash ?? DEFAULT_SETTINGS.alerts.flash),
        tone:
          parsed.alerts?.tone === 'wood' || parsed.alerts?.tone === 'bowl'
            ? parsed.alerts.tone
            : 'felt',
        volume: Math.max(0, Math.min(1, Number(parsed.alerts?.volume ?? DEFAULT_SETTINGS.alerts.volume))),
        preEndCue: Boolean(parsed.alerts?.preEndCue ?? DEFAULT_SETTINGS.alerts.preEndCue),
        notifications: Boolean(parsed.alerts?.notifications ?? DEFAULT_SETTINGS.alerts.notifications),
      },
      ambientAutoDim: Boolean(parsed.ambientAutoDim ?? DEFAULT_SETTINGS.ambientAutoDim),
      ambientDelaySeconds: Math.max(
        5,
        Math.min(120, Math.round(parsed.ambientDelaySeconds ?? DEFAULT_SETTINGS.ambientDelaySeconds)),
      ),
      keepScreenAwake: Boolean(parsed.keepScreenAwake ?? DEFAULT_SETTINGS.keepScreenAwake),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export interface RehydratedState {
  state: TimerState;
  expiredWhileAway: boolean;
}

export function rehydrateTimerState(
  saved: TimerState | null,
  settings: AppSettings,
  now: number,
): RehydratedState {
  if (!saved || typeof saved.totalMs !== 'number' || saved.totalMs <= 0) {
    return {
      state: createInitialState('quick', settings),
      expiredWhileAway: false,
    };
  }

  if (saved.status === 'running' && typeof saved.endTime === 'number') {
    const remainingMs = saved.endTime - now;
    if (remainingMs <= 0) {
      return {
        state: {
          ...saved,
          status: 'completed',
          remainingMs: 0,
          endTime: null,
        },
        expiredWhileAway: true,
      };
    }
    return {
      state: {
        ...saved,
        remainingMs,
      },
      expiredWhileAway: false,
    };
  }

  return {
    state: {
      ...saved,
      endTime: null,
    },
    expiredWhileAway: false,
  };
}

export function loadTimerState(settings: AppSettings, now: number): RehydratedState {
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    if (!raw) {
      return { state: createInitialState('quick', settings), expiredWhileAway: false };
    }
    const parsed = JSON.parse(raw) as TimerState;
    return rehydrateTimerState(parsed, settings, now);
  } catch {
    return { state: createInitialState('quick', settings), expiredWhileAway: false };
  }
}

export function saveTimerState(state: TimerState): void {
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}
