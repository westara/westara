# Self-hosting Westara

Westara can run on your own server: one household per install, no subscription, and your data stays in your own Postgres database.

This guide has three paths:

- [Docker Compose (recommended)](#docker-compose-recommended): Postgres 16, automatic migrations and row-level security, the app, and the built-in background job scheduler.
- [Try it locally](#try-it-locally): about ten minutes on your laptop from source. Fine for a test drive, **not for real data**.
- [Production install from source](#production-install): a server you manage yourself with Node 24, systemd, HTTPS and host cron.

All settings are listed in [configuration.md](configuration.md).

## What you get

Self-hosted Westara includes investments, budget, reports, import, calculators, household sharing, Bitcoin BTC watch-only addresses, and the optional MCP connector for your own AI client. Self-hosted installs have no built-in AI.

A few things only exist on Westara Cloud (the hosted service), because they need commercial contracts or an operations team:

- paid plans and billing (self-hosted installs can show an optional Support page and a voluntary tip option instead)
- bank connection (coming soon)
- sign in with Google or Apple
- the staff operations console

## Requirements

| What       | Version / size                                                    |
| ---------- | ----------------------------------------------------------------- |
| Node.js    | 24                                                                |
| pnpm       | 10 (`corepack enable` installs it)                                |
| PostgreSQL | 16 or newer                                                       |
| Memory     | 8 GB to build (the build uses up to 6 GB). Running needs far less |
| Disk       | A few GB for the code and dependencies, plus your database        |

## Docker Compose (recommended)

`compose.yaml` runs Postgres 16, a one-shot database setup job (creates `captain_app`, runs migrations, forces row-level security), the Westara app, and the built-in background job scheduler.

1. Generate your secrets once in `.env` next to `compose.yaml`:

```bash
(umask 077; test -e .env || cat > .env <<EOF
POSTGRES_OWNER_PASSWORD=$(openssl rand -hex 32)
CAPTAIN_APP_PASSWORD=$(openssl rand -hex 32)
NEXTAUTH_SECRET=$(openssl rand -base64 32)
CRON_SECRET=$(openssl rand -hex 32)
INTEGRATION_SECRETS_KEY=$(openssl rand -base64 32)
BOOK_SECRETS_KEY=$(openssl rand -base64 32)
# WESTARA_URL=https://westara.example.com
# TZ=Europe/Berlin
EOF
)
```

Back up `.env` safely outside the server. Without `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY`, database backups cannot be fully restored.

2. Start the stack. Next to the root `compose.yaml` (with the `.env` from step 1), pull the public prebuilt image `ghcr.io/westara/westara` (a tag for each release, such as `ghcr.io/westara/westara:<version>`, plus `latest`; multi-arch for `linux/amd64` and `linux/arm64`) and start it:

```bash
docker compose pull && docker compose up -d
```

Optionally, you can build the image from source instead (needs ~6 GB RAM) with `packaging/start9/docker-compose.image.yml`; see [packaging/start9](../packaging/start9/README.md).

3. Check readiness and create your owner account:

```bash
curl -sf http://127.0.0.1:3003/api/health/ready
```

Self-hosted installs are single-household and admin-created. The first login goes through the platform's create-admin action: run the bundled `create-sovereign-admin.mjs` admin script (see [Scripts in the image](../packaging/start9/README.md#scripts-in-the-image)). Then sign in at `http://localhost:3003` (or your HTTPS reverse proxy URL after setting `WESTARA_URL`). Any additional optional variables from [configuration.md](configuration.md) (such as `BTC_ESPLORA_URL`, `MCP_CONNECTOR_ENABLED`, or broker toggles) can be added directly to `.env`. Both `app` and `cron` load it.

### Accounts and recovery (Docker)

A self-hosted install has no public sign-up and sends no email (no invites, magic links or reset mails, even with `RESEND_API_KEY` set). Accounts are managed with the bundled scripts; each accepts `--json`. There is no `/sign-up` or `/setup` page; both return 404.

If you lose your password or authenticator device, run the bundled recovery script inside the container:

```bash
docker compose exec app node scripts/reset-captain-password.mjs --list
docker compose exec app node scripts/reset-captain-password.mjs --email you@example.com --generate --clear-2fa
```

To add someone to your household (at most 6 people, owner included). A generated password is shown once:

```bash
docker compose exec app node scripts/add-household-member.mjs --email partner@example.com --generate [--name "Sam"] [--role member|viewer|admin] [--household <household id or owner email>]
```

To disable a login without deleting its data (it is signed out everywhere), and to turn it back on:

```bash
docker compose exec app node scripts/disable-account.mjs --email partner@example.com
docker compose exec app node scripts/disable-account.mjs --email partner@example.com --enable
```

### Backup and update (Docker)

Back up the database and keep `.env` (it holds the keys the backup needs):

```bash
docker compose exec -T postgres pg_dump -U westara_owner -d westara --format=custom > westara-$(date +%F).dump
```

Run it next to `compose.yaml`. Take the backup first. To update, pull the new image (if you pin a version, set the new one in `WESTARA_IMAGE` in `.env` first):

```bash
docker compose pull && docker compose up -d
```

Migrations run on start.

To restore a dump into the Docker stack (this replaces the current database contents):

```bash
DUMP=westara-YYYY-MM-DD.dump
if [ -s "$DUMP" ]; then
  docker compose stop app cron && \
  docker compose exec -T postgres dropdb -U westara_owner --force westara && \
  docker compose exec -T postgres createdb -U westara_owner -O westara_owner westara && \
  docker compose exec -T postgres pg_restore -U westara_owner -d westara --no-owner < "$DUMP" && \
  docker compose up -d
else
  echo "Backup file $DUMP not found or empty; nothing was changed."
fi
```

Restoring drops the existing `westara` database first, so everything stored there now is replaced by the contents of the dump.

Restore the `.env` with the same `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY` as when the backup was taken.

Format note: a digest pin has the form `<image>:<version>@sha256:<index digest>`.

## Try it locally

This uses a throwaway Postgres in Docker. Its single user is a superuser, which **bypasses Postgres row-level security**. That's fine for a test drive, but don't put real data in it.

```bash
git clone https://github.com/westara/westara.git
cd westara
pnpm install

docker compose -f packaging/start9/docker-compose.yml up -d   # Postgres on localhost:5433

cp .env.start9.example .env.local
ln -s ../../.env.local apps/westara/.env.local
```

In `.env.local`, set at least:

```bash
DEPLOYMENT_MODE=sovereign
DATABASE_URL=postgresql://captain_app:captain_dev@localhost:5433/captains
DATABASE_URL_UNPOOLED=postgresql://captain_app:captain_dev@localhost:5433/captains
NEXTAUTH_URL=http://localhost:3003
AUTH_URL=http://localhost:3003
NEXTAUTH_SECRET=<output of: openssl rand -base64 32>
AUTH_SECRET=<same value as NEXTAUTH_SECRET>
```

Then:

```bash
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm dev
```

Open http://localhost:3003. Self-hosted installs are single-household and admin-created. The first login goes through the platform's create-admin action; [section 6 of the production install shows the command](#6-create-your-admin-account). The install only offers sign-in.

## Production install

### 1. Get the code

Use a release tag, not `main`:

```bash
git clone https://github.com/westara/westara.git
cd westara
git checkout <latest release tag>
pnpm install --frozen-lockfile
```

### 2. Set up Postgres with two roles

Westara uses two database roles:

| Role                             | Used for                                                                                                                                       | Variable                |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| **Owner** (e.g. `westara_owner`) | Migrations and a few system-wide writes                                                                                                        | `DATABASE_URL_UNPOOLED` |
| **`captain_app`**                | Everything a signed-in user does. **Must not** be a superuser or have `BYPASSRLS`, so row-level security keeps every household's data separate | `DATABASE_URL`          |

If you run Postgres in Docker, start it with the owner as the initial user and publish it only on localhost:

```yaml
# compose.yaml
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    ports:
      - "127.0.0.1:5432:5432"
    environment:
      POSTGRES_USER: westara_owner
      POSTGRES_PASSWORD: ${POSTGRES_OWNER_PASSWORD}
      POSTGRES_DB: westara
    volumes:
      - westara_pg:/var/lib/postgresql/data

volumes:
  westara_pg:
```

Pick a password for `captain_app`: at least 24 characters, made of letters, digits and `_ . ~ -`, so it works inside `DATABASE_URL` as it is. Generate one with `openssl rand -hex 32` (not `-base64`: its `/` breaks the URL).

Then create `captain_app`, run the migrations, and grant `captain_app` its table rights. `db:provision-app-role` runs twice: before the migrations so the role exists, and after them so the grants cover every table.

```bash
export DATABASE_URL_UNPOOLED=postgresql://westara_owner:<owner password>@localhost:5432/westara
export CAPTAIN_APP_PASSWORD=<the captain_app password>

pnpm db:provision-app-role
pnpm db:migrate
pnpm db:migrate:force-rls
pnpm db:provision-app-role
```

The script refuses to run as `captain_app` itself, and fails if `captain_app` could bypass row-level security. Running it again keeps the same password.

To check by hand, both columns must be `f`:

```bash
psql "$DATABASE_URL_UNPOOLED" -c "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'captain_app'"
```

### 3. Configure

Copy the self-hosting template and link it into the app folder:

```bash
cp .env.start9.example .env.local
ln -s ../../.env.local apps/westara/.env.local
chmod 600 .env.local
```

Set at least these (details in [configuration.md](configuration.md)):

```bash
DEPLOYMENT_MODE=sovereign
DATABASE_URL=postgresql://captain_app:<CAPTAIN_APP_PASSWORD>@localhost:5432/westara
DATABASE_URL_UNPOOLED=postgresql://westara_owner:<owner password>@localhost:5432/westara
CAPTAIN_APP_PASSWORD=<the captain_app password from step 2>

NEXTAUTH_URL=https://westara.example.com
AUTH_URL=https://westara.example.com
NEXTAUTH_SECRET=<openssl rand -base64 32>
AUTH_SECRET=<same value>

CRON_SECRET=<openssl rand -base64 32>
INTEGRATION_SECRETS_KEY=<openssl rand -base64 32>
BOOK_SECRETS_KEY=<openssl rand -base64 32>

SKIP_STANDALONE_OUTPUT=1
```

**Back up `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY` somewhere safe, away from the server.** They encrypt stored API keys and sensitive book fields. Without them, a database backup can't be fully restored.

### 4. Build and run

```bash
pnpm build
pnpm start          # serves on port 3003
```

`SKIP_STANDALONE_OUTPUT=1` in `.env.local` is for `pnpm build` and `pnpm start`. Without it, the build makes the bundle the Docker image uses, and `pnpm start` warns that it doesn't fit.

When it starts, the app checks its settings and prints an error or warning for anything missing.

To keep it running, use a process manager. A minimal systemd unit:

```ini
# /etc/systemd/system/westara.service
[Unit]
Description=Westara
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/westara
ExecStart=/usr/bin/env pnpm start
Restart=on-failure
User=westara
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now westara
```

### 5. Put HTTPS in front

Run a reverse proxy that terminates HTTPS and forwards to port 3003. With [Caddy](https://caddyserver.com/), that's two lines, and it gets the certificate for you:

```
westara.example.com {
  reverse_proxy localhost:3003
}
```

Make sure `NEXTAUTH_URL` and `AUTH_URL` match the public address exactly, including `https://`. Sign-in cookies depend on it.

For LAN-only or Tor installs over plain `http://`, set the URL with `http://`. Cookies then work without the `Secure` flag.

### 6. Create your admin account

Self-hosted installs are single-household and admin-created. The first login goes through the platform's create-admin action. For the Docker stack, run this next to `compose.yaml`:

```bash
docker compose exec app node scripts/create-sovereign-admin.mjs --email you@example.com --generate
```

`--generate` prints the password once, so save it right away. Use `--password <pw>` instead to set your own. Optional flags: `--name <displayName>`, `--currency <EUR|USD|CHF|GBP>`, `--timezone <IANA-tz>` and `--json`. The script only refuses an email that is already taken.

Source installs use the same script from `scripts/` (`create-sovereign-admin.mts`) against your database. The Docker command above is the tested way to run it.

There is no public sign-up and no `/setup` page; both return 404. Password recovery is covered by the `reset-captain-password` CLI, and household members are added or disabled with the commands in [Accounts and recovery](#accounts-and-recovery-docker).

### 7. Schedule the background jobs

Docker installs run the built-in scheduler (`INTERNAL_CRON_ENABLED=true`, `node scripts/run-internal-cron.mjs`) automatically. For a bare-metal source install, call the HTTP jobs from host cron (each call needs `CRON_SECRET`):

```bash
#!/bin/sh
# /usr/local/bin/westara-job, used as: westara-job /api/prices/refresh
. /opt/westara/.env.local
curl -fsS -m 300 -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3003$1" > /dev/null
```

```cron
# crontab -e   (times in UTC)
# Prices skip symbols fresher than 25 min, and /api/health flags stale at 35 min.
# Running every 10 minutes guarantees the cache never slips past that window.
*/10 * * * *  westara-job "/api/prices/refresh?shard=0&shards=1"
0 * * * *     westara-job /api/alerts/check
0 5 * * *     westara-job /api/momentum/compute
0 2 * * *     westara-job /api/momentum/backfill
0 3 * * *     westara-job /api/fleet/reconcile
0 7 * * *     westara-job /api/watchlist/pulse-cron
30 * * * *    westara-job /api/btc-watch/sync-cron
30 4 * * *    westara-job /api/auth/sessions-cleanup-cron
15 4 * * *    westara-job /api/mcp/retention-cron
45 4 * * *    westara-job /api/feedback/purge-cron
55 4 * * *    westara-job /api/comms/notes-consent-purge-cron

# Only if you turned on these connections:
15 6 * * *    westara-job /api/etoro-connect/sync-cron
30 6 * * *    westara-job /api/wealthapi-connect/sync-cron
45 6 * * *    westara-job /api/ibkr-connect/sync-cron
```

Jobs for features that only exist on Westara Cloud (billing, referrals, bank sync, the operations console) aren't needed.

### 8. Check that it's healthy

For container readiness (ignores market-price staleness so offline/LAN boxes stay healthy):

```bash
curl -sf http://127.0.0.1:3003/api/health/ready
```

For full deep health including price freshness:

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" https://westara.example.com/api/health
```

A healthy install answers `200` with:

| Field           | Expected                                          |
| --------------- | ------------------------------------------------- |
| `db`            | `"ok"`                                            |
| `env.ok`        | `true`                                            |
| `databaseRole`  | `"captain_app"`                                   |
| `migrations.ok` | `true`                                            |
| `stale`         | `false` (prices refreshed in the last 30 minutes) |

It answers `503` when the database is down, migrations are pending or prices are stale. Without the bearer token, it only returns `{ ok, db }`, which is enough for an uptime monitor.

## Upgrading

```bash
cd /opt/westara
git fetch --tags && git checkout <new release tag>
pnpm install --frozen-lockfile
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm db:provision-app-role
pnpm build
sudo systemctl restart westara
```

Migrations only go forward. **Back up before every upgrade** and read the release notes for breaking changes.

## Backups

Back up three things:

1. **The database**, with the owner role:

   ```bash
   pg_dump --format=custom "$DATABASE_URL_UNPOOLED" > westara-$(date +%F).dump
   ```

2. **`.env.local`**, above all `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY`.
3. Optionally, **your own data export** from Settings, as a portable copy.

To restore, create an empty database with the same two roles, then run `pg_restore --no-owner -d <owner url> westara-<date>.dump` and `pnpm db:provision-app-role` (step 2).

Test a restore once, before you need it.

## What your server contacts

Self-hosting is not an air gap. There is no license check and no usage reporting to Westara, and analytics and error tracking stay off unless you set your own keys for them. A default install still calls:

| Service                          | Why                                                           | How to change it                                                                    |
| -------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Yahoo Finance, CoinGecko         | Prices for the holdings and watch list you track              | Block it, and prices go stale or stay empty. The rest keeps working                 |
| OpenFIGI                         | Finds the ticker for a security you import by ISIN or WKN     | Same: you then set the ticker by hand                                               |
| Public exchange-rate source      | Daily exchange rates                                          | Same: the last known rates stay                                                     |
| Have I Been Pwned                | Checks a new password; only a 5-character hash prefix is sent | `HIBP_BREACH_CHECK=off`. Unreachable: the password is accepted                      |
| mempool.space or another Esplora | Only if you add a Bitcoin BTC watch-only wallet               | Point `BTC_ESPLORA_URL` at your own node, see [Bitcoin explorer](#bitcoin-explorer) |
| xbt.westara.io, run by Westara   | Only if you add a Bitcoin XBT watch-only wallet               | Point `XBT_ESPLORA_URL` at your own node, see [Bitcoin explorer](#bitcoin-explorer) |
| Google Fonts, the npm registry   | Only while installing and building                            | Build elsewhere and copy the result                                                 |

Everything else is contacted only after you set it up: other price sources, broker connections and, if you add your own keys, Logo.dev for company logos (company names and tickers are then sent to Logo.dev in the USA). Self-hosted installs have no built-in AI; if you connect your own AI client via MCP, it receives only the read access you allow. File import works without any of them.

### Bitcoin explorer

Watch-only wallets look up addresses on an Esplora / Mempool API. Whoever runs that explorer sees which addresses you ask about. To keep that on your own hardware:

1. Run Mempool or Esplora yourself, for example on the same Start9 box.
2. Set `BTC_ESPLORA_URL` to its API base, e.g. `http://192.168.1.50:3006/api` or `http://mempool.local/api`. On a self-hosted install plain `http://` and private LAN addresses or hostnames are allowed here. Set `XBT_ESPLORA_URL` the same way if you track Bitcoin XBT.
3. Set `BTC_ESPLORA_NO_PUBLIC_FALLBACK=true` (or `1`). Westara then asks only that configured explorer. If it is down, the sync fails and tries again later; it never hops to a public explorer. This applies to Bitcoin BTC and Bitcoin XBT.

Without step 3, a busy or failing primary hands the lookup to the next explorer in this order:

| Chain       | Primary (setting, default)                  | Fallbacks, in order (default)                          | Replace the fallbacks with                                 |
| ----------- | ------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------- |
| Bitcoin BTC | `BTC_ESPLORA_URL`, default `mempool.space`  | `mempool.space`, `blockstream.info`, `mempool.emzy.de` | `BTC_ESPLORA_FAILOVER_URLS`, else `ESPLORA_FALLBACK_HOSTS` |
| Bitcoin XBT | `XBT_ESPLORA_URL`, default `xbt.westara.io` | `mempool.guide`, `mempool.kilombino.com`               | `XBT_ESPLORA_FALLBACK_HOSTS`                               |

A fallback is skipped when it is the same host as the primary. Fallback entries must be public `https://` hosts; a private or LAN address there is dropped.

Per wallet, the admin can also enter a custom Esplora URL when connecting it (`BTC_WATCH_ALLOW_CUSTOM_INDEXER`, on by default). On a self-hosted install that field accepts the same LAN addresses and plain `http://`. A custom explorer is used alone: it never falls back to a public one. Cloud metadata addresses (such as `169.254.169.254`), URLs with a user name or password, and schemes other than `http`/`https` are refused everywhere.

## Security checklist

- [ ] HTTPS in front of the app (or LAN or Tor only)
- [ ] `captain_app` is not a superuser and has no `BYPASSRLS` (check from step 2)
- [ ] Postgres is reachable only from the app host
- [ ] Accounts are admin-created only (single household)
- [ ] `INTEGRATION_SECRETS_KEY`, `BOOK_SECRETS_KEY`, `CRON_SECRET` and `NEXTAUTH_SECRET` are random and set
- [ ] `.env.local` is readable only by the service user, and the encryption keys are backed up somewhere else
- [ ] Two-factor sign-in turned on for every account (Settings → Security)
- [ ] You upgrade when a release mentions security fixes

Your install shows no imprint, terms or privacy links, and its emails have no company footer: Westara GbR doesn't run your server, so its legal pages don't apply to it. If people outside your household can reach the app, check whether you need your own.

## Docker image and other platforms

The prebuilt image `ghcr.io/westara/westara` is public, with a tag for each release (for example `ghcr.io/westara/westara:<version>`) and `latest`, and each is a multi-arch image for `linux/amd64` and `linux/arm64`. Docker Compose pulls it with the root `compose.yaml`; `packaging/start9/docker-compose.image.yml` builds from source. See [packaging/start9](../packaging/start9/README.md) for image details.

Start9 (StartOS) uses the sideload package (.s9pk) from [GitHub Releases](https://github.com/westara/westara-startos/releases/latest). This is a technical setup. The sideload package on GitHub Releases is currently published for x86_64 only; ARM (arm64) machines can run the multi-arch Docker image (`ghcr.io/westara/westara`) with the root `compose.yaml` instead. The install guide is in [westara/westara-startos](https://github.com/westara/westara-startos#readme).

## Troubleshooting

| Symptom                                                       | Likely cause                                                                                   |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The startup check reports missing settings                    | A required variable is unset. See [configuration.md](configuration.md)                         |
| You're sent to sign-in again and again                        | `NEXTAUTH_URL` doesn't match the address in the browser (check `http` vs `https` and the port) |
| `/api/health` reports `databaseRole` other than `captain_app` | `DATABASE_URL` uses the owner role. Switch it to `captain_app`                                 |
| `/api/health` returns 503 with `stale: true`                  | The price job isn't running. Check the cron entries and `CRON_SECRET`                          |
| You can't connect a Bitcoin address or a broker               | `INTEGRATION_SECRETS_KEY` is unset or not 32 bytes (`openssl rand -base64 32`)                 |
| The build stops with "out of memory"                          | The build needs about 6 GB of RAM. Build on a bigger machine or add swap                       |
