import type { BudgetVersionResponse } from '@finpath/contracts';

export function budgetVersionsForMonthAt(
  versions: readonly BudgetVersionResponse[],
  month: string,
  currency: BudgetVersionResponse['currency'],
  now: number,
  periodType: BudgetVersionResponse['periodType'] = 'monthly',
) {
  const period = versions.filter(
    (item) =>
      item.periodType === periodType &&
      item.periodStart === `${month}-01` &&
      item.currency === currency,
  );
  const selected = period.find(({ state }) => state === 'active');
  if (!selected || selected.effectiveAt === null || Date.parse(selected.effectiveAt) <= now) {
    return { active: selected, scheduled: undefined };
  }

  const active = period.reduce<BudgetVersionResponse | undefined>((latest, item) => {
    if (
      item.state !== 'superseded' ||
      item.effectiveAt === null ||
      Date.parse(item.effectiveAt) > now ||
      (latest && latest.version > item.version)
    )
      return latest;
    return item;
  }, undefined);
  return { active, scheduled: selected };
}
