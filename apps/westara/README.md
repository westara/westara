# westara

Westara product app (portfolio & wealth OS — Solo primary, Family shared access).

|              |                                                                            |
| ------------ | -------------------------------------------------------------------------- |
| Package name | `westara`                                                                  |
| Port         | **3003**                                                                   |
| Sibling      | `apps/marketing-web` (public site, 3004)                                   |
| Vercel       | project `westara` · Root Directory `apps/westara` · https://app.westara.io |

## Develop (from monorepo root)

```bash
pnpm dev                 # this app
pnpm dev:marketing       # marketing site
pnpm check               # typecheck + lint + i18n (both apps)
pnpm test
pnpm test:e2e:fast
```

## Deploy (Vercel)

| Setting        | Value                                                               |
| -------------- | ------------------------------------------------------------------- |
| Root Directory | `apps/westara`                                                      |
| Install        | `cd ../.. && pnpm install --frozen-lockfile`                        |
| Build          | `cd ../.. && pnpm db:migrate:deploy && pnpm --filter westara build` |
| Quality gates  | **GitHub CI** — not on Vercel                                       |

`ignoreCommand` skips deploys when the commit does not touch product/shared/`docs` paths. The brand book lives at [brand.westara.io](https://brand.westara.io). In-app Ops sheets read a prebuild copy of allowlisted markdown (not `public/`).

Env: monorepo-root `.env.local` (symlink `apps/westara/.env.local` → `../../.env.local` for local Next).

## Observability

Root layout mounts the cookieless Umami tracker (page views and Core Web Vitals). No Vercel analytics, so the app has no cookie banner. The website keeps both.

## Docs

- [docs/README.md](../../docs/README.md) — living map
- [docs/monorepo.md](../../docs/monorepo.md)
- [docs/setup-dev.md](../../docs/setup-dev.md)
- [docs/deployment-runbook.md](../../docs/deployment-runbook.md)
