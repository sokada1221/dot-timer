import type { AppMode, AppSettings, PomodoroPhase, TimerState } from './types';

export const MS_PER_MINUTE = 60_000;
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 120;

export function clampMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) {
    return 25;
  }
  return Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, Math.round(minutes)));
}

export function getPhaseDurationMinutes(phase: PomodoroPhase, settings: AppSettings): number {
  switch (phase) {
    case 'focus':
      return clampMinutes(settings.pomodoro.focusMinutes);
    case 'shortBreak':
      return clampMinutes(settings.pomodoro.shortBreakMinutes);
    case 'longBreak':
      return clampMinutes(settings.pomodoro.longBreakMinutes);
  }
}

export function getPhaseLabel(mode: AppMode, phase: PomodoroPhase): string {
  if (mode === 'quick') {
    return 'Timer';
  }
  switch (phase) {
    case 'focus':
      return 'Focus';
    case 'shortBreak':
      return 'Short Break';
    case 'longBreak':
      return 'Long Break';
  }
}

export function createInitialState(mode: AppMode, settings: AppSettings): TimerState {
  const defaultMinutes =
    mode === 'pomodoro'
      ? getPhaseDurationMinutes('focus', settings)
      : clampMinutes(settings.quickPresets[2] ?? 25);
  const totalMs = defaultMinutes * MS_PER_MINUTE;

  return {
    mode,
    status: 'idle',
    phase: 'focus',
    round: 1,
    totalMs,
    remainingMs: totalMs,
    endTime: null,
    preEndCueFired: false,
  };
}

export function startQuickTimer(minutes: number, now: number): TimerState {
  const clamped = clampMinutes(minutes);
  const totalMs = clamped * MS_PER_MINUTE;

  return {
    mode: 'quick',
    status: 'running',
    phase: 'focus',
    round: 1,
    totalMs,
    remainingMs: totalMs,
    endTime: now + totalMs,
    preEndCueFired: false,
  };
}

export function startTimer(state: TimerState, settings: AppSettings, now: number): TimerState {
  if (state.status === 'running') {
    return state;
  }

  if (state.status === 'paused' && state.remainingMs > 0) {
    return {
      ...state,
      status: 'running',
      endTime: now + state.remainingMs,
    };
  }

  const totalMs =
    state.mode === 'pomodoro'
      ? getPhaseDurationMinutes(state.phase, settings) * MS_PER_MINUTE
      : state.totalMs > 0
        ? state.totalMs
        : 25 * MS_PER_MINUTE;

  return {
    ...state,
    status: 'running',
    totalMs,
    remainingMs: totalMs,
    endTime: now + totalMs,
    preEndCueFired: false,
  };
}

export function pauseTimer(state: TimerState, now: number): TimerState {
  if (state.status !== 'running' || state.endTime === null) {
    return state;
  }
  const remainingMs = Math.max(0, state.endTime - now);
  if (remainingMs === 0) {
    return {
      ...state,
      status: 'completed',
      remainingMs: 0,
      endTime: null,
    };
  }
  return {
    ...state,
    status: 'paused',
    remainingMs,
    endTime: null,
  };
}

export function resetTimer(state: TimerState, settings: AppSettings): TimerState {
  const totalMs =
    state.mode === 'pomodoro'
      ? getPhaseDurationMinutes(state.phase, settings) * MS_PER_MINUTE
      : state.totalMs;

  return {
    ...state,
    status: 'idle',
    totalMs,
    remainingMs: totalMs,
    endTime: null,
    preEndCueFired: false,
  };
}

export function getNextPomodoroStep(
  phase: PomodoroPhase,
  round: number,
  roundsPerCycle: number,
): { phase: PomodoroPhase; round: number } {
  const safeRounds = Math.max(1, Math.round(roundsPerCycle));
  if (phase === 'focus') {
    if (round >= safeRounds) {
      return { phase: 'longBreak', round: safeRounds };
    }
    return { phase: 'shortBreak', round };
  }
  if (phase === 'shortBreak') {
    return { phase: 'focus', round: Math.min(safeRounds, round + 1) };
  }
  return { phase: 'focus', round: 1 };
}

export function advancePomodoroPhase(
  state: TimerState,
  settings: AppSettings,
  now: number,
  autoStart = false,
): TimerState {
  const next = getNextPomodoroStep(state.phase, state.round, settings.pomodoro.roundsPerCycle);
  const totalMs = getPhaseDurationMinutes(next.phase, settings) * MS_PER_MINUTE;

  return {
    mode: 'pomodoro',
    status: autoStart ? 'running' : 'idle',
    phase: next.phase,
    round: next.round,
    totalMs,
    remainingMs: totalMs,
    endTime: autoStart ? now + totalMs : null,
    preEndCueFired: false,
  };
}

export interface TickResult {
  state: TimerState;
  justCompleted: boolean;
  justHitPreEnd: boolean;
}

export function tickTimer(state: TimerState, now: number): TickResult {
  if (state.status !== 'running' || state.endTime === null) {
    return { state, justCompleted: false, justHitPreEnd: false };
  }

  const remainingMs = Math.max(0, state.endTime - now);
  if (remainingMs === 0) {
    return {
      state: {
        ...state,
        status: 'completed',
        remainingMs: 0,
        endTime: null,
      },
      justCompleted: true,
      justHitPreEnd: false,
    };
  }

  const shouldTriggerPreEnd =
    !state.preEndCueFired &&
    state.totalMs > 2 * MS_PER_MINUTE &&
    remainingMs <= MS_PER_MINUTE;

  return {
    state: {
      ...state,
      remainingMs,
      preEndCueFired: state.preEndCueFired || shouldTriggerPreEnd,
    },
    justCompleted: false,
    justHitPreEnd: shouldTriggerPreEnd,
  };
}

export function parseLaunchIntent(
  search: string,
  settings: AppSettings,
  now: number,
): TimerState | null {
  const params = new URLSearchParams(search);
  const startParam = params.get('start');
  const modeParam = params.get('mode');
  const autoStartParam = params.get('autostart');

  if (startParam !== null) {
    const minutes = Number(startParam);
    if (Number.isFinite(minutes) && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES) {
      return startQuickTimer(minutes, now);
    }
  }

  if (modeParam === 'pomodoro') {
    const base = createInitialState('pomodoro', settings);
    if (autoStartParam === '1' || autoStartParam === 'true') {
      return startTimer(base, settings, now);
    }
    return base;
  }

  if (modeParam === 'quick') {
    return createInitialState('quick', settings);
  }

  return null;
}
