import { describe, expect, it } from 'vitest';
import { businessDate, comparisonWindows, monthWindow, parseMonth } from '../apps/api/src/analytics-domain.js';

describe('analytics calendar windows', () => {
  it('uses the Vietnam business date across the UTC day boundary', () => {
    expect(businessDate(new Date('2026-11-10T18:00:00.000Z'))).toBe('2026-11-11');
  });

  it('handles leap-year February and every calendar month length', () => {
    expect(parseMonth('2024-02').days).toBe(29);
    expect(parseMonth('2025-02').days).toBe(28);
    expect(parseMonth('2026-04').days).toBe(30);
    expect(parseMonth('2026-01').days).toBe(31);
  });

  it('limits a current-month comparison to matching elapsed days', () => {
    const result = comparisonWindows('2026-11', '2026-10', 'same_period', '2026-11-11');
    expect(result.a.dayCount).toBe(11);
    expect(result.b.dayCount).toBe(11);
    expect(result.a.endDate).toBe('2026-11-11');
    expect(result.b.endDate).toBe('2026-10-11');
    expect(result.a.to.toISOString()).toBe('2026-11-12T00:00:00.000Z');
    expect(result.b.to.toISOString()).toBe('2026-10-12T00:00:00.000Z');
  });

  it('clamps a same-period comparison to the shorter month', () => {
    const result = comparisonWindows('2024-03', '2024-02', 'same_period', '2026-11-11');
    expect(result.a.dayCount).toBe(29);
    expect(result.b.dayCount).toBe(29);
  });

  it('keeps completed historical months whole in full-month mode', () => {
    const result = comparisonWindows('2026-09', '2026-10', 'full_month', '2026-11-11');
    expect(result.a.dayCount).toBe(30);
    expect(result.b.dayCount).toBe(31);
    expect(result.a.complete).toBe(true);
    expect(result.b.complete).toBe(true);
  });

  it('marks unfinished and future periods without filling unobserved days', () => {
    const current = monthWindow('2026-11', '2026-11-11');
    const future = monthWindow('2026-12', '2026-11-11');
    expect(current.dayCount).toBe(11);
    expect(current.complete).toBe(false);
    expect(future.dayCount).toBe(0);
    expect(future.future).toBe(true);
    expect(future.endDate).toBeNull();
  });

  it('rejects invalid months', () => {
    expect(() => parseMonth('2026-13')).toThrow();
    expect(() => parseMonth('2026-2')).toThrow();
  });
});
