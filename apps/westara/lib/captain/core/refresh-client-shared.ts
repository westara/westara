/** Serialize client refresh work; skip stale responses; coalesce rapid re-entry. */

export function createRefreshSequencer() {
  let latestRequest = 0;
  let inflight: Promise<void> | null = null;

  return {
    isLatest(requestId: number): boolean {
      return requestId === latestRequest;
    },

    async run(task: (requestId: number) => Promise<void>): Promise<void> {
      const requestId = ++latestRequest;

      if (inflight) {
        await inflight.catch(() => {});
        if (requestId !== latestRequest) return;
      }

      const promise = task(requestId).finally(() => {
        if (inflight === promise) inflight = null;
      });
      inflight = promise;
      return promise;
    },
  };
}
