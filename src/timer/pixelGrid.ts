import type { TimerStatus } from './types';

export type PixelCellState = 'elapsed' | 'active' | 'remaining' | 'completed';

export interface PixelCell {
  index: number;
  state: PixelCellState;
}

export interface PixelGridLayout {
  totalMinutes: number;
  remainingMinutes: number;
  columns: number;
  rows: number;
  startRow: number;
  startColumn: number;
  cells: PixelCell[];
  minuteProgress: number;
}

const MS_PER_MINUTE = 60_000;

export function computeRemainingMinutes(remainingMs: number): number {
  if (remainingMs <= 0) {
    return 0;
  }
  return Math.ceil(remainingMs / MS_PER_MINUTE);
}

export function getAdaptiveColumns(totalMinutes: number): number {
  const clamped = Math.max(1, Math.min(120, Math.round(totalMinutes)));
  return Math.ceil(Math.sqrt(clamped));
}

export function buildPixelGrid(
  totalMs: number,
  remainingMs: number,
  status: TimerStatus,
): PixelGridLayout {
  const totalMinutes = Math.max(1, Math.min(120, Math.round(totalMs / MS_PER_MINUTE)));
  const remainingMinutes = Math.min(totalMinutes, computeRemainingMinutes(remainingMs));
  const elapsedMinutes = totalMinutes - remainingMinutes;
  const columns = getAdaptiveColumns(totalMinutes);
  const rows = columns;
  const emptySlots = columns * rows - totalMinutes;
  const startRow = Math.floor(emptySlots / columns) + 1;
  const startColumn = (emptySlots % columns) + 1;

  const remainderMs = remainingMs > 0 ? remainingMs % MS_PER_MINUTE : 0;
  const minuteProgress =
    remainingMs <= 0 ? 0 : remainderMs === 0 ? 1 : remainderMs / MS_PER_MINUTE;

  const cells: PixelCell[] = [];
  for (let i = 0; i < totalMinutes; i += 1) {
    if (status === 'completed') {
      cells.push({ index: i, state: 'completed' });
    } else if (i < elapsedMinutes) {
      cells.push({ index: i, state: 'elapsed' });
    } else if (i === elapsedMinutes && status === 'running' && remainingMinutes > 0) {
      cells.push({ index: i, state: 'active' });
    } else {
      cells.push({ index: i, state: 'remaining' });
    }
  }

  return {
    totalMinutes,
    remainingMinutes,
    columns,
    rows,
    startRow,
    startColumn,
    cells,
    minuteProgress,
  };
}

// Shifts the display by up to 7px horizontally and 9px vertically to reduce OLED burn-in.
export function computeBurnInOffset(step: number): { x: number; y: number } {
  const angle = step * 0.85;
  return {
    x: Math.round(Math.sin(angle) * 7),
    y: Math.round(Math.cos(angle * 0.7) * 9),
  };
}
