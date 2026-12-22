import { describe, expect, it } from "vitest";

import {
  btcWatchAddressScanFailure,
  btcWatchBalanceFetchFailure,
  esploraTransportLogFields,
  isEsploraBalanceBusyError,
} from "./esplora-balance-busy-shared";

function namedError(name: string, message: string): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

describe("isEsploraBalanceBusyError", () => {
  it("treats abort, HTTP, and fetch-failed as busy", () => {
    expect(
      isEsploraBalanceBusyError(
        namedError("AbortError", "This operation was aborted"),
      ),
    ).toBe(true);
    expect(
      isEsploraBalanceBusyError(
        new DOMException("This operation was aborted", "AbortError"),
      ),
    ).toBe(true);
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_HTTP_429"))).toBe(true);
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_HTTP_503"))).toBe(true);
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_FETCH_FAILED"))).toBe(
      true,
    );
    expect(
      isEsploraBalanceBusyError(
        namedError("TimeoutError", "The operation was aborted due to timeout"),
      ),
    ).toBe(true);
    expect(isEsploraBalanceBusyError(new Error("upstream 503"))).toBe(true);
    expect(isEsploraBalanceBusyError(new TypeError("fetch failed"))).toBe(true);
    const reset = new TypeError("fetch failed");
    (reset as TypeError & { cause?: unknown }).cause = Object.assign(
      new Error("read ECONNRESET"),
      { code: "ECONNRESET" },
    );
    expect(isEsploraBalanceBusyError(reset)).toBe(true);
    const wrappedAbort = new TypeError("fetch failed");
    (wrappedAbort as TypeError & { cause?: unknown }).cause = namedError(
      "AbortError",
      "This operation was aborted",
    );
    expect(isEsploraBalanceBusyError(wrappedAbort)).toBe(true);
  });

  it("keeps malformed bodies and unrelated errors hard", () => {
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_JSON_INVALID"))).toBe(
      false,
    );
    expect(
      isEsploraBalanceBusyError(new Error("ESPLORA_RESPONSE_TOO_LARGE")),
    ).toBe(false);
    expect(
      isEsploraBalanceBusyError(new Error("ESPLORA_REDIRECT_BLOCKED")),
    ).toBe(false);
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_TIP_INVALID"))).toBe(
      false,
    );
    expect(isEsploraBalanceBusyError(new Error("nope"))).toBe(false);
    expect(isEsploraBalanceBusyError("ESPLORA_HTTP_429")).toBe(false);
    expect(isEsploraBalanceBusyError(null)).toBe(false);
    const hardWithBusyCause = new Error("ESPLORA_JSON_INVALID");
    (hardWithBusyCause as Error & { cause?: unknown }).cause = new TypeError(
      "fetch failed",
    );
    expect(isEsploraBalanceBusyError(hardWithBusyCause)).toBe(false);
  });

  it("treats 400 and 404 as a hard answer and keeps 5xx busy", () => {
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_HTTP_400"))).toBe(
      false,
    );
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_HTTP_404"))).toBe(
      false,
    );
    expect(isEsploraBalanceBusyError(new Error("ESPLORA_HTTP_500"))).toBe(true);
  });
});

describe("btcWatchBalanceFetchFailure", () => {
  const deadline = 10_000;

  it("keeps a Bitcoin balance walk partial when the indexer answer is hard", () => {
    expect(
      btcWatchBalanceFetchFailure(
        new Error("ESPLORA_HTTP_404"),
        1_000,
        deadline,
        "bitcoin",
      ),
    ).toBe("partial");
    expect(
      btcWatchBalanceFetchFailure(
        new Error("ESPLORA_JSON_INVALID"),
        1_000,
        deadline,
        "bitcoin",
      ),
    ).toBe("partial");
  });

  it("still fails a Bitcoin XBT balance walk on a hard body", () => {
    expect(
      btcWatchBalanceFetchFailure(
        new Error("ESPLORA_HTTP_404"),
        1_000,
        deadline,
        "xbt",
      ),
    ).toBe("hard");
    expect(
      btcWatchBalanceFetchFailure(
        new Error("ESPLORA_JSON_INVALID"),
        1_000,
        deadline,
        "xbt",
      ),
    ).toBe("hard");
  });

  it("checkpoints either chain when the host is busy or the tick is spent", () => {
    expect(
      btcWatchBalanceFetchFailure(
        new Error("ESPLORA_HTTP_429"),
        1_000,
        deadline,
        "xbt",
      ),
    ).toBe("partial");
    expect(
      btcWatchBalanceFetchFailure(
        new Error("ESPLORA_JSON_INVALID"),
        deadline,
        deadline,
        "xbt",
      ),
    ).toBe("partial");
  });
});

