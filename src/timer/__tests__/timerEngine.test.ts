import { describe, expect, it } from 'vitest';
import {
  advancePomodoroPhase,
  createInitialState,
  MS_PER_MINUTE,
  parseLaunchIntent,
  pauseTimer,
  resetTimer,
  startQuickTimer,
  startTimer,
  tickTimer,
} from '../timerEngine';
import { DEFAULT_SETTINGS } from '../types';

describe('timerEngine', () => {
  it('computes drift-free countdown from wall-clock endTime across large jumps', () => {
    const t0 = 1_700_000_000_000;
    const running = startQuickTimer(25, t0);

    // Simulate the device sleeping for 18 minutes and 20 seconds.
    const t1 = t0 + 18 * MS_PER_MINUTE + 20_000;
    const afterWake = tickTimer(running, t1);
    expect(afterWake.justCompleted).toBe(false);
    expect(afterWake.state.remainingMs).toBe(6 * MS_PER_MINUTE + 40_000);

    // Jump past the end time.
    const afterEnd = tickTimer(afterWake.state, t0 + 25 * MS_PER_MINUTE + 4000);
    expect(afterEnd.justCompleted).toBe(true);
    expect(afterEnd.state.status).toBe('completed');
    expect(afterEnd.state.remainingMs).toBe(0);
    expect(afterEnd.state.endTime).toBeNull();
  });

  it('fires pre-end cue exactly once when crossing 1 minute remaining', () => {
    const t0 = 1_000_000;
    const running = startQuickTimer(5, t0);

    const beforeMinute = tickTimer(running, t0 + 3 * MS_PER_MINUTE + 59_000);
    expect(beforeMinute.justHitPreEnd).toBe(false);

    const atMinute = tickTimer(beforeMinute.state, t0 + 4 * MS_PER_MINUTE);
    expect(atMinute.justHitPreEnd).toBe(true);
    expect(atMinute.state.preEndCueFired).toBe(true);

    const afterMinute = tickTimer(atMinute.state, t0 + 4 * MS_PER_MINUTE + 10_000);
    expect(afterMinute.justHitPreEnd).toBe(false);
  });

  it('preserves remaining duration across pause and resume', () => {
    const t0 = 1_000_000;
    const running = startQuickTimer(10, t0);
    const paused = pauseTimer(running, t0 + 3 * MS_PER_MINUTE);
    expect(paused.status).toBe('paused');
    expect(paused.remainingMs).toBe(7 * MS_PER_MINUTE);

    const resumed = startTimer(paused, DEFAULT_SETTINGS, t0 + 50 * MS_PER_MINUTE);
    expect(resumed.status).toBe('running');
    expect(resumed.endTime).toBe(t0 + 57 * MS_PER_MINUTE);
  });

  it('completes instead of pausing when pauseTimer runs at or past endTime', () => {
    const t0 = 1_000_000;
    const running = startQuickTimer(5, t0);
    const completed = pauseTimer(running, t0 + 5 * MS_PER_MINUTE);

    expect(completed.status).toBe('completed');
    expect(completed.remainingMs).toBe(0);
    expect(completed.endTime).toBeNull();
  });

  it('cycles Pomodoro Focus -> Short Break -> ... -> Long Break -> Focus round 1', () => {
    const now = 5_000_000;
    let state = createInitialState('pomodoro', DEFAULT_SETTINGS);
    expect(state.phase).toBe('focus');
    expect(state.round).toBe(1);

    for (let r = 1; r < 4; r += 1) {
      state = advancePomodoroPhase(state, DEFAULT_SETTINGS, now);
      expect(state.phase).toBe('shortBreak');
      expect(state.round).toBe(r);
      expect(state.totalMs).toBe(5 * MS_PER_MINUTE);

      state = advancePomodoroPhase(state, DEFAULT_SETTINGS, now);
      expect(state.phase).toBe('focus');
      expect(state.round).toBe(r + 1);
      expect(state.totalMs).toBe(25 * MS_PER_MINUTE);
    }

    // Round 4 focus completes -> long break
    state = advancePomodoroPhase(state, DEFAULT_SETTINGS, now);
    expect(state.phase).toBe('longBreak');
    expect(state.round).toBe(4);
    expect(state.totalMs).toBe(15 * MS_PER_MINUTE);

    // Long break completes -> round 1 focus
    state = advancePomodoroPhase(state, DEFAULT_SETTINGS, now, true);
    expect(state.phase).toBe('focus');
    expect(state.round).toBe(1);
    expect(state.status).toBe('running');
    expect(state.endTime).toBe(now + 25 * MS_PER_MINUTE);
  });

  it('resets back to idle with current phase duration', () => {
    const t0 = 1_000_000;
    const running = startQuickTimer(60, t0);
    const afterTick = tickTimer(running, t0 + 20 * MS_PER_MINUTE).state;
    const reset = resetTimer(afterTick, DEFAULT_SETTINGS);
    expect(reset.status).toBe('idle');
    expect(reset.remainingMs).toBe(60 * MS_PER_MINUTE);
    expect(reset.endTime).toBeNull();
  });

  it('parses Android PWA shortcut URL intents', () => {
    const now = 2_000_000;
    const quick = parseLaunchIntent('?start=25', DEFAULT_SETTINGS, now);
    expect(quick?.mode).toBe('quick');
    expect(quick?.status).toBe('running');
    expect(quick?.totalMs).toBe(25 * MS_PER_MINUTE);

    const pomo = parseLaunchIntent('?mode=pomodoro&autostart=1', DEFAULT_SETTINGS, now);
    expect(pomo?.mode).toBe('pomodoro');
    expect(pomo?.status).toBe('running');
    expect(pomo?.phase).toBe('focus');

    expect(parseLaunchIntent('', DEFAULT_SETTINGS, now)).toBeNull();
  });
});
