## What and why

<!-- What does this change, and why? Link the issue: "Closes #123". -->

## How I tested it

- [ ] `pnpm check` passes
- [ ] Tests added or updated (a bug fix includes a test that failed before the fix)
- [ ] `pnpm test:e2e:critical` passes (only if pages or API routes changed)

<!-- Add anything you checked by hand, with screenshots for UI changes. -->

## Checklist

- [ ] New user-visible text exists in all 11 locales (English placeholders are fine, mention them below)
- [ ] New UI works with the keyboard and has accessible names
- [ ] No secrets, real names, real bank data or real IBANs in the diff
- [ ] Every commit is signed off (`git commit -s`)

## Database changes

<!-- Delete this section if there are none. -->

- [ ] Migration generated with `pnpm db:generate`
- [ ] New tenant tables have row-level security and a test
- [ ] New tenant tables are in the data export, or the reason they aren't is written here
