import type Stripe from "stripe";

/**
 * §19 UStG: prices are final amounts and Stripe Tax is off.
 * `unspecified` is Stripe's Price default when tax is not calculated.
 * `inclusive` and `exclusive` cannot be changed after they are set.
 */
export const SAAS_PRICE_TAX_BEHAVIOR = "unspecified" as const;

/** Stripe Tax stays off. Omitting this on an update would keep a previous on. */
export const STRIPE_AUTOMATIC_TAX_OFF = { enabled: false } as const;

/** Do not collect a VAT identification number. */
export const STRIPE_TAX_ID_COLLECTION_OFF = { enabled: false } as const;

/**
 * Subscription create/update: tax off, and drop any previously attached rates.
 * `""` is Stripe's clear value for `default_tax_rates`.
 */
export const STRIPE_SUBSCRIPTION_TAX_OFF = {
  automatic_tax: STRIPE_AUTOMATIC_TAX_OFF,
  default_tax_rates: "" as const,
};

/**
 * Checkout still collects a billing address. Stripe Tax and VAT-ID collection
 * stay off. `customer_update` is valid only when `customer` is already set.
 */
export function saasCheckoutTaxParams(): Pick<
  Stripe.Checkout.SessionCreateParams,
  | "automatic_tax"
  | "billing_address_collection"
  | "tax_id_collection"
  | "customer_update"
> {
  return {
    automatic_tax: STRIPE_AUTOMATIC_TAX_OFF,
    billing_address_collection: "required",
    tax_id_collection: STRIPE_TAX_ID_COLLECTION_OFF,
    customer_update: { address: "auto", name: "auto" },
  };
}
