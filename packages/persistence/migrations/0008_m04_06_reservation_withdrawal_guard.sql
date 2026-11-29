-- The journal repository runs its final status self-update after writing all
-- postings inside the same batch. This evaluates the journal's net effect.
CREATE TRIGGER journal_reservation_shortfall BEFORE UPDATE OF status ON journal_transactions
WHEN NEW.status = OLD.status
BEGIN
  SELECT RAISE(ABORT, 'RESERVATION_SHORTFALL') WHERE EXISTS (
    WITH sources(account_id, currency) AS (
      SELECT DISTINCT current.account_id, current.currency
      FROM postings AS current
      JOIN accounts AS account ON account.workspace_id = current.workspace_id
        AND account.id = current.account_id AND account.currency = current.currency
      WHERE current.workspace_id = NEW.workspace_id AND current.transaction_id = NEW.id
        AND current.side = 'credit' AND account.account_kind = 'asset'
        AND EXISTS (
          SELECT 1 FROM allocation_events
          WHERE workspace_id = NEW.workspace_id AND source_account_id = current.account_id
            AND currency = current.currency
        )
    ), movements(account_id, currency, delta, reserved, available) AS (
      SELECT item.account_id, item.currency,
        CASE WHEN item.transaction_id <> NEW.id THEN 0
          WHEN item.side = 'debit' THEN item.amount_minor ELSE -item.amount_minor END,
        0,
        CASE item.side WHEN 'debit' THEN item.amount_minor ELSE -item.amount_minor END
      FROM sources JOIN postings AS item
        ON item.workspace_id = NEW.workspace_id AND item.account_id = sources.account_id
        AND item.currency = sources.currency
      UNION ALL
      SELECT event.source_account_id, event.currency, 0,
        CASE event.action WHEN 'reserve' THEN event.amount_minor ELSE -event.amount_minor END,
        CASE event.action WHEN 'release' THEN event.amount_minor ELSE -event.amount_minor END
      FROM sources JOIN allocation_events AS event
        ON event.workspace_id = NEW.workspace_id AND event.source_account_id = sources.account_id
        AND event.currency = sources.currency
    ), digits AS (
      -- Splitting values avoids overflowing SQLite's signed integer aggregate.
      SELECT SUM(delta / 1000000000) AS delta_hi, SUM(delta % 1000000000) AS delta_lo,
        SUM(reserved / 1000000000) AS reserved_hi, SUM(reserved % 1000000000) AS reserved_lo,
        SUM(available / 1000000000) AS available_hi, SUM(available % 1000000000) AS available_lo
      FROM movements GROUP BY account_id, currency
    )
    SELECT 1 FROM digits
    WHERE (delta_hi + delta_lo / 1000000000 < 0
        OR (delta_hi + delta_lo / 1000000000 = 0 AND delta_lo % 1000000000 < 0))
      AND (reserved_hi + reserved_lo / 1000000000 > 0
        OR (reserved_hi + reserved_lo / 1000000000 = 0 AND reserved_lo % 1000000000 > 0))
      AND (available_hi + available_lo / 1000000000 < 0
        OR (available_hi + available_lo / 1000000000 = 0 AND available_lo % 1000000000 < 0))
  );
END;
