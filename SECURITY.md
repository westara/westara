# Security policy

Westara stores people's financial data, so we take reports seriously and answer quickly.

## Reporting a vulnerability

**Please don't open a public issue.**

Report it privately through GitHub: go to the **Security** tab of this repository and choose **Report a vulnerability**. Only the maintainers can see the report.

Please include:

- what an attacker could do, and what they would need first (an account, a household invite, network access)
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
- The hosted service at app.westara.io, as long as you only use accounts and data that are yours

**Out of scope**

- Denial of service, load testing and spam
- Social engineering, phishing and physical attacks
- Bugs in third-party services (report those to the vendor)
- Missing security headers or best-practice notes with no exploit
- Self-hosted installs that were set up against the documentation, for example with row-level security turned off

## Testing rules

- Test on your own install whenever you can.
- On the hosted service, never access, change or delete other people's data. Stop and report as soon as you see data that isn't yours.
- No automated scanning that floods the hosted service.

If you follow these rules in good faith, we won't take legal action against you for your research.

## Supported versions

We fix security issues in the latest release. Self-hosters should stay on the newest version.
