-- BTC wallet ledger: quantity is BTC; amount/amount_eur are portfolio-base fiat.
-- Trade currency must never be "BTC" (that falsely flags G/V with a currency badge).
-- Symbol is always BTC for wallet accounts.
-- profiles.id is the user id (1:1 with users).

-- Accounts wrongly marked native BTC → profile portfolio base (default EUR).
UPDATE accounts a
SET base_currency = upper(coalesce(nullif(trim(p.base_currency), ''), 'EUR'))
FROM profiles p
WHERE p.id = a.user_id
  AND a.account_type = 'btc_wallet'
  AND upper(trim(a.base_currency)) = 'BTC';

-- Transactions: force base currency + BTC symbol for all btc_wallet ledger rows.
-- Use FROM list (not JOIN ... ON t.*) so the UPDATE target is not referenced in JOIN.
UPDATE transactions t
SET
  currency = upper(coalesce(nullif(trim(p.base_currency), ''), 'EUR')),
  symbol = 'BTC',
  updated_at = now()
FROM accounts a, profiles p
WHERE t.account_id = a.id
  AND p.id = t.user_id
  AND a.account_type = 'btc_wallet'
  AND (
    upper(trim(t.currency)) = 'BTC'
    OR upper(trim(t.symbol)) IS DISTINCT FROM 'BTC'
  );
