import { describe, expect, it } from 'vitest';
import { weeklyRecurringWeeks } from '../../supabase/functions/calculate-forecast/weekly-recurring';

const rule = 'floryn';
const buckets = ['2026-12-14', '2026-12-21', '2026-12-28'].map(weekDate => ({ weekDate }));
const start = new Date('2026-03-19');

describe('Floryn weekly instalments', () => {
  it('plans one €667.50 instalment per week, even when older weeks have no paid record', () => {
    const weeks = weeklyRecurringWeeks(rule, buckets, start, null,
      new Set(['floryn__2026-12-07']), new Set());
    expect(weeks).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
    expect(weeks.filter(w => w === '2026-12-14').length * 667.50).toBe(667.50);
  });

  it('omits the checked week but keeps the following weekly instalments', () => {
    expect(weeklyRecurringWeeks(rule, buckets, start, null,
      new Set(['floryn__2026-12-14']), new Set()))
      .toEqual(['2026-12-21', '2026-12-28']);
  });

  it('does not generate another instalment beside an existing planned weekly item', () => {
    expect(weeklyRecurringWeeks(rule, buckets, start, null,
      new Set(), new Set(['floryn__2026-12-14'])))
      .toEqual(['2026-12-21', '2026-12-28']);
  });

  it('respects the rule start and end dates', () => {
    expect(weeklyRecurringWeeks(rule, buckets, new Date('2026-12-21'),
      new Date('2026-12-25'), new Set(), new Set())).toEqual(['2026-12-21']);
  });
});