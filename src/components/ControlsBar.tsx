import { getNextPomodoroStep, getPhaseLabel } from '../timer/timerEngine';
import type { AppSettings, TimerState } from '../timer/types';
import { PauseIcon, PlayIcon, ResetIcon, SkipIcon } from './Icons';

interface ControlsBarProps {
  state: TimerState;
  settings: AppSettings;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onSkip: () => void;
  onNextPhase: () => void;
  onRepeatQuick: () => void;
}

export function ControlsBar({
  state,
  settings,
  onStart,
  onPause,
  onReset,
  onSkip,
  onNextPhase,
  onRepeatQuick,
}: ControlsBarProps) {
  if (state.status === 'completed') {
    if (state.mode === 'pomodoro') {
      const next = getNextPomodoroStep(
        state.phase,
        state.round,
        settings.pomodoro.roundsPerCycle,
      );
      const nextLabel = getPhaseLabel('pomodoro', next.phase);
      return (
        <div className="controls-bar">
          <button type="button" className="btn-secondary" onClick={onReset}>
            Dismiss
          </button>
          <button type="button" className="btn-primary" onClick={onNextPhase}>
            Start {nextLabel}
          </button>
        </div>
      );
    }

    const totalMinutes = Math.max(1, Math.round(state.totalMs / 60_000));
    return (
      <div className="controls-bar">
        <button type="button" className="btn-secondary" onClick={onReset}>
          Done
        </button>
        <button type="button" className="btn-primary" onClick={onRepeatQuick}>
          Repeat {totalMinutes}m
        </button>
      </div>
    );
  }

  if (state.status === 'idle' && state.mode === 'pomodoro') {
    const label = getPhaseLabel('pomodoro', state.phase);
    return (
      <div className="controls-bar">
        <button
          type="button"
          className="btn-primary btn-wide"
          onClick={onStart}
        >
          <PlayIcon className="icon-sm" />
          <span>Start {label}</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onSkip}
          aria-label="Skip to next phase"
          title="Skip phase"
        >
          <SkipIcon className="icon-md" />
        </button>
      </div>
    );
  }

  return (
    <div className="controls-bar">
      <button
        type="button"
        className="icon-btn"
        onClick={onReset}
        aria-label="Reset timer"
        title="Reset"
      >
        <ResetIcon className="icon-md" />
      </button>

      {state.status === 'running' ? (
        <button
          type="button"
          className="btn-primary btn-wide"
          onClick={onPause}
          aria-label="Pause timer"
        >
          <PauseIcon className="icon-sm" />
          <span>Pause</span>
        </button>
      ) : (
        <button
          type="button"
          className="btn-primary btn-wide"
          onClick={onStart}
          aria-label="Resume timer"
        >
          <PlayIcon className="icon-sm" />
          <span>Resume</span>
        </button>
      )}

      {state.mode === 'pomodoro' ? (
        <button
          type="button"
          className="icon-btn"
          onClick={onSkip}
          aria-label="Skip phase"
          title="Skip phase"
        >
          <SkipIcon className="icon-md" />
        </button>
      ) : (
        <span className="controls-spacer" aria-hidden="true" />
      )}
    </div>
  );
}
