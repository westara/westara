# Contributing to Westara

Thanks for helping. This page covers what you need before your first pull request.

Found a security problem? Don't open an issue. Follow [SECURITY.md](SECURITY.md).

## Before you start

- **Bugs:** open an issue with steps to reproduce. A failing test is even better.
- **Small fixes** (typos, copy, obvious bugs): go ahead and open a pull request.
- **Features and larger changes:** open an issue first so we can agree on the approach. That saves you rework.

## How contributions land

This public repository is an export of the repository where Westara is developed, published with each release. Your pull request is reviewed here. If it is accepted, we apply it to the development repository with your name kept as the author, and it ships with the next release. We then close the pull request and say which release has it, so it can stay open or show as closed instead of merged. That is normal.

## Setup

You need Node 24, pnpm 10 and Postgres (Docker is easiest).

```bash
pnpm install
docker compose -f packaging/start9/docker-compose.yml up -d   # Postgres on :5433
cp .env.start9.example .env.local
ln -s ../../.env.local apps/westara/.env.local
# In .env.local, set:
#   DATABASE_URL=postgresql://captain_app:captain_dev@localhost:5433/captains
#   DATABASE_URL_UNPOOLED=postgresql://captain_app:captain_dev@localhost:5433/captains
#   NEXTAUTH_URL=http://localhost:3003
#   AUTH_URL=http://localhost:3003
#   NEXTAUTH_SECRET=<openssl rand -base64 32>
#   AUTH_SECRET=<same value>
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm dev                                                      # http://localhost:3003
```

Never commit `.env.local` or any real financial data. Use made-up accounts and test IBANs only.

## Checks

Run these before you push. CI runs the same ones.

```bash
pnpm check                          # types, lint, formatting, import cycles, i18n parity
pnpm exec vitest run <your tests>   # from apps/westara
pnpm test:e2e:critical              # if you changed pages or API routes
```

`pnpm check` must pass with zero warnings.

## How the code is organised

Code only depends on layers below it:

1. **Pages and components** (`apps/westara/app`, `apps/westara/components`): UI only. Never import the database, secrets or vendor SDKs here.
2. **API routes and server actions** (`apps/westara/app/api`): check the session, validate input, call the domain layer.
3. **Domain logic** (`apps/westara/lib/captain/*`): the business rules. Files that touch the database start with `import "server-only"`.
4. **Database** (`apps/westara/lib/db`): Drizzle schema and helpers.

Shared types the UI may import live in `*-shared.ts` files. The `packages/*` libraries are pure TypeScript: no React, no Next.js, no database.

### Names you'll see in the code

The code uses nautical names that differ from what the app shows:

| In code | In the app         |
| ------- | ------------------ |
| captain | the signed-in user |
| Bridge  | Overview           |
| Fleet   | Holdings           |
| Radar   | Watch              |
| Logbook | Activity           |

## Conventions

- **File names** are kebab-case.
- **No new dependencies** without agreeing in an issue first.
- **Lint suppressions** are a last resort: one rule, with a reason (`// eslint-disable-next-line rule -- reason`).
- **Tenant data** is always read through `withUserDb(userId, …)`. Row-level security must stay on for every tenant table.
- **API routes** get the user with `getApiUserId()` and answer `unauthorizedJson()` when there is none.
- **Bitcoin** is written `Bitcoin BTC` in the UI.
- **Bug fixes** come with a test that fails before the fix and passes after.
- **Edge cases:** cover empty, error and boundary inputs, not just the happy path.

### Translations

The app ships in 11 languages, and every user-visible string must exist in all of them.

1. Add your keys to the snippet files in `apps/westara/lib/i18n/namespace-snippets/` (`*-{locale}.json`).
2. Run `pnpm exec tsx scripts/merge-i18n-namespaces.mts`.
3. Don't edit `apps/westara/messages/*.json` by hand.

If you don't speak a language, put the English text in that locale and say so in the pull request. We'll translate it before release.

### Database changes

Create migrations with `pnpm db:generate`. Migrations are forward-only. A new tenant table needs row-level security, a test, and an entry in the data export (or a written reason why it's left out).

## Documentation changes

Docs are plain Markdown: `README.md`, `docs/self-hosting.md`, `docs/configuration.md`, `packaging/start9/README.md` and the policy files in the repository root.

- **Typos and small fixes:** open a pull request.
- **Missing or wrong steps:** open an issue first, or a pull request that says what you ran and what happened.
- Write in plain English, keep links relative, and use `Westara Cloud` for the hosted service. Don't add real secrets, real IBANs or personal data to examples.
- Settings are listed in `docs/configuration.md`. If you add or change an environment variable in code, update that table in the same pull request.

## Pull requests

- One topic per pull request. Keep it small enough to review in one sitting.
- Use a [Conventional Commits](https://www.conventionalcommits.org/) title, e.g. `fix(budget): keep the split amount when moving a booking`.
- Fill in the pull request template, including how you tested it.
- Changes to money, sign-in, billing or data deletion get an extra review and take longer.

### Sign your commits (DCO)

By contributing, you confirm that you wrote the change or have the right to submit it under the project license, [AGPL-3.0-only](LICENSE), as described in the [Developer Certificate of Origin](https://developercertificate.org/). Add a sign-off line to every commit:

```bash
git commit -s -m "fix(import): accept semicolon-separated CSV"
```

## Code of conduct

Everyone taking part agrees to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
