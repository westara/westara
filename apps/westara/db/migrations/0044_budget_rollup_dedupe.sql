-- Clear legacy manual actuals where a transaction rollup row already exists (prevents double-count in KPIs/trend).
UPDATE budget_entries AS legacy
SET
  actual = 0,
  updated_at = now()
FROM budget_entries AS rollup
WHERE
  legacy.user_id = rollup.user_id
  AND legacy.year = rollup.year
  AND legacy.month = rollup.month
  AND legacy.category = rollup.category
  AND legacy.flow = rollup.flow
  AND rollup.entry_kind = 'variable'
  AND rollup.recurrence = ''
  AND rollup.notes = 'Auto-rollup from transactions'
  AND legacy.id <> rollup.id
  AND legacy.actual <> 0;