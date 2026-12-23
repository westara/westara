# Self-hosting image & StartOS packaging (staging)

This folder holds the container build files for sovereign mode (`DEPLOYMENT_MODE=sovereign`) and a local Postgres compose file for development.

For a full server installation today, follow [docs/self-hosting.md](../../docs/self-hosting.md) and [docs/configuration.md](../../docs/configuration.md).

## What works today

| Piece                                           | Status                                                  |
| ----------------------------------------------- | ------------------------------------------------------- |
| Sovereign runtime (`DEPLOYMENT_MODE=sovereign`) | Shipped in product                                      |
| First-boot `/setup`                             | Shipped                                                 |
| Bitcoin-first donations (`/settings/support`)   | Shipped                                                 |
| Env template                                    | [.env.start9.example](../../.env.start9.example)        |
| Local Postgres for host `pnpm dev`              | `docker-compose.yml` (Postgres 16 on port **5433**)     |
| Production `Dockerfile`                         | Prepares its database on start, runs its own cron       |
| StartOS `.s9pk` package                         | Planned (separate `westara-startos` wrapper repository) |

## Local sovereign dev (Postgres via Docker)

```bash
docker compose -f packaging/start9/docker-compose.yml up -d
cp .env.start9.example .env.local
ln -s ../../.env.local apps/westara/.env.local
# Point DATABASE_URL and DATABASE_URL_UNPOOLED at localhost:5433/captains
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm dev
```

Open `http://localhost:3003/setup` to create the first account.

## Building the Docker image

```bash
docker build -f packaging/start9/Dockerfile -t westara:sovereign .
```

The container serves on port `3003` (`apps/westara/server.js`). On start it waits for Postgres, creates `captain_app`, runs the migrations and turns on row-level security. It needs the settings from [docs/self-hosting.md](../../docs/self-hosting.md), including both connection strings.

The same image also runs the background jobs (prices, alerts, clean-ups): start it a second time with `INTERNAL_CRON_ENABLED=true` and the command `node scripts/run-internal-cron.mjs`. It calls the app on `127.0.0.1`, or on `INTERNAL_CRON_BASE_URL` if the app is another container.

## Run the complete stack

`docker-compose.image.yml` starts everything from the production image: Postgres, one job that prepares the database, the app and the scheduler. It is separate from `docker-compose.yml`, which only gives a development app on your machine a Postgres. The two share no data.

Create the settings once. If the file already exists, this leaves it alone:

```bash
cd packaging/start9
(umask 077; test -e .env || cat > .env <<EOF
POSTGRES_OWNER_PASSWORD=$(openssl rand -hex 32)
CAPTAIN_APP_PASSWORD=$(openssl rand -hex 32)
NEXTAUTH_SECRET=$(openssl rand -base64 32)
CRON_SECRET=$(openssl rand -hex 32)
INTEGRATION_SECRETS_KEY=$(openssl rand -base64 32)
BOOK_SECRETS_KEY=$(openssl rand -base64 32)
EOF
)
```

Keep a copy of this file somewhere safe. Without the two `_SECRETS_KEY` values, a database backup can't be fully restored.

Build and start. The first build takes several minutes:

```bash
docker compose -f docker-compose.image.yml up --build -d
```

Then open `http://localhost:3003/setup` and create the first account. The app only listens on this machine. To reach it from elsewhere, put an HTTPS proxy in front and add its address to `.env`, for example `WESTARA_URL=https://westara.example.com`. Both `app` and `cron` load `.env`, so any optional variables from [docs/configuration.md](../../docs/configuration.md) (such as `BTC_ESPLORA_URL`, `MCP_CONNECTOR_ENABLED`, `RESEND_API_KEY`, or broker flags) take effect automatically. To pull a prebuilt image instead of building locally, set `WESTARA_IMAGE=ghcr.io/westara/westara:1` in `.env` (or use the root `compose.yaml`).

Your books stay in this Postgres. Price lookups and every connection you switch on still call outside services.

To reset a forgotten password (or clear 2FA) without email configured:

```bash
docker compose -f docker-compose.image.yml exec app node scripts/reset-captain-password.mjs --list
docker compose -f docker-compose.image.yml exec app node scripts/reset-captain-password.mjs --email you@example.com --generate --clear-2fa
```

To update, get the new code and run the same `up --build -d` again: the database job runs first, then the app. To back up:

```bash
docker compose -f docker-compose.image.yml exec -T postgres pg_dump -U westara_owner -Fc westara > westara.dump
```
