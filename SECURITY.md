# Security policy

Westara stores people's financial data, so we take reports seriously and answer quickly.

## Reporting a vulnerability

**Please don't open a public issue.**

Report it privately through GitHub: go to the **Security** tab of this repository and choose **Report a vulnerability**. Only the maintainers can see the report.

If you can't use GitHub, email **support@westara.io** with "Security" in the subject. How we handle your personal data is described in our [privacy policy](https://www.westara.io/privacy).

Please include:

- what an attacker could do, and what they would need first (an account, network access)
- steps to reproduce, or a proof of concept
- the version or commit you tested

## What happens next

| Step                                                  | Target time     |
| ----------------------------------------------------- | --------------- |
| We confirm we received it                             | 3 working days  |
| We tell you whether we accept it and how severe it is | 10 working days |
| Fix released for critical and high issues             | 30 days         |

We keep you updated, credit you in the release notes if you want, and agree a disclosure date with you. Please give us time to ship a fix before you publish anything.

## Scope

**In scope**

- The code in this repository: the app, the shared packages and the self-hosting image
- Issues that also affect Westara Cloud (app.westara.io), as long as you find and reproduce them on your own self-hosted install

**Out of scope**

- Denial of service, load testing and spam
- Social engineering, phishing and physical attacks
- Bugs in third-party services (report those to the vendor)
- Missing security headers or best-practice notes with no exploit
- Self-hosted installs that were set up against the documentation, for example with row-level security turned off

## Testing rules

- Test only on your own self-hosted install. Don't run security tests against Westara Cloud (app.westara.io) or other hosted infrastructure.
- Never access, change or delete other people's data. Stop and report as soon as you see data that isn't yours.

If you follow these rules in good faith, Westara GbR will not bring civil claims or file a criminal complaint where not legally required. We can't waive public prosecution under German criminal law (StGB); that decision lies with the authorities.

## Supported versions

We fix security issues in the latest release. Self-hosters should stay on the newest version. Release notes are in [CHANGELOG.md](CHANGELOG.md).

## Keeping a self-hosted install secure

A short checklist. The [self-hosting guide](docs/self-hosting.md#security-checklist) has the full one.

- **Use HTTPS.** Put a reverse proxy in front of port 3003 and set `NEXTAUTH_URL` and `AUTH_URL` to the public `https://` address. Plain `http://` is only for a LAN or Tor install you trust.
- **Back up your secrets.** Keep `.env` or `.env.local` away from the server, above all `INTEGRATION_SECRETS_KEY` and `BOOK_SECRETS_KEY`. Without them a database backup can't be fully restored, and a changed key does not decrypt old data. Use two different random values, and make `NEXTAUTH_SECRET` and `CRON_SECRET` random too.
- **Keep row-level security working.** The app must connect as `captain_app`, which must not be a superuser and must not have `BYPASSRLS`. The migration and owner role belongs only in `DATABASE_URL_UNPOOLED`. `/api/health` reports the role in use.
- **Keep accounts admin-created.** Self-hosted installs are single-household and admin-created. The first login goes through the platform's create-admin action.
- **Never set `E2E_SKIP_RATE_LIMITS`.** It switches off sign-in limits and other protections. It is for automated tests only, and `/api/health` reports it as an error.
- **Limit exposure.** Reach Postgres only from the app host, and keep `.env.local` readable only by the service user.
- **Turn on two-step sign-in** for every account (Settings, Security).
- **Update to the latest release.** Back up first, then follow [Upgrading](docs/self-hosting.md#upgrading).
