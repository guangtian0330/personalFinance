import { type MonthlyCashForecastInput, projectMonthlyCash } from '@finpath/core';
import { hashInputs } from './audit-hash.ts';

export async function forecastMonthlyCash(input: MonthlyCashForecastInput) {
  const projection = projectMonthlyCash(input);
  const { algorithmId, version } = projection;
  return { ...projection, inputHash: await hashInputs({ algorithmId, version, input }) };
}
