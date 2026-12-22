# Self-hosting image & Start9OS packaging (staging)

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
| Production `Dockerfile`                         | Draft, not released: no auto-migrate or cron yet        |
| Start9OS `.s9pk` package                        | Planned (separate `westara-startos` wrapper repository) |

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

The container serves on port `3003` (`apps/westara/server.js`). Until automatic startup migrations and internal cron are wired in, run migrations and host cron as described in [docs/self-hosting.md](../../docs/self-hosting.md).
