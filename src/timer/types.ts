export type AppMode = 'quick' | 'pomodoro';
export type DisplayMode = 'pixels' | 'numbers';
export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak';
export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';
export type ChimeTone = 'felt' | 'wood' | 'bowl';

export interface AlertSettings {
  chime: boolean;
  vibrate: boolean;
  flash: boolean;
  tone: ChimeTone;
  volume: number;
  preEndCue: boolean;
  notifications: boolean;
}

export interface PomodoroConfig {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  roundsPerCycle: number;
  autoStartNext: boolean;
}

export interface AppSettings {
  displayMode: DisplayMode;
  quickPresets: number[];
  pomodoro: PomodoroConfig;
  alerts: AlertSettings;
  ambientAutoDim: boolean;
  ambientDelaySeconds: number;
  keepScreenAwake: boolean;
}

export interface TimerState {
  mode: AppMode;
  status: TimerStatus;
  phase: PomodoroPhase;
  round: number;
  totalMs: number;
  remainingMs: number;
  endTime: number | null;
  preEndCueFired: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  displayMode: 'pixels',
  quickPresets: [5, 10, 25, 60],
  pomodoro: {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    roundsPerCycle: 4,
    autoStartNext: false,
  },
  alerts: {
    chime: true,
    vibrate: true,
    flash: true,
    tone: 'felt',
    volume: 0.55,
    preEndCue: false,
    notifications: false,
  },
  ambientAutoDim: true,
  ambientDelaySeconds: 15,
  keepScreenAwake: true,
};
