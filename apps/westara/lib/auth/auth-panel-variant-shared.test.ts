import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resolveAuthPanelVariant } from "@/lib/auth/auth-panel-variant-shared";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

const BANNED_PATTERN =
  /\b(quiet|calm|ruhig|leise|Ruhe|privat|private|dauerhaft|forever free|Sovereign|Docker today|Echtzeit|real-time)\b|Deine Daten gehören dir|—/iu;

const LOCALES = [
  "en",
  "de",
  "da",
  "el",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

type LocaleAuthShape = {
  auth: {
    stage: {
      offer: {
        trustLine: string;
      };
      selfHosted?: Record<string, unknown>;
      signUp?: Record<string, unknown>;
    };
  };
};

const WESTARA_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

describe("resolveAuthPanelVariant", () => {
  it("returns selfHosted when not SaaS (no trial, no signup offer)", () => {
    expect(
      resolveAuthPanelVariant({
        isSaas: false,
        isSignUpPage: false,
        trialDays: 34,
      }),
    ).toBe("selfHosted");
    expect(
      resolveAuthPanelVariant({
        isSaas: false,
        isSignUpPage: false,
        callbackUrl: "/oauth/authorize?client_id=abc",
      }),
    ).toBe("selfHosted");
  });

  it("returns aiClient for MCP OAuth or via=mcp on Cloud", () => {
    expect(
      resolveAuthPanelVariant({
        isSaas: true,
        isSignUpPage: true,
        trialDays: 34,
        callbackUrl: "/oauth/authorize?client_id=claude",
      }),
    ).toBe("aiClient");
    expect(
      resolveAuthPanelVariant({
        isSaas: true,
        isSignUpPage: false,
        callbackUrl: "/mcp/connect",
      }),
    ).toBe("aiClient");
    expect(
      resolveAuthPanelVariant({
        isSaas: true,
        isSignUpPage: true,
        trialDays: 34,
        via: "mcp",
      }),
    ).toBe("aiClient");
  });

  it("returns signupOffer on default Cloud /sign-up when trialDays > 0", () => {
    expect(
      resolveAuthPanelVariant({
        isSaas: true,
        isSignUpPage: true,
        trialDays: 34,
      }),
    ).toBe("signupOffer");
  });

  it("falls back to brand on Cloud /login or when trialDays === 0", () => {
    expect(
      resolveAuthPanelVariant({
        isSaas: true,
        isSignUpPage: false,
        trialDays: 34,
      }),
    ).toBe("brand");
    expect(
      resolveAuthPanelVariant({
        isSaas: true,
        isSignUpPage: true,
        trialDays: 0,
      }),
    ).toBe("brand");
  });
});

describe("desktop signup left panel locked copy & guardrails", () => {
  it("matches the locked DE and EN strings and uses {days} (never hardcoded 30)", () => {
    expect(de.auth.stage.offer.headline).toBe(
      "Dein Vermögen. <em>Unter Kontrolle.</em>",
    );
    expect(de.auth.stage.offer.lead).toBe(
      "Konten und Depot deines Haushalts in einer Zahl.",
    );
    expect(de.auth.stage.offer.todayTitle).toBe("{days} Tage Solo gratis");
    expect(de.auth.stage.offer.endTitle).toBe(
      "Automatisch weiter im Tarif Kostenlos",
    );
    expect(de.auth.stage.offer.endBody).toBe("0\u00a0€, ohne Abo.");
    expect(de.auth.stage.offer.endTitle).not.toMatch(/KI|AI/u);
    expect(de.auth.stage.offer.endBody).not.toMatch(/KI|AI/u);

    expect(en.auth.stage.offer.headline).toBe(
      "Your wealth. <em>Under control.</em>",
    );
    expect(en.auth.stage.offer.lead).toBe(
      "Your household’s accounts and portfolio in one number.",
    );
    expect(en.auth.stage.offer.todayTitle).toBe("{days} days of Solo free");
    expect(en.auth.stage.offer.endTitle).toBe("Automatically on the Free plan");

    expect(de.auth.stage.aiClient.headline).toBe(
      "Dein KI-Client. <em>Nur lesend verbunden.</em>",
    );
    expect(en.auth.stage.aiClient.headline).toBe(
      "Your AI client. <em>Connected read-only.</em>",
    );
    expect(de.auth.stage.selfHosted.headline).toBe(
      "Westara auf <em>deinem Server.</em>",
    );
    expect(en.auth.stage.selfHosted.headline).toBe(
      "Westara on <em>your own server.</em>",
    );
  });

  it("contains zero banned words, zero em dashes, and zero hardcoded 30-day claims", () => {
    for (const [locale, messages] of [
      ["de", de],
      ["en", en],
    ] as const) {
      const buckets = [
        messages.auth.stage.offer,
        messages.auth.stage.aiClient,
        messages.auth.stage.selfHosted,
        messages.auth.stage.signUp,
      ];
      for (const bucket of buckets) {
        for (const [key, value] of Object.entries(bucket)) {
          expect(
            value,
            `${locale}.${key} must not match banned words or em-dash`,
          ).not.toMatch(BANNED_PATTERN);
          expect(
            value,
            `${locale}.${key} must not hardcode 30 days`,
          ).not.toMatch(/\b30\s+(Tage|days)\b/i);
        }
      }
    }
  });

  it("enforces selfHosted, signUp, and offer.trustLine parity across all 11 locales", () => {
    const enTrustLine = en.auth.stage.offer.trustLine;

    for (const locale of LOCALES) {
      const messagesPath = path.join(
        WESTARA_ROOT,
        "messages",
        `${locale}.json`,
      );
      const snippetPath = path.join(
        WESTARA_ROOT,
        "lib/i18n/namespace-snippets",
        `auth-marketing-${locale}.json`,
      );

      const messages = JSON.parse(
        readFileSync(messagesPath, "utf8"),
      ) as LocaleAuthShape;
      const snippet = JSON.parse(
        readFileSync(snippetPath, "utf8"),
      ) as LocaleAuthShape;

      const selfHosted = messages.auth.stage.selfHosted;
      expect(selfHosted, `${locale} auth.stage.selfHosted`).toBeDefined();
      for (const key of Object.keys(selfHosted ?? {})) {
        expect(
          key.startsWith("cloud"),
          `${locale}.auth.stage.selfHosted.${key} must not start with cloud`,
        ).toBe(false);
      }
      if (snippet.auth.stage.selfHosted) {
        for (const key of Object.keys(snippet.auth.stage.selfHosted)) {
          expect(
            key.startsWith("cloud"),
            `${locale} snippet auth.stage.selfHosted.${key} must not start with cloud`,
          ).toBe(false);
        }
      }

      const signUp = messages.auth.stage.signUp;
      expect(signUp, `${locale} auth.stage.signUp`).toBeDefined();
      expect(signUp).not.toHaveProperty("phoneTitle");
      expect(signUp).not.toHaveProperty("phoneSub");
      if (snippet.auth.stage.signUp) {
        expect(snippet.auth.stage.signUp).not.toHaveProperty("phoneTitle");
        expect(snippet.auth.stage.signUp).not.toHaveProperty("phoneSub");
      }

      const trustLine = messages.auth.stage.offer.trustLine;
      const snippetTrustLine = snippet.auth.stage.offer.trustLine;
      expect(trustLine, `${locale} trustLine must match snippet`).toBe(
        snippetTrustLine,
      );
      expect(typeof trustLine).toBe("string");
      expect(trustLine.trim().length).toBeGreaterThan(0);
      expect(trustLine).toContain(" · ");
      expect(trustLine).not.toContain("—");

      if (locale !== "en") {
        expect(
          trustLine,
          `${locale} trustLine must differ from English`,
        ).not.toBe(enTrustLine);
      }
    }
  });
});
