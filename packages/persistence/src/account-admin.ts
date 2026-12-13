import { createJournalTransaction, type Account } from '@finpath/core';
import type { DatabaseSync } from 'node:sqlite';

export function accountAdmin(db: DatabaseSync, backup: () => void) {
  const columns = 'id,name,account_kind AS kind,currency,liquidity_class AS liquidityClass';
  // Recheck at commit even when another connection archived the account during validation.
  db.exec(`CREATE TEMP TRIGGER active_posting_account BEFORE INSERT ON main.postings
    WHEN EXISTS(SELECT 1 FROM accounts WHERE workspace_id=NEW.workspace_id AND id=NEW.account_id AND archived_at IS NOT NULL)
    BEGIN SELECT RAISE(ABORT,'archived posting account'); END;`);
  function assertOwner(workspace: string, actor: string) {
    if (
      !db
        .prepare(
          "SELECT 1 FROM memberships WHERE workspace_id=? AND user_id=? AND role='owner' AND status='active'",
        )
        .get(workspace, actor)
    )
      throw new Error('ACCOUNT_DENIED');
  }
  function write<T>(workspace: string, actor: string, action: () => T) {
    assertOwner(workspace, actor);
    backup();
    db.exec('BEGIN IMMEDIATE');
    try {
      assertOwner(workspace, actor);
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function insert(account: Account) {
    db.prepare(
      'INSERT INTO accounts(workspace_id,id,name,account_kind,currency,liquidity_class) VALUES(?,?,?,?,?,?)',
    ).run(
      account.workspaceId,
      account.id,
      account.name,
      account.kind,
      account.currency,
      account.liquidityClass,
    );
  }
  return {
    archived(workspace: string) {
      return db
        .prepare(
          `SELECT ${columns} FROM accounts WHERE workspace_id=? AND archived_at IS NOT NULL ORDER BY name,id`,
        )
        .all(workspace);
    },
    create(account: Account, actor: string, keyPrefix: string, opening: bigint) {
      const { workspaceId: ws, id, currency } = account;
      return write(ws, actor, () => {
        const existing = db
          .prepare(
            `SELECT ${columns} FROM accounts WHERE workspace_id=? AND substr(id,1,length(?))=?`,
          )
          .get(ws, keyPrefix, keyPrefix);
        if (existing) {
          if (existing.id !== id) throw new Error('ACCOUNT_CONFLICT');
          return existing;
        }
        insert(account);
        if (opening > 0n) {
          const equity: Account = {
            id: `opening-equity-${currency}`,
            name: `期初权益 · ${currency}`,
            workspaceId: ws,
            kind: 'equity',
            currency,
            liquidityClass: null,
            archivedAt: null,
          };
          const prior = db
            .prepare(
              'SELECT account_kind,currency,archived_at FROM accounts WHERE workspace_id=? AND id=?',
            )
            .get(ws, equity.id);
          if (!prior) insert(equity);
          else if (
            prior.account_kind !== 'equity' ||
            prior.currency !== currency ||
            prior.archived_at
          )
            throw new Error('ACCOUNT_CONFLICT');
          const amount = { currency, amountMinor: opening };
          const asset = account.kind === 'asset';
          const tx = createJournalTransaction(
            {
              id: crypto.randomUUID(),
              workspaceId: ws,
              actorId: actor,
              occurredAt: new Date().toISOString(),
              description: '期初余额',
              kind: 'opening_balance',
              postings: [
                { accountId: id, side: asset ? 'debit' : 'credit', amount },
                { accountId: equity.id, side: asset ? 'credit' : 'debit', amount },
              ],
            },
            [account, equity],
          );
          db.prepare(
            'INSERT INTO journal_transactions(workspace_id,id,actor_id,kind,occurred_at,description) VALUES(?,?,?,?,?,?)',
          ).run(ws, tx.id, actor, tx.kind, tx.occurredAt, tx.description);
          for (const p of tx.postings)
            db.prepare(
              'INSERT INTO postings(workspace_id,id,transaction_id,account_id,side,amount_minor,currency) VALUES(?,?,?,?,?,?,?)',
            ).run(ws, p.id, tx.id, p.accountId, p.side, p.amountMinor, currency);
        }
        return db
          .prepare(`SELECT ${columns} FROM accounts WHERE workspace_id=? AND id=?`)
          .get(ws, id);
      });
    },
    edit(ws: string, actor: string, id: string, change: { name: string } | { archived: boolean }) {
      return write(ws, actor, () => {
        const account = db
          .prepare(
            `SELECT ${columns} FROM accounts WHERE workspace_id=? AND id=? AND account_kind!='equity'`,
          )
          .get(ws, id);
        if (!account) throw new Error('ACCOUNT_DENIED');
        if ('name' in change)
          db.prepare('UPDATE accounts SET name=? WHERE workspace_id=? AND id=?').run(
            change.name,
            ws,
            id,
          );
        else {
          if (change.archived && (account.kind === 'asset' || account.kind === 'liability')) {
            const rows = db
              .prepare(
                'SELECT side,CAST(amount_minor AS TEXT) amount FROM postings WHERE workspace_id=? AND account_id=?',
              )
              .iterate(ws, id);
            let total = 0n;
            for (const r of rows)
              total += (r.side === 'credit' ? -1n : 1n) * BigInt(String(r.amount));
            if (total !== 0n) throw new Error('ACCOUNT_CONFLICT');
          }
          db.prepare('UPDATE accounts SET archived_at=? WHERE workspace_id=? AND id=?').run(
            change.archived ? new Date().toISOString() : null,
            ws,
            id,
          );
        }
        return db
          .prepare(`SELECT ${columns} FROM accounts WHERE workspace_id=? AND id=?`)
          .get(ws, id);
      });
    },
  };
}
