# Westara Docker image

This folder holds the container build files for self-hosted Westara (`DEPLOYMENT_MODE=sovereign`) and a local Postgres compose file for development. The folder name is historical: it documents the Docker image for every platform.

For a full server installation, follow [docs/self-hosting.md](../../docs/self-hosting.md) and [docs/configuration.md](../../docs/configuration.md).

Self-hosted installs are single-household and admin-created. The first login goes through the platform's create-admin action. For Start9, install the sideload package (.s9pk) from [GitHub Releases](https://github.com/westara/westara-startos/releases/latest), a technical setup for x86_64 only; ARM devices are not supported. See the [westara-startos README](https://github.com/westara/westara-startos#readme).

## What is in this folder

| File                       | What it is                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `Dockerfile`               | The production image: builds the app for self-hosted installs and bundles the helper scripts         |
| `entrypoint.sh`            | Default container start: prepares the database, then runs the app                                    |
| `bundle-scripts.mjs`       | Bundles the helper scripts into one file each, so the image needs no `node_modules` for them         |
| `docker-compose.image.yml` | The complete stack from the production image: Postgres 16, a database job, the app and the scheduler |
| `docker-compose.yml`       | Only a Postgres 16 on port **5433**, for running the app with `pnpm dev` on your machine             |
| `.env.start9.example`      | Settings template, in the repository root ([.env.start9.example](../../.env.start9.example))         |

