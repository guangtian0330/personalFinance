import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BackupV1Schema } from '@finpath/contracts';
import { createJournalTransaction, serializeSafeCsv } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const at = '2028-02-01T12:00:00.000Z';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};
const root = 'http://127.0.0.1:8787/api/v1/private';
const money = (amountMinor) => ({ currency: 'CAD', amountMinor });

test('CSV protects sensitive literal text and preserves quotes, separators and record boundaries', () => {
  expect(serializeSafeCsv([['  @synthetic', 'one,"two"', 'third\nline']])).toBe(
    '"\'  @synthetic","one,""two""","third\nline"\r\n',
  );
});

test('scoped versioned backup preserves totals, validates read-only and rejects invalid archives', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m07-04-'));
  const sourcePath = join(folder, 'source.sqlite3');
  const targetPath = join(folder, 'target.sqlite3');
  const source = openLocalLedger({ databasePath: sourcePath, seedDemoWorkspace: true });
  const target = openLocalLedger({ databasePath: targetPath, seedDemoWorkspace: false });
  const sourceDb = new DatabaseSync(sourcePath);
  const targetDb = new DatabaseSync(targetPath);
  const app = createApp(auth, source);
  const targetApp = createApp(auth, target);
  const get = (handler, path) => handler.request(`${root}/${path}`);
  const validate = (handler, backup) =>
    handler.request(`${root}/backups/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backup),
    });
  try {
    sourceDb
      .prepare('UPDATE users SET auth_provider_subject = ?, email_normalized = ? WHERE id = ?')
      .run('synthetic-secret-marker', 'synthetic-identity@example.invalid', actor);
    const categories = await source.categories.list(workspace);
    const category = categories.find((row) => row.flowType === 'expense');
    const opening = createJournalTransaction(
      {
        id: 'opening',
        workspaceId: workspace,
        actorId: actor,
        kind: 'opening_balance',
        occurredAt: at,
        description: '  @synthetic transaction',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(12000n) },
          { accountId: 'demo-opening-equity-cad', side: 'credit', amount: money(12000n) },
        ],
      },
      await source.ledger.listAccounts(workspace),
    );
    await source.ledger.createAtomically(opening, 'synthetic-private-key-marker', 'synthetic-hash');
    await source.budgets.createDraft(workspace, actor, 'budget', {
      periodType: 'monthly',
      periodStart: '2028-02-01',
      periodEnd: '2028-03-01',
      currency: 'CAD',
      lines: [{ categoryId: category.id, planned: money(18000n) }],
    });
    await source.budgets.activate(workspace, 'budget', 1, at);
    await source.goals.create(
      workspace,
      actor,
      {
        id: 'goal',
        title: 'Synthetic goal',
        goalType: 'simple',
        target: money(5000n),
        deadline: null,
        components: [],
      },
      at,
    );
    await source.goals.transition(workspace, actor, 'goal', 1, 'queued', 'Synthetic', at);
    await source.goals.transition(workspace, actor, 'goal', 2, 'active', 'Synthetic', at);
    await source.reservations.commit(workspace, actor, {
      groupId: 'reserve',
      accountId: 'demo-checking-cad',
      goalId: 'goal',
      action: 'reserve',
      amount: money(5000n),
      at,
    });

    const exported = await get(app, 'exports/backup');
    expect(exported.status).toBe(200);
    expect(exported.headers.get('cache-control')).toBe('no-store');
    expect(exported.headers.get('content-disposition')).toContain('finpath-backup-v1.json');
    const raw = await exported.text();
    expect(raw).not.toMatch(
      /synthetic-secret-marker|example\.invalid|synthetic-private-key-marker/,
    );
    const backup = BackupV1Schema.parse(JSON.parse(raw));
    expect(backup.journals).toHaveLength(1);
    expect(backup.budgets[0].lines[0].planned.amountMinor).toBe('18000');
    expect(backup.allocations[0].amountMinor).toBe('5000');
    expect(backup.goals[0].events).toHaveLength(3);
    const csv = await get(app, 'exports/csv');
    expect(csv.status).toBe(200);
    expect(await csv.text()).toContain('"\'@synthetic transaction"');

    targetDb.prepare('INSERT INTO users (id) VALUES (?)').run(actor);
    targetDb
      .prepare(
        'INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by) VALUES (?, ?, ?, ?, ?)',
      )
      .run(workspace, 'Synthetic workspace', 'CAD', 'America/Toronto', actor);
    targetDb
      .prepare('INSERT INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)')
      .run(workspace, actor, 'owner');
    const destination = await validate(targetApp, backup);
    expect(destination.status).toBe(200);
    const checked = await destination.json();
    expect(checked).toMatchObject({
      schemaVersion: 1,
      status: 'valid',
      cleanTarget: true,
      counts: { journals: 1, postings: 2, budgets: 1, goals: 1, allocations: 1 },
    });
    expect(await (await validate(app, backup)).json()).toMatchObject({
      digest: checked.digest,
      cleanTarget: false,
    });
    expect(targetDb.prepare('SELECT COUNT(*) AS count FROM journal_transactions').get().count).toBe(
      0,
    );
    expect(await (await get(app, 'exports/backup')).text()).toBe(raw);

    expect((await validate(app, { ...backup, schemaVersion: 2 })).status).toBe(400);
    expect((await validate(app, { ...backup, sessionCredential: 'synthetic-marker' })).status).toBe(
      400,
    );
    expect((await validate(app, { ...backup, workspaceId: 'foreign-workspace' })).status).toBe(404);
    expect(
      (await validate(app, { ...backup, journals: [...backup.journals, ...backup.journals] }))
        .status,
    ).toBe(422);
    const corrupt = structuredClone(backup);
    corrupt.journals[0].postings[0].amount.amountMinor = '12001';
    expect((await validate(app, corrupt)).status).toBe(422);
    corrupt.journals[0].postings[0].amount.amountMinor = '9223372036854775808';
    expect((await validate(app, corrupt)).status).toBe(400);
    const incomeBudget = structuredClone(backup);
    incomeBudget.budgets[0].lines[0].categoryId = categories.find(
      ({ flowType }) => flowType === 'income',
    ).id;
    expect((await validate(app, incomeBudget)).status).toBe(422);
    const tooMany = structuredClone(backup);
    for (const id of ['goal2', 'goal3', 'goal4']) tooMany.goals.push({ ...backup.goals[0], id });
    expect((await validate(app, tooMany)).status).toBe(422);
    const deep = structuredClone(backup);
    let parentId = null;
    for (const id of ['depth1', 'depth2', 'depth3', 'depth4']) {
      deep.categories.push({ ...backup.categories[0], id, slug: id, parentId });
      parentId = id;
    }
    expect((await validate(app, deep)).status).toBe(422);
    const cycle = structuredClone(backup);
    cycle.journals[0].reversalOfId = 'other';
    cycle.journals.push({
      ...backup.journals[0],
      id: 'other',
      reversalOfId: 'opening',
      postings: backup.journals[0].postings.map((posting) => ({
        ...posting,
        id: `next-${posting.id}`,
      })),
    });
    expect((await validate(app, cycle)).status).toBe(422);
    const orphan = structuredClone(backup);
    orphan.allocations[0].ordinal = 1;
    expect((await validate(app, orphan)).status).toBe(422);
    expect((await get(createApp(undefined, source), 'exports/backup')).status).toBe(401);
    sourceDb
      .prepare('UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?')
      .run('viewer', workspace, actor);
    expect((await get(app, 'exports/backup')).status).toBe(404);
    expect((await validate(app, backup)).status).toBe(404);
  } finally {
    sourceDb.close();
    targetDb.close();
    source.close();
    target.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
