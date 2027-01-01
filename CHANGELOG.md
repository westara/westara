# Changelog

All notable user-visible and self-hosting changes to Westara are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions look like `X.Y.Z`.

Westara Cloud and self-hosted installs run the same release. Entries that apply to one of them say so.

## Unreleased

Changes since the public 1.1.27 release, plus the 1.1.27 changes that were not listed here before. The latest changes come first in each list.

### Added

- **Passkeys:** when a change to how you sign in needs a recent sign-in, you can confirm with your passkey ("Is it you?") instead of signing out and signing in again. This applies to adding or removing a passkey, setting a first password, changing the sign-in email on an account without a password, and connecting Google or Apple. Without a passkey, "sign in again" stays as before.
- **Westara Cloud:** choosing "no AI" during onboarding or in Settings stops every automatic AI call, including category suggestions for bank imports and receipts, account mapping suggestions and the daily watch list summary.
- **Self-hosting:** optional company logos from Logo.dev. They are off by default and need your own Logo.dev keys. When they are on, company names and tickers are sent to Logo.dev (USA).
- **Self-hosting:** the Docker guide now has steps to restore a database backup into the Docker stack.
- **Passkeys:** sign in with Face ID, Touch ID, a fingerprint or your device PIN, and add or remove passkeys in Settings. Passkeys need HTTPS, or localhost. A confirmed change of the account email keeps saved passkeys.
- **Security:** new passwords are checked against Have I Been Pwned when you sign up, set or change a password. Only the first 5 characters of the password's SHA-1 hash leave the server. If the service cannot be reached, the password is accepted. Set `HIBP_BREACH_CHECK=off` to turn the check off.
- **Self-hosting:** a self-hosted install can point the Bitcoin explorer address (`BTC_ESPLORA_URL`, or the address set for one wallet) at an explorer on your own network or Start9 server, over http or https.
- **Self-hosting:** `BTC_ESPLORA_NO_PUBLIC_FALLBACK=true` keeps Bitcoin BTC and Bitcoin XBT lookups on the explorer you configured. If it is down, lookups are not sent to the public explorers.
- **Self-hosting:** the prebuilt image `ghcr.io/westara/westara` is public for `linux/amd64` and `linux/arm64`, with a tag for each release and `latest`. The root `compose.yaml` pulls it, so you no longer need to build the image yourself.
- **Dashboards:** empty Wealth and Household dashboards keep their layout and show preview cards of what will appear. On Wealth, the setup asks for your first balance directly on the page.
- **Dashboards:** the wealth card shows today's change and its main drivers.
- **Dashboards:** 30 days after you typed a balance, Wealth asks whether it still holds.
- **Contracts:** when the same payee charges a new price, the contract is updated and marked instead of added a second time. Contracts can show "Looks quarterly" or "No debit since".
- **Budget:** a new Personal Care category, and new symbols for categories.
- **Reports:** redesigned PDF reports with a short summary in plain language, key figures, and charts that stay readable in black and white. Fonts for Greek, Cyrillic and Polish are embedded. The Reports page lists every report for your current view.
- **Themes:** a new colour palette, Salbei.
- **Westara Cloud:** new people sign up on one card and then answer up to four short questions, each of which can be skipped. Self-hosted installs are unchanged: they stay single-household and admin-created.

### Changed

- **Sachwerte** (home, property, vehicles and valuables) belong to the Solo and Family plans and the trial, and are on by default there. On the Free plan they are hidden and not counted in your wealth total. Your entries are kept, stay in your data export, and come back if you upgrade. A new Sachwert is not counted in the total unless you choose to include it.
- Self-hosted installs: Sachwerte are currently hidden and not counted in your net worth. Existing entries stay saved and can still be exported.
- Sachwerte shows in the sidebar in every focus, household focus included, whenever the module is on.
- From this version, your own server has no built-in AI, not even with your own AI key. An `XAI_API_KEY` set earlier, or a saved own key, is no longer used. The AI assistant, automatic AI suggestions and the AI buttons are hidden, and a short notice explains this. If the operator turns on the MCP connector, you can connect your own AI client there (read-only).
- The sign-in screens show one main action first: your email and one button. Other ways to sign in follow below.
- The PDF download on the Overview, Budget, Budget actuals and Holdings pages moved from the page header into that page's menu (⋮).
- Undo messages and other short notices appear at the top of the screen instead of the bottom.
- Budget categories use a new set of 12 colours, and income categories have their own tint.
- The budget year view has a switch between 3 months and the full year, and can open full screen.
- Form sheets for bookings, rules, accounts and holdings have a new layout.
- Onboarding: the focus option "Bitcoin" is now "Bitcoin BTC". The last step shows a disabled Open Banking preview.
- The app footer on public pages shows X and Instagram.
- The colour palettes Kakaobohne and Blau are now called Chocolate and Deep Ocean. Your saved choice stays the same, and no colours changed. Espresso stays the default.
- Screens are clearer: switches share one style, gains, losses and the focus ring have clearer contrast, and the Help home starts with five starter guides.
- Wallet opening balances and typed wallet movements are edited on the cash page only.
- The year-end PDF no longer counts a tax refund into the total.
- Self-hosted installs: budget plan notes you write are stored encrypted. Notes saved earlier in plain text still open as before.
- Self-hosted installs: a sign-in from a new device no longer logs an error when no mail provider is configured.

### Fixed

- The household link was missing from the profile menu for household owners.
- Westara Cloud: the email code screen during sign-up no longer jumps to the sign-in page.
- On phones, the "coming soon" badge on the Open Banking preview covered its title.
- Undo messages no longer cover the banners above the app header or the grab handle of an open sheet on phones.
- A split booking kept its parts out of the list until the next reload.
- The statement difference stayed visible after the balance was correct. It now follows the current balance, names each account with a difference, and says whether Westara shows more or less than the bank.
- The monthly balance check read a balance in another currency as euros.
- Bank linking recognises an account you typed in yourself, so the same money is not counted twice.
- On phones, the budget category list put a button inside a button, which broke the page.
- Sign-in pages could flash black, and an address submitted before the page was ready was lost.
- The index comparison in Reports did not say when ETF prices were old.
- The self-hosted support settings page did not load on a server without billing configured.

### Security

- Next.js is updated to 16.5.3, which fixes published security advisories.
- Westara Cloud: a confirmed change of the account email keeps linked Google and Apple sign-in.

### In 1.1.27 (public release, 2026-12-25)

- **Self-hosting:** a self-hosted install has no public sign-up. `/sign-up`, `/setup` and email invites are not available, and sign-in uses email and password.
- **Self-hosting:** self-hosted installs send no email.
- **Self-hosting:** two admin commands on the server. `add-household-member` adds a login to the household, and `disable-account` turns a login off without deleting its data, and can turn it back on. The first account is still created with `create-sovereign-admin`.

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
