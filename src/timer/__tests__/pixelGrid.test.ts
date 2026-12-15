import { describe, expect, it } from 'vitest';
import {
  buildPixelGrid,
  computeBurnInOffset,
  computeRemainingMinutes,
  getAdaptiveColumns,
} from '../pixelGrid';

describe('pixelGrid', () => {
  it('computes remaining minutes with ceiling rounding and zero floor', () => {
    expect(computeRemainingMinutes(0)).toBe(0);
    expect(computeRemainingMinutes(-500)).toBe(0);
    expect(computeRemainingMinutes(1)).toBe(1);
    expect(computeRemainingMinutes(59_999)).toBe(1);
    expect(computeRemainingMinutes(60_000)).toBe(1);
    expect(computeRemainingMinutes(60_001)).toBe(2);
    expect(computeRemainingMinutes(25 * 60_000)).toBe(25);
  });

  it('chooses nearest-square columns across durations', () => {
    const expected: Array<[number, number]> = [
      [1, 1],
      [2, 2],
      [3, 2],
      [4, 2],
      [5, 3],
      [10, 4],
      [15, 4],
      [25, 5],
      [26, 6],
      [30, 6],
      [60, 8],
      [100, 10],
      [120, 11],
    ];

    for (const [minutes, columns] of expected) {
      expect(getAdaptiveColumns(minutes)).toBe(columns);
    }
  });

  it('aligns square durations with no top-left offset', () => {
    const cases: Array<[number, number]> = [
      [1, 1],
      [4, 2],
      [25, 5],
      [100, 10],
    ];

    for (const [minutes, side] of cases) {
      const layout = buildPixelGrid(minutes * 60_000, minutes * 60_000, 'idle');
      expect(layout.columns).toBe(side);
      expect(layout.rows).toBe(side);
      expect(layout.startRow).toBe(1);
      expect(layout.startColumn).toBe(1);
      expect(layout.cells).toHaveLength(minutes);
    }
  });

  it('places empty slots at the top-left of a true k-by-k square for non-square durations while preserving countdown order', () => {
    const cases: Array<[number, number, number, number]> = [
      [2, 2, 2, 1],
      [3, 2, 1, 2],
      [5, 3, 2, 2],
      [10, 4, 2, 3],
      [15, 4, 1, 2],
      [20, 5, 2, 1],
      [26, 6, 2, 5],
      [60, 8, 1, 5],
      [120, 11, 1, 2],
    ];

    for (const [minutes, side, startRow, startColumn] of cases) {
      const elapsed = Math.min(2, minutes - 1);
      const remainingMs = (minutes - elapsed) * 60_000 - 30_000;
      const layout = buildPixelGrid(minutes * 60_000, remainingMs, 'running');
      const emptySlots = side * side - minutes;

      expect(layout.columns).toBe(side);
      expect(layout.rows).toBe(side);
      expect(layout.startRow).toBe(startRow);
      expect(layout.startColumn).toBe(startColumn);
      expect(layout.startRow).toBe(Math.floor(emptySlots / side) + 1);
      expect(layout.startColumn).toBe((emptySlots % side) + 1);
      expect(layout.cells).toHaveLength(minutes);

      const states = layout.cells.map((c) => c.state);
      expect(states.slice(0, elapsed).every((s) => s === 'elapsed')).toBe(true);
      expect(states[elapsed]).toBe('active');
      expect(states.slice(elapsed + 1).every((s) => s === 'remaining')).toBe(true);
    }
  });

  it('builds a 5x5 matrix for 25m with active breathing lead dot while running', () => {
    const layout = buildPixelGrid(25 * 60_000, 22 * 60_000 + 30_000, 'running');
    expect(layout.columns).toBe(5);
    expect(layout.rows).toBe(5);
    expect(layout.startRow).toBe(1);
    expect(layout.startColumn).toBe(1);
    expect(layout.remainingMinutes).toBe(23);

    const states = layout.cells.map((c) => c.state);
    expect(states.slice(0, 2)).toEqual(['elapsed', 'elapsed']);
    expect(states[2]).toBe('active');
    expect(states.slice(3).every((s) => s === 'remaining')).toBe(true);
  });

  it('keeps final minute lit as single active dot', () => {
    const layout = buildPixelGrid(5 * 60_000, 12_000, 'running');
    expect(layout.remainingMinutes).toBe(1);
    expect(layout.cells.map((c) => c.state)).toEqual([
      'elapsed',
      'elapsed',
      'elapsed',
      'elapsed',
      'active',
    ]);
  });

  it('marks all cells completed when finished', () => {
    const layout = buildPixelGrid(10 * 60_000, 0, 'completed');
    expect(layout.remainingMinutes).toBe(0);
    expect(layout.cells.every((c) => c.state === 'completed')).toBe(true);
  });

  it('bounds burn-in offset to 7px horizontally and 9px vertically', () => {
    for (let step = 0; step < 30; step += 1) {
      const { x, y } = computeBurnInOffset(step);
      expect(Math.abs(x)).toBeLessThanOrEqual(7);
      expect(Math.abs(y)).toBeLessThanOrEqual(9);
    }
  });
});