describe("btcWatchAddressScanFailure", () => {
  const deadline = 10_000;

  it("yields the tick on a transport error", () => {
    expect(
      btcWatchAddressScanFailure(
        new TypeError("fetch failed"),
        1,
        1_000,
        deadline,
      ),
    ).toBe("partial");
  });

  it("checkpoints once the tick budget is spent", () => {
    expect(
      btcWatchAddressScanFailure(
        new Error("ESPLORA_JSON_INVALID"),
        1,
        deadline,
        deadline,
      ),
    ).toBe("partial");
  });

  it("retries a hard body once, then fails the sync", () => {
    const err = new Error("ESPLORA_JSON_INVALID");
    expect(btcWatchAddressScanFailure(err, 1, 1_000, deadline)).toBe("retry");
    expect(btcWatchAddressScanFailure(err, 2, 1_000, deadline)).toBe("retry");
    expect(btcWatchAddressScanFailure(err, 3, 1_000, deadline)).toBe("hard");
  });

  it("retries a missing address, then fails the sync", () => {
    const err = new Error("ESPLORA_HTTP_404");
    expect(btcWatchAddressScanFailure(err, 1, 1_000, deadline)).toBe("retry");
    expect(btcWatchAddressScanFailure(err, 2, 1_000, deadline)).toBe("retry");
    expect(btcWatchAddressScanFailure(err, 3, 1_000, deadline)).toBe("hard");
    expect(
      btcWatchAddressScanFailure(
        new Error("ESPLORA_HTTP_500"),
        1,
        1_000,
        deadline,
      ),
    ).toBe("partial");
  });
});

describe("esploraTransportLogFields", () => {
  const SYNTHETIC_ADDRESS = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
  const SYNTHETIC_XPUB =
    "xpub6BosfCnifzxcFwrSzQiqu2DBVPabAtfaYh2mnS3pQ6qkF9zR5s5s5s5s5s5s5s5";

  it("keeps the cause code and drops the body", () => {
    const err = new TypeError("fetch failed");
    (err as TypeError & { cause?: unknown }).cause = Object.assign(
      new Error("secret-address-bc1qexample"),
      { code: "ECONNRESET" },
    );
    expect(esploraTransportLogFields(err)).toEqual({
      err: "fetch failed",
      errName: "TypeError",
      errCause: "ECONNRESET",
    });
  });

  it("logs the hostname and never an address, xpub, or URL", () => {
    const err = new Error("ESPLORA_HTTP_404") as Error & { host?: string };
    err.host = "xbt.westara.io";
    const fields = esploraTransportLogFields(err);
    expect(fields).toEqual({ err: "ESPLORA_HTTP_404", host: "xbt.westara.io" });
    expect(JSON.stringify(fields)).not.toMatch(/bc1|xpub|https?:|\//);

    const wrapped = Object.assign(new Error("INDEXER_UNRELIABLE"), {
      cause: err,
    });
    expect(esploraTransportLogFields(wrapped).host).toBe("xbt.westara.io");

    const bad = new Error("ESPLORA_HTTP_404") as Error & { host?: string };
    bad.host = `https://xbt.westara.io/api/address/${SYNTHETIC_ADDRESS}`;
    expect(esploraTransportLogFields(bad).host).toBeUndefined();
    expect(JSON.stringify(esploraTransportLogFields(bad))).not.toContain(
      SYNTHETIC_ADDRESS,
    );

    const asAddress = new Error("ESPLORA_HTTP_404") as Error & {
      host?: string;
    };
    asAddress.host = SYNTHETIC_ADDRESS;
    expect(esploraTransportLogFields(asAddress).host).toBeUndefined();

    const asXpub = new Error("ESPLORA_HTTP_404") as Error & { host?: string };
    asXpub.host = SYNTHETIC_XPUB;
    expect(esploraTransportLogFields(asXpub).host).toBeUndefined();
    expect(JSON.stringify(esploraTransportLogFields(asXpub))).not.toContain(
      SYNTHETIC_XPUB,
    );
  });
});
