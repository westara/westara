<div align="center">

<img src="apps/westara/public/brand/westara-mark-transparent.png" alt="Westara" width="96" />

# Westara

**Your wealth console.**<br />
Your investments and your household budget, in one place.<br />
Run it on your own server, or use Westara Cloud.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-0A2540?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/westara/westara/ci.yml?branch=main&style=flat-square&label=CI&color=0A2540)](https://github.com/westara/westara/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/v/release/westara/westara?style=flat-square&color=D4AF37&label=version)](https://github.com/westara/westara/releases)
![Languages: 11](https://img.shields.io/badge/languages-11-0A2540?style=flat-square)

[Website](https://www.westara.io) · [Self-hosting guide](docs/self-hosting.md) · [Configuration](docs/configuration.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

<br />

<img src="apps/westara/public/brand/pwa-screenshot-overview-wide.png" alt="Westara overview with demo data: household wealth over time, accounts and allocation" width="880" />

<sub>Demo data</sub>

</div>

<br />

## What is Westara

Westara is a household finance app. It keeps your investments and your household budget in one place, for you alone or for the whole household. It is open source under the AGPL-3.0, you can run it on your own server, and the hosted service **Westara Cloud** at [westara.io](https://www.westara.io) is built on it.

Not a bank. Not investment, tax, or legal advice.

<table>
<tr>
<td width="33%" valign="top">

**One view of your money**

Net worth, holdings, spending and savings goals in one place. Each person keeps their own books, and the household view can show them together.

</td>
<td width="33%" valign="top">

**No ads, no data selling**

Westara shows no ads and does not sell data.

</td>
<td width="33%" valign="top">

**Yours to run**

Use Westara Cloud, or run Westara on your own server. A self-hosted install has no subscription and no license check.

</td>
</tr>
</table>

<details>
<summary><b>More screenshots</b></summary>
<br />
<img src="apps/westara/public/brand/pwa-screenshot-holdings-wide.png" alt="Westara holdings with demo data: unrealized gains and positions" width="880" />
<br /><br />
<img src="apps/westara/public/brand/pwa-screenshot-budget-wide.png" alt="Westara household budget with demo data: income and expenses by category" width="880" />
<br />
<sub>Demo data</sub>
</details>

## Features

| Investments                                              | Household                                          |
| -------------------------------------------------------- | -------------------------------------------------- |
| Net worth, allocation and the day's biggest movers       | A budget plan with income and expenses by category |
| Holdings across brokers and banks, in several currencies | Rules that sort recurring bookings for you         |
| Every buy, sell, dividend and fee in one activity log    | Savings goals, contracts and a cash wallet         |
| A watch list with momentum signals                       | Home and valuables next to your investments        |
| Reports: year-end snapshot, realized gains, dividends    | Shared access, with separate books per person      |

- **Imports:** bank CSV and CAMT files, broker CSV files and a JSON template.
- **Broker connections:** eToro and Interactive Brokers (read-only), switched on by the server operator on a self-hosted install. See [configuration](docs/configuration.md#broker-connections-optional).
- **Bitcoin watch-only:** Bitcoin BTC (SHA-256) and Bitcoin XBT (BLAKE2b chain) addresses. Westara never holds private keys.
- **Calculators** for FIRE, investment growth and loans.
- **AI assistant** on Westara Cloud. **No built-in AI** on self-hosted installs.
- **Read-only MCP connector** for AI apps you approve. Off by default.
- **Two-step sign-in**, and export or delete all your data from Settings.
- **11 languages:** da, de, el, en, es, fr, it, nl, pl, pt, ru.

Some things exist only on Westara Cloud, because they need commercial contracts or an operations team: paid plans and billing, bank connection (coming soon), sign in with Google or Apple, and the staff operations console. See [what you get](docs/self-hosting.md#what-you-get).

## Self-hosting

Westara runs on your own server: one household per install, no subscriptions, and your books stay in your own Postgres database. This repository ships the Dockerfile and the Compose files.

| Platform                | Status                        | Where                                                                                                         |
| ----------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Docker / Docker Compose | From source (technical setup) | This repository: [docs/self-hosting.md](docs/self-hosting.md), [packaging/start9](packaging/start9/README.md) |
| Start9 (StartOS)        | Sideload (.s9pk, x86_64)      | [GitHub Releases](https://github.com/westara/westara-startos/releases/latest), technical setup                |

### Docker image

The image is built from `packaging/start9/Dockerfile` for `linux/amd64` and `linux/arm64`. The prebuilt image `ghcr.io/westara/westara` is public, with a tag for each release (for example `ghcr.io/westara/westara:<version>`) and `latest`, and each is a multi-arch image for `linux/amd64` and `linux/arm64`. You can also build it locally.

### Quick start with Docker Compose

You need Docker with the Compose plugin and about 6 GB of free memory for the first build.

`packaging/start9/docker-compose.image.yml` is the working path today. It builds the image and starts Postgres 16, a one-shot database job (creates the `captain_app` role, runs migrations, turns on row-level security), the app and the background job scheduler. It reads a `.env` in `packaging/start9`.

```bash
git clone https://github.com/westara/westara.git && cd westara/packaging/start9
(umask 077; test -e .env || cat > .env <<EOF
POSTGRES_OWNER_PASSWORD=$(openssl rand -hex 32)
CAPTAIN_APP_PASSWORD=$(openssl rand -hex 32)
NEXTAUTH_SECRET=$(openssl rand -base64 32)
CRON_SECRET=$(openssl rand -hex 32)
INTEGRATION_SECRETS_KEY=$(openssl rand -base64 32)
BOOK_SECRETS_KEY=$(openssl rand -base64 32)
EOF
)
docker compose -f docker-compose.image.yml up --build -d
```

Self-hosted installs are single-household and admin-created. The first login goes through the platform's create-admin action (the [self-hosting guide shows the command](docs/self-hosting.md#6-create-your-admin-account)). There is no public sign-up and no outbound email; the [self-hosting guide](docs/self-hosting.md) lists the account commands. Back up `.env` safely: without `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY`, database backups cannot be fully restored.

The root [`compose.yaml`](compose.yaml) pulls the public prebuilt image instead of building (`docker compose up -d` with a `.env` next to it). For HTTPS, custom domains, backups, password recovery and running from source, follow the [self-hosting guide](docs/self-hosting.md). All settings are in [docs/configuration.md](docs/configuration.md).

### Requirements

| What     | Needed                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| CPU      | amd64 or arm64 (the release workflow builds both)                                                                              |
| Memory   | 8 GB to build the image or the app (the build uses up to 6 GB). Running needs far less                                         |
| Disk     | A few GB for the code, dependencies and image, plus your database                                                              |
| Database | Postgres 16 (included in the Compose stacks). 16 or newer for your own server                                                  |
| Source   | Node.js 24 and pnpm 10 (`corepack enable` installs pnpm)                                                                       |
| Network  | Outbound access for prices and exchange rates. See [what your server contacts](docs/self-hosting.md#what-your-server-contacts) |
| HTTPS    | A reverse proxy in front of port 3003 for anything beyond your own machine                                                     |

## Configuration

Westara reads its settings from environment variables. A handful are required (database connections, public URL, auth secret, job secret). Two keys encrypt stored data, and everything else (price sources, brokers, company logos, the MCP connector, Bitcoin explorers, error monitoring) is optional. At start, the app checks its settings and prints an error or warning for anything missing.

The full list is in [docs/configuration.md](docs/configuration.md).

## Backup and upgrade

Back up three things: the Postgres database, your `.env` or `.env.local` (above all the two `_SECRETS_KEY` values), and optionally your own data export from Settings. Test a restore once, before you need it. See [Backups](docs/self-hosting.md#backups).

Migrations only go forward, so back up before every upgrade, use a release tag rather than `main`, and read the [changelog](CHANGELOG.md) first. Steps are in [Upgrading](docs/self-hosting.md#upgrading). For the Docker stack, see [packaging/start9](packaging/start9/README.md).

## Security and privacy

- **Row-level security.** Every tenant table has Postgres row-level security forced on. The app connects as `captain_app`, which must not be a superuser or have `BYPASSRLS`. `/api/health` reports the role in use.
- **Encryption keys.** `INTEGRATION_SECRETS_KEY` encrypts stored API keys and watch-only keys, and `BOOK_SECRETS_KEY` encrypts sensitive budget fields such as IBANs and notes. Keep both backed up, away from the server.
- **No telemetry from your server.** A self-hosted install has no license check and no usage reporting to Westara. Analytics and error tracking stay off unless you set your own keys. It still calls price sources, exchange rates and, only if you add them, Bitcoin explorers, company logos and broker services. The full list is in [what your server contacts](docs/self-hosting.md#what-your-server-contacts).
- **Westara Cloud and AI.** When you use the AI assistant, and automatically for some AI features, the data needed for that task goes to an AI provider in the US. Details are in the [privacy policy](https://www.westara.io/privacy).

Report vulnerabilities privately. See [SECURITY.md](SECURITY.md), which also has a checklist for self-hosters.

## Support and feedback

- **Feedback from a self-hosted install:** use Feedback in the app. It opens your own mail app with a message addressed to `feedback@westara.io`. If the device has no mail app, you can copy the text or scan a QR code with your phone. Nothing is sent through Westara servers: you send the mail yourself and can edit it first.
- **Bugs and ideas:** open an [issue](https://github.com/westara/westara/issues).
- **Security reports:** see [SECURITY.md](SECURITY.md) (`support@westara.io` if you cannot use GitHub).
- **Voluntary tips:** if the server operator has set a tip address, the Feedback sheet in a self-hosted install shows a "Leave a tip" option. It is a voluntary tip to Westara GbR. You get nothing in return, Westara works the same without it, and it is not a tax-deductible donation.

## Contributing

Bug reports, translations, documentation fixes and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up, what we check and how reviews work. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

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
