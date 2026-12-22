<div align="center">

<img src="apps/westara/public/brand/westara-mark-transparent.png" alt="Westara" width="96" />

# Westara

**Your private wealth console.**<br />
Your investments and your household budget, in one place.<br />
Run it on your own server, or let us host it.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-0A2540?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/westara/westara/ci.yml?branch=main&style=flat-square&label=CI&color=0A2540)](https://github.com/westara/westara/actions/workflows/ci.yml)
![Version: 1.0.0](https://img.shields.io/badge/version-1.0.0-D4AF37?style=flat-square)
![Languages: 11](https://img.shields.io/badge/languages-11-0A2540?style=flat-square)

[Website](https://www.westara.io) · [Self-hosting guide](docs/self-hosting.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

<br />

<img src="apps/westara/public/brand/pwa-screenshot-overview-wide.png" alt="Westara overview with demo data: household wealth over time, accounts and allocation" width="880" />

<sub>Demo data</sub>

</div>

<br />

## Why Westara

<table>
<tr>
<td width="33%" valign="top">

**One view of your money**

Net worth, holdings, spending and savings goals in one place. For you alone, or for the whole household.

</td>
<td width="33%" valign="top">

**Private by design**

No ads, and no selling of data. Each person's books stay separate, and sensitive details are encrypted.

</td>
<td width="33%" valign="top">

**Yours to run**

Use the hosted service, or run Westara on your own server. A self-hosted install has no paywall.

</td>
</tr>
</table>

## What's inside

| Investments                                              | Household                                          |
| -------------------------------------------------------- | -------------------------------------------------- |
| Net worth, allocation and the day's biggest movers       | A budget plan with income and expenses by category |
| Holdings across brokers and banks, in several currencies | Rules that sort recurring bookings for you         |
| Every buy, sell, dividend and fee in one activity log    | Savings goals, contracts and a cash wallet         |
| A watch list with momentum signals                       | Home and valuables next to your investments        |
| Reports: year-end snapshot, realized gains, dividends    | Shared access, with separate books per person      |

**Bringing your data in.** Import broker CSV files or a JSON template, or connect eToro, Interactive Brokers, WealthAPI and watch-only Bitcoin BTC addresses. Bank account sync is available on the hosted service.

**Also included.** Calculators for FIRE, growth and loans · an optional AI assistant, with the IBANs it detects removed before anything is sent · a read-only connection for AI apps you approve · two-step sign-in · export or delete all your data from Settings · 11 languages.

<details>
<summary><b>More screenshots</b></summary>
<br />
<img src="apps/westara/public/brand/pwa-screenshot-holdings-wide.png" alt="Westara holdings with demo data: unrealized gains and positions" width="880" />
</details>

## Get started

**Hosted.** The hosted service runs at [westara.io](https://www.westara.io). Nothing to install.

**Self-hosted.** You need Node 24, pnpm 10 and Docker.

```bash
git clone https://github.com/westara/westara.git && cd westara
pnpm install
docker compose -f packaging/start9/docker-compose.yml up -d   # local Postgres
cp .env.start9.example .env.local
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm dev
```

Open [localhost:3003/setup](http://localhost:3003/setup) and create the first account. For a real server, with HTTPS, background jobs, backups and upgrades, follow the [self-hosting guide](docs/self-hosting.md).

> [!NOTE]
> Self-hosting works today on a single server with Postgres. A ready-made Docker image and a Start9 package are on the way.

## Contributing

Bug reports, translations and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up, what we check and how reviews work. Please report security issues privately, as described in [SECURITY.md](SECURITY.md).

<details>
<summary><b>Developer setup</b></summary>
<br />

```bash
pnpm install
cp .env.example .env.local     # set DATABASE_URL and DATABASE_URL_UNPOOLED
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm dev                       # http://localhost:3003

pnpm check                     # types, lint, formatting, translations
pnpm test                      # unit tests
pnpm test:e2e:critical         # when you change pages or API routes
```

| Path               | What                                                             |
| ------------------ | ---------------------------------------------------------------- |
| `apps/westara`     | The app                                                          |
| `packages/*`       | Pure shared logic: deployment mode, entitlements, billing, brand |
| `packaging/start9` | Self-hosting image and local Postgres                            |
| `docs/`            | Self-hosting and configuration guides                            |

Built with Next.js, TypeScript, Postgres (Drizzle), NextAuth, Tailwind CSS and shadcn/ui; tested with Vitest and Playwright.

</details>

## License

Westara is open source under the [GNU AGPL v3](LICENSE). You can use, change and share it. If you offer a changed version as an online service, you must share its source code with its users too. The Westara name and logo are not covered by the code license: see [TRADEMARKS.md](TRADEMARKS.md). Work by others that ships with Westara is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Copyright © 2026 Westara GbR and contributors.
