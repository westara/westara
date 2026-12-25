# Changelog

All notable user-visible and self-hosting changes to Westara are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions look like `X.Y.Z`.

Westara Cloud and self-hosted installs run the same release. Entries that apply to one of them say so.

## Unreleased

Nothing yet.

## 1.1 - 2026-12-24

This section collects the patch releases `v1.1.1` to `v1.1.24`, all released on 2026-12-24, and covers everything since 1.0.0.

### Added

- **Self-hosting:** a Docker image that prepares its own database on start (creates the `captain_app` role, runs migrations, turns on row-level security) and a complete Docker Compose stack with Postgres 16, the app and a built-in background job scheduler.
- **Self-hosting:** command-line scripts for creating the first admin account (`create-sovereign-admin`) and for recovering a password or clearing two-step sign-in (`reset-captain-password`).
- **Self-hosting:** feedback by mail. The Feedback sheet opens your own mail app addressed to Westara, with a copy-text button and a QR code as fallbacks. Nothing is sent through Westara servers.
- **Self-hosting:** an optional, voluntary "Leave a tip" block in that sheet. It only appears when the server operator sets a Lightning or on-chain tip address.
- **Import:** CSV profiles for Deutsche Bank and Postbank, with the debit and credit columns split. These profiles are marked as unverified.
- **Import:** the newest CAMT closing balance now sets the account balance.
- **Import:** contracts found in an import show up on the Overview, and the preview names the matched record when it skips a row.
- **Accounts:** manual accounts can store a full IBAN (optional, removable) so CAMT files match them.
- **Overview:** separate Wealth and Household dashboards.
- **Holdings:** a reworked holdings page, and a wealth history on the Overview.
- **Activity:** the depot sell form has a net proceeds field and keeps six price decimals.
- **Westara Cloud:** new sign-up and sign-in screens. Sign-up uses email only. Self-hosted installs are single-household and admin-created.
- **Install as an app:** browser-specific install steps for the progressive web app, and the browser colour now follows the dark or light theme.
- **Profile:** colour palettes.

### Changed

- The hosted service is now called **Westara Cloud** in the app and on public pages.
- Numbers, currencies and percentages follow the language you picked for the interface.
- Allocation footer: a book with both Bitcoin BTC and Bitcoin XBT is labelled "Bitcoin".
- The Connected apps page explains the read-only connector in three steps and offers a link you can copy.
- Several pages load faster, including the Overview and Settings.
- Self-hosted installs no longer show Westara GbR's legal links or contract pages, and the staff operations area is switched off completely.
- Self-hosting: a source export carries its version in `scripts/release-version.stamp`. You can override it with the `WESTARA_VERSION` build argument when you build the image.

### Fixed

- Import: a depot CSV import sends trades only to the depot with the matching full number.
- Import: the preview names skipped duplicate rows and shows the final state after the import.
- Import: bank imports preselect the account only on a full IBAN match.
- Import: the statement check no longer says "balanced" while saved rows sit outside the balance, and a CAMT closing balance keeps its cents.
- Import: card payments are no longer mistaken for cash withdrawals, and a DZ Bank CAMT booking falls back to the creditor name when needed.
- Import: ISIN and WKN codes are mapped to tickers, daily reference exchange rates are used, and several files can be imported as one upload.
- Money fields read `3.214` as 3214.
- Accounts: the statement gap stays visible when the save time is unknown and after you undo a cash balance. The cash balance save shows the right hint, dropdown and toast.
- Activity: Copy on a depot event opens a prefilled form instead of saving a duplicate.
- Budget: deep-dive progress uses your profile time zone.
- Connected apps (MCP): a token holder sees the accounts of household members who have no login of their own.
- AI insights use the interface language for the monthly trend.
- Number placeholders in the English cash balance and bank import fields use the European input format.

### Security

- Dependency overrides for published advisories (`es-toolkit`, `semver`).

## 1.0.0 - 2026-12-14

First stable release.

- **Investments:** net worth, holdings across brokers and banks in several currencies, an activity log of buys, sells, dividends and fees, a watch list, and reports.
- **Household budget:** a plan with income and expenses by category, rules that sort recurring bookings, savings goals, contracts and a cash wallet.
- **Home and valuables** next to your investments.
- **Household sharing** with separate books per person.
- **Imports:** bank CSV and CAMT files, broker CSV files and a JSON template.
- **Connections:** eToro, Interactive Brokers, and watch-only Bitcoin BTC and Bitcoin XBT addresses.
- **Calculators** for FIRE, growth and loans.
- An optional AI assistant, a read-only connector for AI apps you approve, and two-step sign-in.
- Export or delete all your data from Settings.
- 11 languages.
