/** Re-export shim — source of truth: @captain/billing-shared */

export * from "@captain/billing-shared/gtm-shared";

// Explicit named re-exports so Turbopack always binds fresh package exports
// (avoids `export *` + dynamic-import interop where new symbols are undefined).
export {
  DEFAULT_OFFER_SEED,
  defaultCatalogDisplayPrice,
  resolvePublicPriceLabel,
} from "@captain/billing-shared/gtm-shared";
