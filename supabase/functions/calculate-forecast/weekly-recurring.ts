// Weekly rules produce one instalment per displayed week, not synthetic arrears.
export function weeklyRecurringWeeks(
  ruleId: string,
  buckets: { weekDate: string }[],
  start: Date | null,
  end: Date | null,
  paid: Set<string>,
  existing: Set<string>,
): string[] {
  return buckets.filter(({ weekDate }) => {
    const date = new Date(weekDate);
    const key = `${ruleId}__${weekDate}`;
    return !(start && date < start) && !(end && date > end)
      && !paid.has(key) && !existing.has(key);
  }).map(({ weekDate }) => weekDate);
}