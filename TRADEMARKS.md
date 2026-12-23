# Trademark policy

The Westara code is open source under the [AGPL-3.0](LICENSE). The Westara name and logo are not. This page explains the difference.

The Westara name and logo belong to Westara GbR. As allowed by section 7(e) of the AGPL-3.0, the license does not grant any right to use these trade names, trademarks or service marks. This is an additional term under section 7 and applies to every copy of the code.

## What this covers

- the name "Westara"
- the Westara logo and anchor mark
- the brand assets in `apps/westara/public/brand/` and the brand definitions in `packages/brand-shared/`

The AGPL lets you use, change and share the code. It does not give you the right to use these marks.

## You may

- run unmodified Westara for yourself, your family or your organisation, and call it Westara
- say your project is "based on Westara" or "a fork of Westara"
- refer to Westara by name in articles, talks, reviews and tutorials
- link to this repository or westara.io

## You may not, without written permission

- offer a modified version, or a hosted service, under the Westara name or logo
- use a name, logo or domain that could be confused with Westara
- suggest that the Westara project endorses or supports your product
- sell merchandise with the Westara marks

## Rebranding a fork

If you distribute a modified version, replace the name and logo first:

1. Change the name, colours and logo definitions in `packages/brand-shared/`.
2. Replace the files in `apps/westara/public/brand/`.
3. Replace "Westara" in the translation files under `apps/westara/lib/i18n/namespace-snippets/`, then run `pnpm exec tsx scripts/merge-i18n-namespaces.mts`.

## Questions

Unsure whether your use is fine? Ask at **support@westara.io**.
