import { describe, expect, it } from "vitest";

import {
  merchantLogoAliasAddIssue,
  merchantLogoAliasPhrase,
  merchantLogoDevSearchUrl,
  merchantLogoExtraPinPhrase,
  merchantLogoLabelText,
  merchantLogoNameAnswer,
  merchantLogoPhraseFromDomain,
  merchantLogoPinDomain,
  merchantLogoSearchPinPhrase,
  sortMerchantLogoQueue,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";

describe("merchantLogoLabelText", () => {
  it("keeps a cleaned company token", () => {
    expect(merchantLogoLabelText("  Dekra  ")).toBe("dekra");
    expect(merchantLogoLabelText("world vision")).toBe("world vision");
    expect(merchantLogoLabelText("tegut.de")).toBe("tegut.de");
    expect(merchantLogoLabelText("t-online.de")).toBe("t-online.de");
  });

  it("drops a booking line", () => {
    expect(merchantLogoLabelText("DE89 3704 0044 0532 0130 00")).toBeNull();
    expect(merchantLogoLabelText("shop/frankfurt")).toBeNull();
    expect(merchantLogoLabelText("a")).toBeNull();
  });
});

describe("merchantLogoPinDomain", () => {
  it("accepts a host and strips a scheme", () => {
    expect(merchantLogoPinDomain("Dekra.de")).toBe("dekra.de");
    expect(merchantLogoPinDomain("https://www.tegut.de/filiale")).toBe(
      "tegut.de",
    );
  });

  it("rejects a sentence", () => {
    expect(merchantLogoPinDomain("not a domain")).toBeNull();
  });
});

describe("merchantLogoAliasPhrase", () => {
  it("keeps a shop word and rejects a domain", () => {
    expect(merchantLogoAliasPhrase("AMZN")).toBe("amzn");
    expect(merchantLogoAliasPhrase("dm fil")).toBe("dm fil");
    expect(merchantLogoAliasPhrase("amazon.de")).toBeNull();
    expect(merchantLogoAliasPhrase("")).toBeNull();
  });
});

describe("merchantLogoPhraseFromDomain", () => {
  it("uses the first host label as the pin name", () => {
    expect(merchantLogoPhraseFromDomain("liferant.de")).toBe("liferant");
    expect(merchantLogoPhraseFromDomain("https://www.Liferant.de/shop")).toBe(
      "liferant",
    );
  });

  it("rejects a sentence and a one-letter label", () => {
    expect(merchantLogoPhraseFromDomain("not a domain")).toBeNull();
    expect(merchantLogoPhraseFromDomain("a.de")).toBeNull();
  });
});

describe("merchantLogoExtraPinPhrase", () => {
  it("keeps a different shop name and drops the host label", () => {
    expect(merchantLogoExtraPinPhrase("amzn", "amazon.de")).toBe("amzn");
    expect(merchantLogoExtraPinPhrase("norma", "norma.de")).toBeNull();
    expect(merchantLogoExtraPinPhrase("amazon.de", "amazon.de")).toBeNull();
    expect(merchantLogoExtraPinPhrase(null, "amazon.de")).toBeNull();
  });
});

describe("merchantLogoSearchPinPhrase", () => {
  it("keeps one shop word and drops a search sentence", () => {
    expect(merchantLogoSearchPinPhrase("amzn")).toBe("amzn");
    expect(merchantLogoSearchPinPhrase("cinema arthouse kino")).toBeNull();
    expect(merchantLogoSearchPinPhrase("dm.de")).toBeNull();
  });
});

describe("merchantLogoAliasAddIssue", () => {
  const rows = [
    {
      label: "amzn",
      domain: "amazon.de",
      verdict: "pinned" as const,
    },
    {
      label: "weg",
      domain: "weg.net",
      verdict: "rejected" as const,
    },
  ];

  it("says what is wrong before the add is sent", () => {
    expect(merchantLogoAliasAddIssue("", "", rows)).toBeNull();
    expect(merchantLogoAliasAddIssue("amzn", "", rows)).toBeNull();
    expect(merchantLogoAliasAddIssue("dm.de", "dm.de", rows)).toEqual({
      field: "phrase",
      message: "That is a domain. Pin it above.",
    });
    expect(merchantLogoAliasAddIssue("shop 12345", "dm.de", rows)).toEqual({
      field: "phrase",
      message: "Use a shop name, not a booking line.",
    });
    expect(merchantLogoAliasAddIssue("rewe", "rewe", rows)).toEqual({
      field: "domain",
      message: "Enter a domain such as amazon.de.",
    });
    expect(merchantLogoAliasAddIssue("amazon", "amazon.de", rows)).toEqual({
      field: "phrase",
      message: "That name is already the site name.",
    });
    expect(merchantLogoAliasAddIssue("amzn", "amazon.com", rows)).toEqual({
      field: "form",
      message: "That name is already pinned to amazon.de.",
    });
    expect(merchantLogoAliasAddIssue("amzn", "amazon.de", rows)).toEqual({
      field: "form",
      message: "That name is already on this domain.",
    });
    expect(merchantLogoAliasAddIssue("weg", "weg.net", rows)).toEqual({
      field: "form",
      message: "That name was rejected.",
    });
    expect(merchantLogoAliasAddIssue("bolt", "bolt.eu", rows)).toEqual({
      field: "phrase",
      message: "That name is already the site name.",
    });
    expect(merchantLogoAliasAddIssue("ride", "bolt.eu", rows)).toEqual({
      field: "domain",
      message: "Pin that domain first. This does not search.",
    });
    expect(merchantLogoAliasAddIssue("ride", "bolt.eu", rows, false)).toBe(
      null,
    );
    expect(merchantLogoAliasAddIssue("weg", "wegow.com", rows, false)).toEqual({
      field: "form",
      message: "That name was rejected.",
    });
  });
});

describe("merchantLogoDevSearchUrl", () => {
  it("opens Logo.dev on the domain when one is typed", () => {
    expect(
      merchantLogoDevSearchUrl({ label: "tegut", domain: "Tegut.de" }),
    ).toEqual({
      href: "https://www.logo.dev/search?q=tegut.de",
      query: "tegut.de",
      kind: "domain",
    });
  });

  it("drops a scheme and a path before the query", () => {
    expect(
      merchantLogoDevSearchUrl({
        label: "tegut",
        domain: "https://www.tegut.de/filiale?x=1",
      })?.href,
    ).toBe("https://www.logo.dev/search?q=tegut.de");
  });

  it("searches the cleaned name when the domain is empty", () => {
    expect(
      merchantLogoDevSearchUrl({ label: "world vision", domain: null }),
    ).toEqual({
      href: "https://www.logo.dev/search?q=world+vision",
      query: "world vision",
      kind: "name",
    });
  });

  it("sends nothing for a booking line", () => {
    expect(
      merchantLogoDevSearchUrl({
        label: "DE89 3704 0044 0532 0130 00",
        domain: "not a domain",
      }),
    ).toBeNull();
  });
});

describe("merchantLogoNameAnswer", () => {
  it("serves a pin and hides a reject without asking Logo.dev again", () => {
    expect(
      merchantLogoNameAnswer({
        verdict: "pinned",
        domain: "dekra.de",
        status: "ready",
        fresh: false,
      }),
    ).toEqual({ serve: "dekra.de", fetch: false });
    expect(
      merchantLogoNameAnswer({
        verdict: "rejected",
        domain: "example.com",
        status: "ready",
        fresh: true,
      }),
    ).toEqual({ serve: null, fetch: false });
  });

  it("refetches an open row only after it goes stale", () => {
    expect(
      merchantLogoNameAnswer({
        verdict: "open",
        domain: "tegut.de",
        status: "ready",
        fresh: true,
      }),
    ).toEqual({ serve: "tegut.de", fetch: false });
    expect(
      merchantLogoNameAnswer({
        verdict: "open",
        domain: null,
        status: "missing",
        fresh: false,
      }),
    ).toEqual({ serve: null, fetch: true });
  });
});

describe("sortMerchantLogoQueue", () => {
  it("puts the most-asked label first", () => {
    const rows = sortMerchantLogoQueue([
      {
        labelHash: "a".repeat(64),
        label: "billa",
        domain: "billa.at",
        status: "ready",
        verdict: "open",
        hitCount: 2,
        category: null,
      },
      {
        labelHash: "b".repeat(64),
        label: "dekra",
        domain: "dekra.de",
        status: "ready",
        verdict: "open",
        hitCount: 9,
        category: null,
      },
    ]);
    expect(rows.map((row) => row.label)).toEqual(["dekra", "billa"]);
  });
});
