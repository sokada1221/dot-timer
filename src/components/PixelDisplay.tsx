import type { CSSProperties } from 'react';
import { buildPixelGrid } from '../timer/pixelGrid';
import type { PomodoroPhase, TimerStatus } from '../timer/types';

interface PixelDisplayProps {
  totalMs: number;
  remainingMs: number;
  status: TimerStatus;
  phase: PomodoroPhase;
  flashEnabled: boolean;
  ambient: boolean;
  onToggleView: () => void;
}

export function PixelDisplay({
  totalMs,
  remainingMs,
  status,
  phase,
  flashEnabled,
  ambient,
  onToggleView,
}: PixelDisplayProps) {
  const layout = buildPixelGrid(totalMs, remainingMs, status);
  const isBreak = phase === 'shortBreak' || phase === 'longBreak';
  const isDense = layout.columns > 5 || layout.rows > 6;

  const gridStyle = {
    '--grid-cols': layout.columns,
    '--grid-rows': layout.rows,
  } as CSSProperties;

  const minuteWord = layout.remainingMinutes === 1 ? 'minute' : 'minutes';
  const label =
    status === 'completed'
      ? 'Time complete. Tap to switch view.'
      : `${layout.remainingMinutes} ${minuteWord} remaining. Tap to switch to number view.`;

  return (
    <button
      type="button"
      className="display-surface pixel-surface"
      data-break={isBreak}
      data-status={status}
      data-flash={status === 'completed' && flashEnabled}
      data-ambient={ambient}
      data-dense={isDense}
      onClick={onToggleView}
      aria-label={label}
    >
      <div
        key={`${isBreak ? 'break' : 'focus'}-${layout.totalMinutes}`}
        className="pixel-matrix"
        style={gridStyle}
        role="presentation"
      >
        {layout.cells.map((cell) => (
          <span
            key={cell.index}
            className="pixel-dot"
            data-state={cell.state}
          />
        ))}
      </div>
      {!ambient && (
        <span className="display-caption" aria-hidden="true">
          {status === 'completed'
            ? 'done'
            : status === 'paused'
              ? 'paused'
              : `${layout.remainingMinutes}m`}
        </span>
      )}
    </button>
  );
}
