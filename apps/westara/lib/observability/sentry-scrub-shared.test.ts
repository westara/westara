import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import { buildSentryInitOptions } from "./sentry-init-shared";
import {
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentrySpan,
  scrubSentryText,
  scrubSentryUrl,
} from "./sentry-scrub-shared";

describe("scrubSentryUrl", () => {
  it("redacts sensitive query values and drops the fragment", () => {
    const out = scrubSentryUrl(
      "https://app.westara.com/verify?token=abc123&email=a%40b.com&code=999&callbackUrl=%2Fbridge&tab=cash#frag",
    );
    expect(out).toBe(
      "https://app.westara.com/verify?token=[redacted]&email=[redacted]&code=[redacted]&callbackUrl=[redacted]&tab=cash",
    );
  });

  it("scrubs free text in paths", () => {
    expect(scrubSentryUrl("/invite/captain@example.com")).toBe(
      "/invite/c***@example.com",
    );
  });
});

describe("scrubSentryBreadcrumb", () => {
  it("scrubs fetch url, navigation from/to and message", () => {
    const fetchCrumb = scrubSentryBreadcrumb({
      category: "fetch",
      data: { url: "/api/auth/callback?code=xyz&state=s", method: "GET" },
    });
    expect((fetchCrumb.data as { url: string }).url).toBe(
      "/api/auth/callback?code=[redacted]&state=[redacted]",
    );
    expect((fetchCrumb.data as { method: string }).method).toBe("GET");

    const nav = scrubSentryBreadcrumb({
      category: "navigation",
      message: "to captain@example.com",
      data: { from: "/login?email=x%40y.com", to: "/bridge?token=t" },
    });
    expect(nav.message).toBe("to c***@example.com");
    expect(nav.data).toEqual({
      from: "/login?email=[redacted]",
      to: "/bridge?token=[redacted]",
    });
  });
});

const TV_TOKEN = "Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWo";
const TV_PATH = `/api/webhooks/tradingview/${TV_TOKEN}`;

describe("TradingView webhook token path", () => {
  it("has a 43 character fixture token", () => {
    expect(TV_TOKEN).toHaveLength(43);
  });

  it("scrubs the path token in text and urls, keeps the route pattern", () => {
    expect(scrubSentryText(`POST ${TV_PATH} 500`)).toBe(
      "POST /api/webhooks/tradingview/[redacted] 500",
    );
    expect(scrubSentryUrl(`https://app.westara.io${TV_PATH}?x=1`)).toBe(
      "https://app.westara.io/api/webhooks/tradingview/[redacted]?x=1",
    );
    expect(scrubSentryText("POST /api/webhooks/tradingview/[token]")).toBe(
      "POST /api/webhooks/tradingview/[token]",
    );
  });

  it("scrubs a bare token-shaped path segment anywhere", () => {
    expect(scrubSentryText(`GET /hook/${TV_TOKEN}/x`)).toBe(
      "GET /hook/[redacted]/x",
    );
    expect(scrubSentryText("GET /api/tradingview/signals")).toBe(
      "GET /api/tradingview/signals",
    );
  });

  it("scrubs every place a Sentry event can carry the request path", () => {
    const event = scrubSentryEvent({
      transaction: `POST ${TV_PATH}`,
      message: `failed ${TV_PATH}`,
      request: { url: `https://app.westara.io${TV_PATH}` },
      tags: { url: `https://app.westara.io${TV_PATH}`, route: TV_PATH },
      exception: { values: [{ type: "Error", value: `bad ${TV_PATH}` }] },
      breadcrumbs: {
        values: [{ category: "http", data: { url: TV_PATH } }],
      },
      contexts: {
        trace: {
          trace_id: "t",
          data: { "url.path": TV_PATH, "http.target": TV_PATH },
        },
      },
    });
    expect(JSON.stringify(event)).not.toContain(TV_TOKEN);
    expect(event.contexts.trace.data["url.path"]).toBe(
      "/api/webhooks/tradingview/[redacted]",
    );
    expect(event.contexts.trace.trace_id).toBe("t");
  });

  it("scrubs span names and attributes", () => {
    const span = scrubSentrySpan({
      name: `POST ${TV_PATH}`,
      attributes: {
        "url.path": TV_PATH,
        "url.full": `https://app.westara.io${TV_PATH}`,
        "http.target": TV_PATH,
        "http.route": "/api/webhooks/tradingview/[token]",
      },
    });
    expect(JSON.stringify(span)).not.toContain(TV_TOKEN);
    expect(span.attributes["http.route"]).toBe(
      "/api/webhooks/tradingview/[token]",
    );
  });
});

