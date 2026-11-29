export interface FundingCandidate {
  readonly id: string;
  readonly gapMinor: bigint;
  readonly remainingMonths: number | null;
  readonly active: boolean;
  readonly protectedMinor: bigint;
}

export function proposeFundingPlan(
  months: readonly { readonly month: string; readonly capacityMinor: bigint }[],
  candidates: readonly FundingCandidate[],
  activeCount: number,
  remainderGoalId?: string,
) {
  if (
    !Number.isInteger(activeCount) ||
    activeCount < 0 ||
    activeCount > 3 ||
    months.some(({ capacityMinor }) => capacityMinor < 0n) ||
    new Set(candidates.map(({ id }) => id)).size !== candidates.length ||
    candidates.some(
      ({ gapMinor, protectedMinor, remainingMonths }) =>
        gapMinor < 0n ||
        protectedMinor < 0n ||
        (remainingMonths !== null &&
          (!Number.isSafeInteger(remainingMonths) || remainingMonths < 0)),
    )
  ) {
    throw new RangeError('Invalid allocation capacity or candidate');
  }
  const protectedGoals = candidates.filter(({ protectedMinor }) => protectedMinor > 0n);
  const selected = new Set<string>();
  let activeSlots = activeCount;
  for (const goal of [...protectedGoals, ...candidates]) {
    if (selected.has(goal.id) || goal.gapMinor === 0n || goal.remainingMonths === 0) continue;
    if (selected.size === 3 || (!goal.active && activeSlots >= 3)) {
      if (goal.protectedMinor > 0n) return infeasible('PROTECTED_GOAL_LIMIT');
      continue;
    }
    selected.add(goal.id);
    if (!goal.active) activeSlots += 1;
  }

  const gaps = new Map(candidates.map(({ id, gapMinor }) => [id, gapMinor]));
  const lines = [];
  const warnings = new Set<string>();
  for (const [index, { month, capacityMinor }] of months.entries()) {
    let cash = capacityMinor;
    const amounts = new Map<string, bigint>();
    const needs = new Map<string, bigint>();
    for (const goal of candidates) {
      const gap = gaps.get(goal.id) ?? 0n;
      const remainingMonths = goal.remainingMonths === null ? null : goal.remainingMonths - index;
      if (gap === 0n) continue;
      if (remainingMonths !== null && remainingMonths <= 0) {
        if (goal.protectedMinor > 0n) return infeasible('PROTECTED_CONTRIBUTION_CONFLICT');
        warnings.add('DEADLINE_SHORTFALL');
        continue;
      }
      if (remainingMonths !== null) {
        const divisor = BigInt(remainingMonths);
        needs.set(goal.id, (gap + divisor - 1n) / divisor);
      }
      if (goal.protectedMinor > 0n) {
        if (goal.protectedMinor > cash || goal.protectedMinor > gap) {
          return infeasible('PROTECTED_CONTRIBUTION_CONFLICT');
        }
        amounts.set(goal.id, goal.protectedMinor);
        cash -= goal.protectedMinor;
      }
    }

    for (const goal of candidates) {
      if (!selected.has(goal.id) || goal.protectedMinor > 0n) continue;
      const need = needs.get(goal.id) ?? 0n;
      const proposed = minimum(need, cash);
      amounts.set(goal.id, proposed);
      cash -= proposed;
    }

    const remainder = candidates.find(({ id }) => id === remainderGoalId);
    if (
      remainder &&
      remainder.protectedMinor === 0n &&
      selected.has(remainder.id) &&
      (remainder.remainingMonths === null || needs.has(remainder.id))
    ) {
      const allocated = amounts.get(remainder.id) ?? 0n;
      const room = (gaps.get(remainder.id) ?? 0n) - allocated;
      amounts.set(remainder.id, allocated + minimum(room, cash));
    }

    for (const goal of candidates) {
      const gap = gaps.get(goal.id) ?? 0n;
      const proposed = amounts.get(goal.id) ?? 0n;
      const need = needs.get(goal.id);
      const shortfall =
        goal.remainingMonths === index
          ? gap
          : need !== undefined && need > proposed
            ? need - proposed
            : 0n;
      const reasons = [];
      if (gap > 0n && goal.remainingMonths !== 0 && !selected.has(goal.id))
        reasons.push('GOAL_LIMIT', 'PAUSE_CANDIDATE');
      if (shortfall > 0n) {
        warnings.add('FUNDING_SHORTFALL');
        reasons.push('FUNDING_SHORTFALL');
        if (proposed === 0n && !reasons.includes('PAUSE_CANDIDATE'))
          reasons.push('PAUSE_CANDIDATE');
      }
      if (gap > 0n && goal.remainingMonths !== null && need === undefined)
        reasons.push('DEADLINE_SHORTFALL');
      if (goal.protectedMinor > 0n && proposed > 0n) reasons.push('PROTECTED_CONTRIBUTION');
      const etaMonths = proposed > 0n ? (gap + proposed - 1n) / proposed : null;
      lines.push({
        goalId: goal.id,
        month,
        proposedMinor: proposed.toString(),
        shortfallMinor: shortfall.toString(),
        etaMonths: etaMonths?.toString() ?? null,
        reasonCodes: reasons,
      });
      gaps.set(goal.id, gap - proposed);
    }
  }
  return { status: 'ready' as const, lines, warnings: [...warnings] };
}

function infeasible(reason: string) {
  return { status: 'infeasible' as const, lines: [], warnings: [reason] };
}

function minimum(left: bigint, right: bigint): bigint {
  if (left < right) return left;
  return right;
}
