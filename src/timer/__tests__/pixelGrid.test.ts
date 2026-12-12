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

  it('chooses adaptive columns: 5-wide up to 25m and 10-wide above 25m', () => {
    expect(getAdaptiveColumns(3)).toBe(3);
    expect(getAdaptiveColumns(5)).toBe(5);
    expect(getAdaptiveColumns(10)).toBe(5);
    expect(getAdaptiveColumns(25)).toBe(5);
    expect(getAdaptiveColumns(26)).toBe(10);
    expect(getAdaptiveColumns(60)).toBe(10);
    expect(getAdaptiveColumns(120)).toBe(10);
  });

  it('builds a 5x5 matrix for 25m with active breathing lead dot while running', () => {
    const layout = buildPixelGrid(25 * 60_000, 22 * 60_000 + 30_000, 'running');
    expect(layout.columns).toBe(5);
    expect(layout.rows).toBe(5);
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