describe("buildSentryInitOptions hooks", () => {
  it("ignores a destination stream that closed early", () => {
    const prev = process.env.SENTRY_DSN;
    process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    try {
      const options = buildSentryInitOptions();
      if (!options) throw new Error("expected options");
      const ignored = options.ignoreErrors.some((pattern) =>
        pattern instanceof RegExp
          ? pattern.test("The destination stream closed early")
          : "The destination stream closed early".includes(pattern),
      );
      expect(ignored).toBe(true);
      const manifest = options.ignoreErrors.some((pattern) =>
        pattern instanceof RegExp
          ? pattern.test(
              "Could not find the module client reference manifest for route /bridge",
            )
          : false,
      );
      expect(manifest).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = prev;
    }
  });

  it("re-tags localhost events as development and scrubs them", () => {
    const prev = process.env.SENTRY_DSN;
    process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    try {
      const options = buildSentryInitOptions();
      if (!options) throw new Error("expected options");
      const local = {
        environment: "production",
        request: { url: `http://localhost:3003${TV_PATH}?token=abc` },
      };
      for (const hook of [options.beforeSend, options.beforeSendTransaction]) {
        const out = hook(local) as {
          environment: string;
          request: { url: string };
        };
        expect(out.environment).toBe("development");
        expect(out.request.url).toBe(
          "http://localhost:3003/api/webhooks/tradingview/[redacted]?token=[redacted]",
        );
      }
      const live = options.beforeSend({
        environment: "production",
        request: { url: "https://app.westara.io/bridge" },
      }) as { environment: string };
      expect(live.environment).toBe("production");
    } finally {
      if (prev === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = prev;
    }
  });

  it("puts the commit sha on every event as a git_sha tag", () => {
    const prevDsn = process.env.SENTRY_DSN;
    const prevSha = process.env.VERCEL_GIT_COMMIT_SHA;
    process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    process.env.VERCEL_GIT_COMMIT_SHA =
      "BB89E3217EE4647F35A2061303A8BD2E096FE377";
    try {
      const options = buildSentryInitOptions();
      if (!options) throw new Error("expected options");
      expect(options.dist).toBe("bb89e3217ee4647f35a2061303a8bd2e096fe377");
      expect(options.initialScope.tags).toEqual({
        git_sha: "bb89e3217ee4647f35a2061303a8bd2e096fe377",
      });
    } finally {
      if (prevDsn === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = prevDsn;
      if (prevSha === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
      else process.env.VERCEL_GIT_COMMIT_SHA = prevSha;
    }
  });

  it("scrubs transactions and breadcrumbs", () => {
    const prev = process.env.SENTRY_DSN;
    process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    try {
      const options = buildSentryInitOptions();
      if (!options) throw new Error("expected options");
      expect(options.release).toBe(WESTARA_PRODUCT_VERSION);
      expect(options.sendDefaultPii).toBe(false);
      expect(options.includeLocalVariables).toBe(false);
      expect(options.traceLifecycle).toBe("stream");
      expect(options.dataCollection.userInfo).toBe(false);
      expect(options.dataCollection.cookies).toBe(false);
      expect(options.dataCollection.httpBodies).toEqual([]);
      expect(options.dataCollection.databaseQueryData).toBe(false);
      expect(options.dataCollection.queues).toBe(false);
      expect(options.dataCollection.genAI).toEqual({
        inputs: false,
        outputs: false,
      });
      expect(options.dataCollection.mcp).toEqual({
        inputs: false,
        outputs: false,
      });
      expect(options.dataCollection.graphQL).toEqual({
        document: false,
        variables: false,
      });
      expect(options.dataCollection.stackFrameVariables).toBe(false);
      expect(options.dataCollection.urlQueryParams).toEqual({
        deny: expect.arrayContaining(["email", "iban"]),
      });
      expect(options).not.toHaveProperty("replaysSessionSampleRate");
      expect(options).not.toHaveProperty("replaysOnErrorSampleRate");
      const tx = options.beforeSendTransaction({
        transaction: "/verify?token=abc",
        request: { url: "https://x.test/verify?token=abc" },
      }) as { transaction: string; request: { url: string } };
      expect(tx.transaction).toBe("/verify?token=[redacted]");
      expect(tx.request.url).toBe("https://x.test/verify?token=[redacted]");
      const crumb = options.beforeBreadcrumb({
        category: "xhr",
        data: { url: "/api/x?email=a%40b.com" },
      }) as { data: { url: string } };
      expect(crumb.data.url).toBe("/api/x?email=[redacted]");
      const span = options.beforeSendSpan({
        name: "GET /verify",
        is_segment: true,
        attributes: {
          "url.full": "https://app.test/reset?token=secret1&lang=de",
          "client.address": "1.2.3.4",
          "db.query.text": "select captain@example.com",
          "http.request.method": "GET",
          "sentry.op": "http.server",
        },
      }) as {
        name: string;
        attributes: Record<string, string>;
      };
      expect(span.name).toBe("GET /verify");
      expect(span.attributes["url.full"]).toBe(
        "https://app.test/reset?token=[redacted]&lang=de",
      );
      expect(span.attributes["client.address"]).toBe("[redacted]");
      expect(span.attributes["db.query.text"]).toBe("select c***@example.com");
      expect(span.attributes["http.request.method"]).toBe("GET");
      expect(span.attributes["sentry.op"]).toBe("http.server");
    } finally {
      if (prev === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = prev;
    }
  });
});

describe("scrubSentrySpan", () => {
  it("redacts IP attributes and query secrets without dropping the span", () => {
    const span = scrubSentrySpan({
      name: "fail for captain@example.com",
      attributes: {
        "user.ip_address": "8.8.8.8",
        "gen_ai.prompt": "secret prompt",
      },
    });
    expect(span.name).toBe("fail for c***@example.com");
    expect(span.attributes?.["user.ip_address"]).toBe("[redacted]");
    expect(span.attributes?.["gen_ai.prompt"]).toBe("[redacted]");
  });

  it("redacts query secrets in the span name", () => {
    const span = scrubSentrySpan({
      name: "GET /api/x?token=secret&iban=DE89370400440532013000&lang=de",
      description: "GET /api/x?email=captain%40example.com",
    });
    expect(span.name).toBe(
      "GET /api/x?token=[redacted]&iban=[redacted]&lang=de",
    );
    expect(span.name).not.toContain("DE89370400440532013000");
    expect(span.description).toBe("GET /api/x?email=[redacted]");
  });

  it("redacts a bare url.query that has no question mark", () => {
    const span = scrubSentrySpan({
      attributes: {
        "url.query": "token=abc&code=999",
      },
    });
    expect(span.attributes?.["url.query"]).toBe(
      "token=[redacted]&code=[redacted]",
    );
    expect(span.attributes?.["url.query"]).not.toContain("abc");
    expect(span.attributes?.["url.query"]).not.toContain("999");
  });
});

describe("scrubSentryText", () => {
  it("masks emails in free text", () => {
    expect(scrubSentryText("fail for captain@example.com")).toBe(
      "fail for c***@example.com",
    );
  });

  it("redacts postgres credentials", () => {
    const out = scrubSentryText(
      "connect postgresql://owner:s3cret@ep-x.neon.tech/db",
    );
    expect(out).toContain("postgresql://owner:[redacted]@");
    expect(out).not.toContain("s3cret");
  });

  it("redacts bearer tokens", () => {
    expect(scrubSentryText("Bearer abc.def.ghi")).toBe("Bearer [redacted]");
  });
});

describe("scrubSentryEvent", () => {
  it("scrubs exception values and drops user email", () => {
    const event = scrubSentryEvent({
      message: "user captain@example.com failed",
      exception: {
        values: [{ type: "Error", value: "db postgresql://u:p@h/db" }],
      },
      user: {
        id: "user-1",
        email: "captain@example.com",
        ip_address: "1.2.3.4",
      },
      request: {
        headers: {
          authorization: "Bearer secret",
          "x-forwarded-for": "1.2.3.4",
          via: "1.1 proxy",
          "content-type": "application/json",
        },
        cookies: { a: "b" },
        env: { REMOTE_ADDR: "1.2.3.4" },
      },
      extra: { token: "x", route: "billing.webhook" },
    });

    expect(event.message).toContain("c***@example.com");
    expect(event.exception?.values?.[0]?.value).toContain("[redacted]");
    expect(event.user).toEqual({ id: "user-1" });
    expect(event.request?.headers?.authorization).toBe("[redacted]");
    expect(event.request?.headers?.["x-forwarded-for"]).toBe("[redacted]");
    expect(event.request?.headers?.via).toBe("[redacted]");
    expect(event.request?.headers?.["content-type"]).toBe("application/json");
    expect(event.request?.cookies).toBeUndefined();
    expect(event.request).not.toHaveProperty("env");
    expect(event.extra?.token).toBe("[redacted]");
    expect(event.extra?.route).toBe("billing.webhook");
  });

  it("scrubs request url, query_string, tags and drops request body", () => {
    const event = scrubSentryEvent({
      request: {
        url: "https://app.test/reset?token=secret1&lang=de",
        query_string: "token=secret1&lang=de",
        data: { password: "hunter2" },
      },
      tags: { url: "/x?code=1", note: "mail captain@example.com", n: 3 },
    });
    expect(event.request?.url).toBe(
      "https://app.test/reset?token=[redacted]&lang=de",
    );
    expect(event.request?.query_string).toBe("token=[redacted]&lang=de");
    expect(event.request).not.toHaveProperty("data");
    expect(event.tags).toEqual({
      url: "/x?code=[redacted]",
      note: "mail c***@example.com",
      n: 3,
    });
  });

  it("scrubs object-shaped query_string", () => {
    const event = scrubSentryEvent({
      request: { query_string: { email: "a@b.com", page: "2" } },
    });
    expect(event.request?.query_string).toEqual({
      email: "[redacted]",
      page: "2",
    });
  });

  it("redacts Apple private_key and apple_private extras", () => {
    const event = scrubSentryEvent({
      extra: {
        private_key: "-----BEGIN PRIVATE KEY-----",
        apple_private: "p8-bytes",
        route: "auth.apple",
      },
    });
    expect(event.extra?.private_key).toBe("[redacted]");
    expect(event.extra?.apple_private).toBe("[redacted]");
    expect(event.extra?.route).toBe("auth.apple");
  });

  it("redacts a wrong-checksum IBAN (Sentry never weaker)", () => {
    const event = scrubSentryEvent({
      message: "sync failed for DE00123456789012345678",
    });
    expect(event.message).toBe("sync failed for [account]");
  });

  it("redacts IBAN-like tokens and nested booking keys in extra", () => {
    const compact = "DE89370400440532013000";
    const event = scrubSentryEvent({
      message: `sync failed for ${compact}`,
      exception: {
        values: [{ type: "Error", value: `finAPI ${compact}` }],
      },
      extra: {
        route: "bank.ais.sync",
        statement: { iban: compact, ibanLast4: "3000", payee: "REWE" },
      },
      breadcrumbs: {
        values: [
          {
            message: `booking ${compact}`,
            data: { remittance: "Miete" },
          },
        ],
      },
    });

    expect(event.message).not.toMatch(/DE89/i);
    expect(event.message).toContain("[account]");
    expect(event.exception?.values?.[0]?.value).toBe("finAPI [account]");
    expect(event.extra?.route).toBe("bank.ais.sync");
    expect(
      (event.extra?.statement as { iban?: string; ibanLast4?: string })?.iban,
    ).toBe("[redacted]");
    expect((event.extra?.statement as { ibanLast4?: string })?.ibanLast4).toBe(
      "3000",
    );
    expect((event.extra?.statement as { payee?: string })?.payee).toBe(
      "[redacted]",
    );
    expect(event.breadcrumbs?.values?.[0]?.message).toBe("booking [account]");
    expect(
      (event.breadcrumbs?.values?.[0]?.data as { remittance?: string })
        ?.remittance,
    ).toBe("[redacted]");
  });
});
