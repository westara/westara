/** These checkout-route validation codes are emitted before provider side effects. */
const PRE_CHECKOUT_VALIDATION_CODES = new Set([
  "VALIDATION_ERROR",
  "WITHDRAWAL_CONSENT_REQUIRED",
]);

export function checkoutFailureAllowsRetry(input: {
  status: number;
  code?: string;
}): boolean {
  return (
    input.status === 400 && PRE_CHECKOUT_VALIDATION_CODES.has(input.code ?? "")
  );
}
