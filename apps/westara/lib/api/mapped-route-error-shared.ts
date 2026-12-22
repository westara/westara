/**
 * Catalogued 503s are expected availability (paused, not configured, encryption).
 * Unknown 5xx still go to Sentry via mapApiError.
 */

export function shouldSentryMappedFailure(status: number): boolean {
  return status >= 500 && status !== 503;
}
