/**
 * BTCPay capability barrel — prefer importing from specific modules.
 * Kept for stable import paths used by routes and tests.
 */
export {
  activateSubscriptionFromBtcpayInvoice,
  markBtcpayInvoiceFailed,
  markBtcpayInvoiceProcessing,
} from "@/lib/billing/btcpay-activate";
export {
  type BtcpayCheckoutResult,
  createBtcpayRenewalInvoiceForHousehold,
  createBtcpaySubscriptionCheckout,
  markBtcpayRenewalEmailSent,
} from "@/lib/billing/btcpay-checkout";
export {
  buildPaymentRailFlags,
  findLatestOpenBtcpayInvoiceId,
  getBtcpayCheckoutPaymentView,
  getBtcpayInvoicePublicStatus,
  paymentMethodFromBilling,
} from "@/lib/billing/btcpay-status";
export { householdHasActivePaidSubscription } from "@/lib/billing/load-saas-billing-row";
