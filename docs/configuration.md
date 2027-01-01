# Configuration

Westara reads its settings from environment variables. For a self-hosted install, put them in `.env.local` at the repository root and link it into the app folder (see [self-hosting.md](self-hosting.md#3-configure)). Start from `.env.start9.example`.

When the app starts, it checks its settings. A missing required value stops it with an error; a risky one prints a warning.

**Conventions**

- **Switches:** a switch set to `false` is always off, whatever else is configured. Some features only turn on with an explicit `true`; that's noted below.
- **Generating secrets:** use `openssl rand -base64 32`.
- **Restart** after changing a value. Variables starting with `NEXT_PUBLIC_` are built into the browser code, so those need `pnpm build` again.

## Required

| Variable                | What it does                                                                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEPLOYMENT_MODE`       | Set to `sovereign` for a self-hosted install. Defaults to `saas` (Westara Cloud) when unset                                                                                                                                     |
| `DATABASE_URL`          | Postgres connection for the `captain_app` role. This role must not be a superuser or have `BYPASSRLS`                                                                                                                           |
| `DATABASE_URL_UNPOOLED` | Postgres connection for the owner role. Used for migrations and system-wide writes                                                                                                                                              |
| `CAPTAIN_APP_PASSWORD`  | Password `pnpm db:provision-app-role` gives the `captain_app` role: at least 24 characters, letters, digits and `_ . ~ -` (use `openssl rand -hex 32`). Use the same password in `DATABASE_URL`. The app itself doesn't read it |
| `NEXTAUTH_URL`          | The public address of your install, e.g. `https://westara.example.com`. Must match what's in the browser                                                                                                                        |
| `AUTH_URL`              | Same value as `NEXTAUTH_URL`                                                                                                                                                                                                    |
| `NEXTAUTH_SECRET`       | Signs sessions. At least 32 characters in production                                                                                                                                                                            |
| `AUTH_SECRET`           | Same value as `NEXTAUTH_SECRET`                                                                                                                                                                                                 |
| `CRON_SECRET`           | Bearer token for the [background jobs](self-hosting.md#7-schedule-the-background-jobs) and the detailed health check                                                                                                            |

## Strongly recommended

| Variable                  | What it does                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `INTEGRATION_SECRETS_KEY` | 32-byte key (base64) that encrypts stored API keys and Bitcoin watch-only keys. **Required** to connect Bitcoin addresses or brokers                         |
| `BOOK_SECRETS_KEY`        | 32-byte key (base64) that encrypts sensitive budget fields: IBANs, account-holder names, notes, payees. Use a different value from `INTEGRATION_SECRETS_KEY` |

**Back up both keys outside the server.** Encrypted fields can't be read without them, and a changed key doesn't decrypt old data.

## Email

Self-hosted installs send no email, and `RESEND_API_KEY` / `EMAIL_FROM` are ignored. There is no public sign-up, no `/setup` page, no email invite, magic link or password-reset mail; `REGISTRATION_ENABLED` and `SOVEREIGN_SETUP_TOKEN` have no effect. Accounts are managed on the server: `create-sovereign-admin` (first account), `add-household-member`, `disable-account` and `reset-captain-password`; see [self-hosting.md](self-hosting.md).

## Prices and market data

Prices work without any key: there's always a free fallback source. Keys improve coverage, speed and rate limits.

| Variable                | What it does                              |
| ----------------------- | ----------------------------------------- |
| `POLYGON_API_KEY`       | Primary source for stocks and ETFs        |
| `FINNHUB_API_KEY`       | Fallback quotes and basic fundamentals    |
| `ALPHA_VANTAGE_API_KEY` | Fallback quotes                           |
| `COINGECKO_API_KEY`     | Higher rate limits for crypto prices      |
| `ROIC_API_KEY`          | Preferred source for company fundamentals |

Users can also add their own market-data keys under Settings → Integrations.

## Bitcoin BTC watch-only

Tracks balances of Bitcoin BTC addresses and extended public keys. Westara never holds private keys.

| Variable                          | What it does                                                                                                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BTC_ESPLORA_URL`                 | Esplora API used for lookups, e.g. your own node's `https://…/api` or LAN `http://192.168.x.x:3006/api` / `http://mempool.local/api`. Plain `http://` and private LAN hosts are allowed on a self-hosted install. Defaults to mempool.space |
| `XBT_ESPLORA_URL`                 | Esplora API for Bitcoin XBT (the BLAKE2b chain). Defaults to `https://xbt.westara.io/api`, which Westara runs, so it sees the addresses you look up                                                                                         |
| `ESPLORA_FALLBACK_HOSTS`          | Comma-separated `https://` Esplora hosts to try when the main one fails                                                                                                                                                                     |
| `BTC_ESPLORA_FAILOVER_URLS`       | Comma-separated `https://` Esplora hosts that replace the Bitcoin BTC fallback list (takes precedence over `ESPLORA_FALLBACK_HOSTS`)                                                                                                        |
| `XBT_ESPLORA_FALLBACK_HOSTS`      | Comma-separated `https://` Esplora hosts that replace the Bitcoin XBT fallback list (`mempool.guide`, `mempool.kilombino.com`)                                                                                                              |
| `BTC_ESPLORA_NO_PUBLIC_FALLBACK`  | `true` or `1`: use only `BTC_ESPLORA_URL` / `XBT_ESPLORA_URL`, never a fallback explorer. A down primary fails the sync instead                                                                                                             |
| `BTC_WATCH_SYNC_ENABLED`          | `false` stops the background balance sync                                                                                                                                                                                                   |
| `BTC_WATCH_ALLOW_CUSTOM_INDEXER`  | Lets users point their own wallet entries at a different Esplora server. On a self-hosted install that URL may be plain `http://` on a private LAN host; it is never combined with a fallback                                               |
| `BTC_WATCH_MAX_ACCOUNTS_PER_USER` | Maximum watch-only wallets per user (default 5)                                                                                                                                                                                             |
| `BTC_WATCH_SYNC_BUDGET_MS`        | Time limit for one sync run, in milliseconds                                                                                                                                                                                                |

For privacy, run your own Esplora (for example on the same Start9 box), set `BTC_ESPLORA_URL` to it, and set `BTC_ESPLORA_NO_PUBLIC_FALLBACK=true`. Otherwise a public explorer sees which addresses you look up. The full fallback list is in [self-hosting.md](self-hosting.md#bitcoin-explorer).

## AI assistant

Self-hosted installs have no built-in AI and no personal AI key setting, so Westara sends nothing to its built-in AI. To ask questions about your finances with AI, connect your own AI client through the Westara MCP connector under **Settings → Connected apps** (if the operator turns on the MCP connector; read-only, own and joint accounts only; you choose which read access to allow).

## Broker connections (optional)

CSV import always works. These turn on direct connections; each needs `INTEGRATION_SECRETS_KEY`.

| Variable                       | What it does                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `ETORO_CONNECT_ENABLED`        | `true` turns on eToro connections using each user's own read-only key                   |
| `IBKR_CONNECT_ENABLED`         | `true` turns on Interactive Brokers connections through Flex queries                    |
| `WEALTHAPI_ENABLED`            | `true` turns on WealthAPI. Needs your own WealthAPI account and the next four variables |
| `WEALTHAPI_CLIENT_ID`          | WealthAPI client ID                                                                     |
| `WEALTHAPI_CLIENT_SECRET`      | WealthAPI client secret                                                                 |
| `WEALTHAPI_MANDATOR_PUBLIC_ID` | WealthAPI mandator ID                                                                   |
| `WEALTHAPI_API_BASE`           | WealthAPI base URL. Defaults to their sandbox                                           |

If you turn one on, also schedule its sync job ([self-hosting.md](self-hosting.md#7-schedule-the-background-jobs)).

## MCP connector (optional)

A read-only connector that lets AI clients you approve (for example Cursor) look at your numbers. Users grant and revoke access under Settings → Connected apps.

| Variable                | What it does                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `MCP_CONNECTOR_ENABLED` | `true` turns it on. Off by default                                                               |
| `MCP_CONNECTOR_URL`     | Public origin of the connector, if it's served from a different host. Defaults to `NEXTAUTH_URL` |

## Company logos (Logo.dev) (optional)

Off by default. Without keys, bookings and holdings show the category icon. Turning it on needs your own Logo.dev account and keys. When it is on, company names and tickers are sent to Logo.dev (USA). Bitcoin is drawn locally.

| Variable                   | What it does                                          |
| -------------------------- | ----------------------------------------------------- |
| `LOGO_DEV_SECRET_KEY`      | Your Logo.dev secret key                              |
| `LOGO_DEV_PUBLISHABLE_KEY` | Your Logo.dev publishable key                         |
| `LOGO_DEV_TRANSACTION_KEY` | Your Logo.dev key for booking logos. Needed for those |

## Features

| Variable                      | What it does                                                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ACTUALS_SPLIT_ENABLED`       | `false` hides splitting a booking and matching receipts. Existing splits keep counting. On by default                                               |
| `DATA_EXPORT_RESTORE_ENABLED` | On by default on a self-hosted install so you can restore your own Settings data-export ZIP into an empty household. Set `false` to hide restore    |
| `INTERNAL_CRON_ENABLED`       | `true` turns on the Docker image's job scheduler; source installs use host cron ([self-hosting.md](self-hosting.md#7-schedule-the-background-jobs)) |
| `INTERNAL_CRON_BASE_URL`      | Where that scheduler finds the app when it runs in another container, for example `http://app:3003`. Default: `127.0.0.1`                           |

## Support page

Self-hosted installs show a "Support the project" page under Settings. Separately, the Feedback sheet shows a voluntary "Leave a tip" block when `LIGHTNING_DONATION_URI` or `BTC_DONATION_ADDRESS` is set. These variables set what it offers; leave them unset to hide an option.

| Variable                             | What it does                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `LIGHTNING_DONATION_URI`             | Lightning invoice, LNURL or Lightning address                                  |
| `BTC_DONATION_ADDRESS`               | On-chain Bitcoin BTC address                                                   |
| `LIQUID_DONATION_ADDRESS`            | Liquid address                                                                 |
| `DONATION_STRIPE_ENABLED`            | `true` adds a card option through Stripe (requires the Stripe variables below) |
| `STRIPE_ACCOUNT_MODE`                | `live` or `sandbox`. Any other value (or unset) fails closed                   |
| `STRIPE_SECRET_KEY`                  | Stripe secret key (`sk_live_…` or `sk_test_…`)                                 |
| `STRIPE_DONATION_WEBHOOK_SECRET`     | Stripe webhook signing secret for donation events                              |
| `STRIPE_DONATION_PRICE_ONETIME`      | Stripe price ID for one-time card donations                                    |
| `STRIPE_DONATION_PRICE_RECURRING`    | Stripe price ID for recurring card donations                                   |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key (`pk_live_…` or `pk_test_…`, needs a rebuild)           |

> **Recipient & tax notice:** All contribution addresses are optional and unset by default. The default Support UI names **Westara GbR** as recipient and links to its Impressum (`westara.io/impressum`). Self-hosters who configure their own wallet addresses must identify themselves as recipient, must not collect under Westara GbR's name, and must clearly disclose that voluntary contributions to a commercial operator are not tax-deductible charitable donations.

## Error monitoring (optional)

| Variable                 | What it does                                                  |
| ------------------------ | ------------------------------------------------------------- |
| `SENTRY_DSN`             | Sends server errors to your Sentry project                    |
| `NEXT_PUBLIC_SENTRY_DSN` | Sends browser errors to your Sentry project (needs a rebuild) |

## Westara Cloud only

The code also reads variables for billing, bank account sync, social sign-in, bot protection, analytics and the operations console. They only take effect when `DEPLOYMENT_MODE=saas`, and a self-hosted install doesn't need them.

## Never in production

`E2E_*` and `PLAYWRIGHT_*` are for automated tests only. `E2E_SKIP_RATE_LIMITS=true` turns off sign-in limits and other protections. `/api/health` reports it as an error, but the app still starts, so make sure it is not set.
