/** Shared billing domain error codes — no server-only / vendor deps. */

export class SubscriptionError extends Error {
  constructor(code: string) {
    super(code);
    this.name = "SubscriptionError";
  }
}
