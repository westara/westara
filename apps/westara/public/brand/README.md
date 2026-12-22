# Westara brand icons (runtime)

**Primaries:** Kakaobohne Dark Cacao `#2B1B10` · Warm Gold `#D4AF37`

| Need | Go here |
|------|---------|
| Live designer hub | Product app **`/ops/brand`** (Foundation · Logo · Favicons · UI icons · Posts · Reference docs) |
| X post template previews | `posts/` (placeholder renders for the Brand Lab Posts tab) |
| Full asset inventory | [`docs/brand/assets.md`](../../../../docs/brand/assets.md) |
| Cutover after glyph change | [`docs/brand/cutover.md`](../../../../docs/brand/cutover.md) |
| Brand index | [`docs/brand/README.md`](../../../../docs/brand/README.md) |
| Design masters (archive) | [`docs/brand/masters/`](../../../../docs/brand/masters/) |

This folder is **served** by the product app. Export scripts also write the marketing mirror.  
The browser tab icon is `public/favicon.png` (same bytes as marketing), not the plate files here.  
Code paths: `lib/captain/brand/captain-mark-tokens.ts`.

```bash
python3 scripts/export-pwa-icons.py
python3 scripts/export-solid-favicon.py
```
