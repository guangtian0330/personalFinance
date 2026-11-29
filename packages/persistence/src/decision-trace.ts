import {
  type AlgorithmDefinition,
  type AlgorithmJson,
  type AlgorithmParameters,
  ALGORITHM_REGISTRY,
} from '@finpath/core';
import { and, eq } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { DecisionTraceRepository } from './repository.js';
import { fundingPlanVersions } from './schema.js';

function canonicalJson(value: AlgorithmJson): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  if (Array.isArray(value)) return `[${Array.from(value, canonicalJson).join(',')}]`;
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as AlgorithmParameters;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key] as AlgorithmJson)}`)
      .join(',')}}`;
  }
  throw new TypeError(
    'Decision inputs require JSON values and safe integers; encode decimals as strings',
  );
}

async function hashSnapshot(snapshot: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function parseUtcTimestamp(value: string): number {
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== value) {
    throw new RangeError('Decision timestamps require canonical UTC ISO strings');
  }
  return instant.getTime();
}

export function createDecisionTraceRepository(
  database: PersistenceDatabase,
  registry: readonly AlgorithmDefinition[] = ALGORITHM_REGISTRY,
): DecisionTraceRepository {
  return {
    async accept(decision) {
      const definition = registry.find(
        ({ id, version }) => id === decision.algorithmId && version === decision.algorithmVersion,
      );
      if (!definition) throw new RangeError('Unknown algorithm version');
      const { input, policy = definition.defaultPolicy, ...identity } = decision;
      if (parseUtcTimestamp(identity.acceptedAt) < parseUtcTimestamp(identity.createdAt)) {
        throw new RangeError('Decision cannot be accepted before creation');
      }
      definition.validatePolicy?.(policy);
      const inputSnapshot = canonicalJson(input);
      const trace = {
        ...identity,
        inputSnapshot,
        policy: canonicalJson(policy),
        provenance: canonicalJson({
          specification: definition.specification,
          evidence: definition.evidence,
        }),
      };
      const record = { ...trace, inputHash: await hashSnapshot(inputSnapshot) };
      await database.insert(fundingPlanVersions).values(record);
      return record;
    },
    async read(workspaceId: string, id: string) {
      const record = await database
        .select()
        .from(fundingPlanVersions)
        .where(
          and(eq(fundingPlanVersions.workspaceId, workspaceId), eq(fundingPlanVersions.id, id)),
        )
        .get();
      if (!record || record.acceptedAt === null || record.acceptedBy === null) return undefined;
      if ((await hashSnapshot(record.inputSnapshot)) !== record.inputHash) {
        throw new Error('Decision input hash does not match the stored snapshot');
      }
      return { ...record, acceptedAt: record.acceptedAt, acceptedBy: record.acceptedBy };
    },
  };
}
