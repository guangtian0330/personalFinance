import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ALGORITHM_REGISTRY, PRIORITY_WEIGHT_POLICY } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';

const decision = {
  id: 'synthetic-plan-v1',
  workspaceId: 'synthetic-local-workspace',
  algorithmId: 'GOAL_PRIORITY_MCDA',
  algorithmVersion: '1.0.0',
  input: { currency: 'CAD', scores: [4, 3, 5], gapMinor: '9007199254740993' },
  createdAt: '2026-01-01T00:00:00.000Z',
  acceptedAt: '2026-01-01T00:01:00.000Z',
  acceptedBy: 'synthetic-local-developer',
};

let directory;
let databasePath;
let local;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'finpath-decision-'));
  databasePath = join(directory, 'ledger.sqlite3');
  local = openLocalLedger({ databasePath, seedDemoWorkspace: true });
});

afterEach(() => {
  local?.close();
  rmSync(directory, { recursive: true, force: true });
});

test('accepted input and policy replay across a synthetic algorithm upgrade', async () => {
  const original = await local.decisions.accept(decision);
  expect(original.inputHash).toMatch(/^[a-f0-9]{64}$/);
  expect(JSON.parse(original.policy)).toEqual(PRIORITY_WEIGHT_POLICY);
  expect(JSON.parse(original.provenance)).toEqual({
    specification: 'PRIORITY',
    evidence: ['REFERENCE_METHOD', 'PRODUCT_POLICY'],
  });
  local.close();
  local = undefined;

  const v2Policy = { importance: '0.50', urgency: '0.30', delayCost: '0.20' };
  const originalDefinition = ALGORITHM_REGISTRY.find(({ id }) => id === decision.algorithmId);
  local = openLocalLedger({
    databasePath,
    seedDemoWorkspace: false,
    algorithmRegistry: [{ ...originalDefinition, version: '2.0.0', defaultPolicy: v2Policy }],
  });
  const upgraded = await local.decisions.accept({
    ...decision,
    id: 'synthetic-plan-v2',
    algorithmVersion: '2.0.0',
    input: { gapMinor: '9007199254740993', scores: [4, 3, 5], currency: 'CAD' },
  });
  expect(upgraded.inputHash).toBe(original.inputHash);
  expect(JSON.parse(upgraded.policy)).toEqual(v2Policy);
  expect(await local.decisions.read(decision.workspaceId, decision.id)).toEqual(original);
  expect(await local.decisions.read(decision.workspaceId, upgraded.id)).toEqual(upgraded);
  expect(await local.decisions.read('synthetic-other-workspace', decision.id)).toBeUndefined();
});

test('rejects unknown versions, invalid weights, invalid hashes and changes to accepted records', async () => {
  await expect(local.decisions.accept({ ...decision, algorithmVersion: '9.0.0' })).rejects.toThrow(
    'Unknown algorithm version',
  );
  await expect(
    local.decisions.accept({
      ...decision,
      policy: { importance: '0.45', urgency: '0.35', delayCost: '0.19' },
    }),
  ).rejects.toThrow('Priority weights must sum to one');
  await expect(
    local.decisions.accept({ ...decision, input: { unsafe: Number.MAX_SAFE_INTEGER + 1 } }),
  ).rejects.toThrow('safe integers');
  expect(await local.decisions.read(decision.workspaceId, decision.id)).toBeUndefined();
  await local.decisions.accept(decision);
  const native = new DatabaseSync(databasePath);
  try {
    expect(() => native.exec("UPDATE funding_plan_versions SET policy_json = '{}'")).toThrow(
      'immutable',
    );
    expect(() => native.exec('DELETE FROM funding_plan_versions')).toThrow('immutable');
    expect(() =>
      native.exec(
        'INSERT OR REPLACE INTO funding_plan_versions SELECT * FROM funding_plan_versions',
      ),
    ).toThrow('immutable');
    native.exec(`
      INSERT INTO funding_plan_versions
      SELECT 'synthetic-corrupt', workspace_id, algorithm_id, algorithm_version,
             '${'0'.repeat(64)}', input_snapshot_json, policy_json, provenance_json,
             created_at, accepted_at, accepted_by
      FROM funding_plan_versions
    `);
    await expect(local.decisions.read(decision.workspaceId, 'synthetic-corrupt')).rejects.toThrow(
      'hash',
    );
  } finally {
    native.close();
  }
});

test('only active owner/editor membership in the decision workspace may accept', async () => {
  const native = new DatabaseSync(databasePath);
  try {
    native.exec(`
      INSERT INTO users (id) VALUES ('synthetic-viewer'), ('synthetic-suspended'), ('synthetic-editor');
      INSERT INTO memberships (workspace_id, user_id, role, status) VALUES
        ('synthetic-local-workspace', 'synthetic-viewer', 'viewer', 'active'),
        ('synthetic-local-workspace', 'synthetic-suspended', 'owner', 'suspended'),
        ('synthetic-local-workspace', 'synthetic-editor', 'editor', 'active');
    `);
    for (const acceptedBy of ['synthetic-viewer', 'synthetic-suspended', 'synthetic-outsider']) {
      await expect(local.decisions.accept({ ...decision, acceptedBy })).rejects.toThrow();
    }
    expect(await local.decisions.read(decision.workspaceId, decision.id)).toBeUndefined();
    await expect(
      local.decisions.accept({ ...decision, acceptedAt: '2025-12-31T00:00:00.000Z' }),
    ).rejects.toThrow('before creation');
    await expect(
      local.decisions.accept({ ...decision, acceptedBy: 'synthetic-editor' }),
    ).resolves.toMatchObject({ acceptedBy: 'synthetic-editor' });
    native.exec(`
      INSERT INTO funding_plan_versions
      SELECT 'synthetic-draft', workspace_id, algorithm_id, algorithm_version, input_hash,
             input_snapshot_json, policy_json, provenance_json, created_at, NULL, NULL
      FROM funding_plan_versions
    `);
    expect(() =>
      native.exec(`
      UPDATE funding_plan_versions
      SET accepted_at = '2026-01-01T00:01:00.000Z', accepted_by = 'synthetic-viewer'
      WHERE id = 'synthetic-draft'
    `),
    ).toThrow('active owner or editor');
    expect(() =>
      native.exec(`
      UPDATE OR REPLACE funding_plan_versions
      SET id = 'synthetic-plan-v1' WHERE id = 'synthetic-draft'
    `),
    ).toThrow('immutable');
  } finally {
    native.close();
  }
});
