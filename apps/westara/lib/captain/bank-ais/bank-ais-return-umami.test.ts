import { afterEach, describe, expect, it, vi } from "vitest";

import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import {
  bankAisReturnIsConnected,
  parseBankAisReturnQuery,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";

/** Same decision as the BankAisHost return effect. */
function handleReturn(query: string): void {
  const parsed = parseBankAisReturnQuery(new URLSearchParams(query));
  if (parsed && bankAisReturnIsConnected(parsed.outcome)) {
    trackUmamiEvent(UMAMI_EVENTS.bankConnect);
  }
}

describe("bank-connect Umami event", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["bankais=ok", "bankais=linked"])(
    "sends `bank-connect` once, name only, on %s",
    (query) => {
      const umami = { track: vi.fn() };
      vi.stubGlobal("window", { umami });
      handleReturn(query);
      expect(umami.track).toHaveBeenCalledTimes(1);
      expect(umami.track.mock.calls[0]).toEqual(["bank-connect"]);
    },
  );

  it.each(["bankais=pending", "bankais=error", "bankais=signin", ""])(
    "sends nothing on %s",
    (query) => {
      const umami = { track: vi.fn() };
      vi.stubGlobal("window", { umami });
      handleReturn(query);
      expect(umami.track).not.toHaveBeenCalled();
    },
  );

  it("does nothing without Umami", () => {
    vi.stubGlobal("window", {});
    expect(() => handleReturn("bankais=ok")).not.toThrow();
  });
});
