/**
 * Attach a handler so a sibling failure cannot leave this rejection unhandled.
 * The same promise still rejects for Promise.all and for the caller's await.
 */
export function observeBranch<T>(promise: Promise<T>): Promise<T> {
  void promise.catch(() => {});
  return promise;
}
