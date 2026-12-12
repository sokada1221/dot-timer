import { computeRemainingMinutes } from '../timer/pixelGrid';
import type { PomodoroPhase, TimerStatus } from '../timer/types';

interface NumberDisplayProps {
  remainingMs: number;
  status: TimerStatus;
  phase: PomodoroPhase;
  flashEnabled: boolean;
  ambient: boolean;
  onToggleView: () => void;
}

export function NumberDisplay({
  remainingMs,
  status,
  phase,
  flashEnabled,
  ambient,
  onToggleView,
}: NumberDisplayProps) {
  const minutes = computeRemainingMinutes(remainingMs);
  const isBreak = phase === 'shortBreak' || phase === 'longBreak';
  const minuteWord = minutes === 1 ? 'minute' : 'minutes';
  const label =
    status === 'completed'
      ? 'Time complete. Tap to switch to pixel view.'
      : `${minutes} ${minuteWord} remaining. Tap to switch to pixel view.`;

  return (
    <button
      type="button"
      className="display-surface number-surface"
      data-break={isBreak}
      data-status={status}
      data-flash={status === 'completed' && flashEnabled}
      data-ambient={ambient}
      onClick={onToggleView}
      aria-label={label}
    >
      <span className="number-value" aria-hidden="true">
        {minutes}
      </span>
      <span className="number-unit" aria-hidden="true">
        {status === 'completed'
          ? 'done'
          : status === 'paused'
            ? 'paused'
            : minutes === 1
              ? 'min'
              : 'min'}
      </span>
      <span
        className="number-pulse-dot"
        data-active={status === 'running'}
        aria-hidden="true"
      />
    </button>
  );
}