The StartOS package is a sideload package (.s9pk) from [GitHub Releases](https://github.com/westara/westara-startos/releases/latest), a technical setup for x86_64 only; ARM devices are not supported. It lives in [westara/westara-startos](https://github.com/westara/westara-startos#readme). This folder contains the image such packages are built on.

### Scripts in the image

The image includes these helper scripts in `/app/scripts` (see `bundle-scripts.mjs`):

| Script                       | Use                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `prepare-self-host-db.mjs`   | Waits for Postgres, creates `captain_app`, runs migrations, turns on row-level security |
| `run-internal-cron.mjs`      | The background job scheduler (prices, alerts, clean-ups)                                |
| `create-sovereign-admin.mjs` | Admin CLI: creates an admin account and household                                       |
| `reset-captain-password.mjs` | Recovery: lists accounts, resets a password, clears two-step sign-in                    |
| `add-household-member.mjs`   | Admin CLI: adds a login to an existing household                                        |
| `disable-account.mjs`        | Admin CLI: disables a login without deleting its data, or enables it again              |

The account scripts use `DATABASE_URL_UNPOOLED`, the database owner connection.

## Local development (Postgres via Docker)

```bash
docker compose -f packaging/start9/docker-compose.yml up -d
cp .env.start9.example .env.local
ln -s ../../.env.local apps/westara/.env.local
# Point DATABASE_URL and DATABASE_URL_UNPOOLED at localhost:5433/captains
pnpm db:migrate && pnpm db:migrate:force-rls
pnpm dev
```

Create the first admin with the admin script (see [Scripts in the image](#scripts-in-the-image)). This Postgres has one superuser, which bypasses row-level security. Use it for development only, never for real data.

## Building the image

From the repository root:

```bash
docker build -f packaging/start9/Dockerfile -t westara:sovereign .
```

The build needs about 6 GB of memory, and the first build takes several minutes.

The shown release version comes from git tags, which an exported tree does not have. The exported source therefore carries the version in `scripts/release-version.stamp`. To override it, pass `--build-arg WESTARA_VERSION=X.Y.Z` (also `X.Y.Z-beta.N` or `-rc.N`); the build arg wins over the stamp.

The container serves on port `3003`. On start it waits for Postgres, creates `captain_app`, runs the migrations and turns on row-level security. It needs the settings from [docs/self-hosting.md](../../docs/self-hosting.md), including both connection strings.

The same image also runs the background jobs: start it a second time with `INTERNAL_CRON_ENABLED=true` and the command `node scripts/run-internal-cron.mjs`. It calls the app on `127.0.0.1`, or on `INTERNAL_CRON_BASE_URL` if the app is another container.

The release workflow publishes `linux/amd64` and `linux/arm64` images to `ghcr.io/westara/westara` for release tags. The image is public, with a tag for each release (for example `ghcr.io/westara/westara:<version>`) and `latest`, and each is a multi-arch image for `linux/amd64` and `linux/arm64`.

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

Build and start:

```bash
docker compose -f docker-compose.image.yml up --build -d
```

Then create the first admin with the admin script (see [Scripts in the image](#scripts-in-the-image)), and sign in at `http://localhost:3003`. The app only listens on this machine. To reach it from elsewhere, put an HTTPS proxy in front and add its address to `.env`, for example `WESTARA_URL=https://westara.example.com`. Both `app` and `cron` load `.env`, so any optional variables from [docs/configuration.md](../../docs/configuration.md) (such as `BTC_ESPLORA_URL`, `MCP_CONNECTOR_ENABLED`, or broker flags) take effect automatically.

To use the public prebuilt image instead of building locally, set `WESTARA_IMAGE=ghcr.io/westara/westara:1` in `.env` (or use the root `compose.yaml`).

Your books stay in this Postgres. Price lookups and every connection you switch on still call outside services. See [what your server contacts](../../docs/self-hosting.md#what-your-server-contacts).

## Accounts and recovery

Self-hosting has no public sign-up and sends no email: there is no `/sign-up` or `/setup` page, no email invites, no magic links and no password-reset mail, even when `RESEND_API_KEY` is set. Accounts and recovery go through these commands.

To reset a forgotten password, or clear two-step sign-in:

```bash
docker compose -f docker-compose.image.yml exec app node scripts/reset-captain-password.mjs --list
docker compose -f docker-compose.image.yml exec app node scripts/reset-captain-password.mjs --email you@example.com --generate --clear-2fa
```

`--generate` prints a new password once. Use `--password <pw>` to set your own, and leave out `--clear-2fa` to keep two-step sign-in. The script also signs the account out everywhere.

To create an admin account (it only refuses an email that is already taken):

```bash
docker compose -f docker-compose.image.yml exec app node scripts/create-sovereign-admin.mjs --email you@example.com --generate
```

To add someone to your household (at most 6 people, owner included; without `--household` the only household on the server is used). A generated password is shown once:

```bash
docker compose -f docker-compose.image.yml exec app node scripts/add-household-member.mjs --email partner@example.com --generate [--name "Sam"] [--role member|viewer|admin] [--household <household id or owner email>]
```

To disable a login without deleting its data (signs it out everywhere), and to turn it back on:

```bash
docker compose -f docker-compose.image.yml exec app node scripts/disable-account.mjs --email partner@example.com
docker compose -f docker-compose.image.yml exec app node scripts/disable-account.mjs --email partner@example.com --enable
```

All four commands accept `--json`.

## Backup

Back up the database and your `.env`, above all `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY`:

```bash
docker compose -f docker-compose.image.yml exec -T postgres pg_dump -U westara_owner -Fc westara > westara.dump
```

To restore, create an empty database, run `pg_restore --no-owner` into it, then start the stack again. The database job re-creates or updates the `captain_app` role, re-applies its grants and row-level security, and runs any missing migrations. Test a restore once. More in [Backups](../../docs/self-hosting.md#backups).

## Update

Back up first. Then get the new code (use a release tag) and run the same command again:

```bash
docker compose -f docker-compose.image.yml up --build -d
```

The database job runs first and applies new migrations, then the app starts. Migrations only go forward, so there is no automatic downgrade: to go back, restore the backup you took before updating. Read the [changelog](../../CHANGELOG.md) first.

## Start9 (StartOS)

Install the sideload package (.s9pk) from [GitHub Releases](https://github.com/westara/westara-startos/releases/latest). This is a technical setup, x86_64 only; ARM devices are not supported. The install guide (sideload, first login, actions, backup and restore, upgrade and rollback) is in [westara/westara-startos](https://github.com/westara/westara-startos#readme).
