<div align="center">

<img src="apps/westara/public/brand/westara-mark-transparent.png" alt="Westara" width="96" />

# Westara

**Your wealth console.**<br />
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

**No ads, no data selling**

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
| A watch list with momentum signals*                      | Home and valuables next to your investments        |
| Reports: year-end snapshot, realized gains, dividends    | Shared access, with separate books per person      |

\* Read, do not transfer. Not a bank. Not investment, tax, or legal advice.

**Bringing your data in.** Import broker CSV files or a JSON template, or connect eToro, Interactive Brokers and watch-only Bitcoin BTC addresses. Bank connection (read-only) – not yet generally available on the Solo and Family plans.

**Also included.** Calculators for FIRE, growth and loans · an optional AI assistant, with the IBANs it detects removed before anything is sent · a read-only connection for AI apps you approve · two-step sign-in · export or delete all your data from Settings · 11 languages.

**AI and your data.** Your books are stored in the EU. When you use Ask Westara, and automatically for some AI features (e.g. sorting new bank transactions), we send the data needed for that task to an AI provider in the US. Details are in our privacy policy.

<details>
<summary><b>More screenshots</b></summary>
<br />
<img src="apps/westara/public/brand/pwa-screenshot-holdings-wide.png" alt="Westara holdings with demo data: unrealized gains and positions" width="880" />
</details>

## Get started

**Hosted.** The hosted service runs at [westara.io](https://www.westara.io). Nothing to install.

**Self-hosted with Docker Compose.** The prebuilt image is not public yet. Until then, build it locally as described in the [self-hosting guide](docs/self-hosting.md). Postgres 16, database migrations with row-level security, Westara and the built-in background job scheduler are included:

```bash
git clone https://github.com/westara/westara.git && cd westara
(umask 077; test -e .env || cat > .env <<EOF
POSTGRES_OWNER_PASSWORD=$(openssl rand -hex 32)
CAPTAIN_APP_PASSWORD=$(openssl rand -hex 32)
NEXTAUTH_SECRET=$(openssl rand -base64 32)
CRON_SECRET=$(openssl rand -hex 32)
INTEGRATION_SECRETS_KEY=$(openssl rand -base64 32)
BOOK_SECRETS_KEY=$(openssl rand -base64 32)
EOF
)
docker compose up -d
```

Open [localhost:3003/setup](http://localhost:3003/setup) and create the first account. Back up `.env` safely — without `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY`, database backups cannot be fully restored.

For HTTPS, custom domains, backups, password recovery, building locally (`packaging/start9/docker-compose.image.yml`), or running directly from source, follow the [self-hosting guide](docs/self-hosting.md).

> [!NOTE]
> Self-hosting works today from source, or with Docker Compose using an image you build locally (technical setup). The prebuilt image and the Start9OS (`.s9pk`) package are in progress.

## Contributing

Bug reports, translations and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up, what we check and how reviews work. Please report security issues privately, as described in [SECURITY.md](SECURITY.md).

<details>
<summary><b>Developer setup</b></summary>
<br />

```bash
pnpm install
docker compose -f packaging/start9/docker-compose.yml up -d   # local Postgres on :5433
cp .env.start9.example .env.local
# Point DATABASE_URL + DATABASE_URL_UNPOOLED at postgresql://captain_app:captain_dev@localhost:5433/captains
# and set NEXTAUTH_URL=http://localhost:3003, AUTH_URL=http://localhost:3003, NEXTAUTH_SECRET, AUTH_SECRET
ln -s ../../.env.local apps/westara/.env.local
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm dev                       # http://localhost:3003

pnpm check                     # types, lint, formatting, import cycles, translations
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

Westara is open source under the [GNU AGPL v3](LICENSE) (SPDX: `AGPL-3.0-only`). You can use, change and share it. If you offer a changed version as an online service, you must share its source code with its users too. The Westara name and logo are not covered by the code license: see [TRADEMARKS.md](TRADEMARKS.md). Work by others that ships with Westara is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Copyright © 2026 Westara GbR and contributors.

## Legal

[Imprint (Impressum)](https://www.westara.io/imprint) · [Privacy policy](https://www.westara.io/privacy)
