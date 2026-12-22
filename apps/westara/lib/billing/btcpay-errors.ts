/** BTCPay activation / verify errors — retryable vs permanent for webhooks. */

export class BtcpayActivateError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "BtcpayActivateError";
  }
}

export function isBtcpayActivateRetryable(error: unknown): boolean {
  return error instanceof BtcpayActivateError && error.retryable;
}
