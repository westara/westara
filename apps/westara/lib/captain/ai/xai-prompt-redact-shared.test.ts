/**
 * L-110: key and token shapes on the xAI prompt choke point.
 * IBAN behaviour stays [account]. Ordinary words, short ids, amounts,
 * ISINs and UUIDs stay intact.
 */
import { describe, expect, it } from "vitest";

import {
  redactJsonStrings,
  redactXaiPrompt,
} from "@/lib/captain/ai/xai-prompt-redact-shared";

const FILL = "FAKEFAKEFAKEFAKEFAKE";

function masked(text: string): string {
  const [message] = redactXaiPrompt([{ role: "system", content: text }]);
  if (message?.role !== "system") {
    throw new Error("expected system message");
  }
  return message.content;
}

describe("redactXaiPrompt secret shapes (L-110)", () => {
  it("still masks a German IBAN as [account]", () => {
    expect(masked("pay DE89 3704 0044 0532 0130 00 today")).toBe(
      "pay [account] today",
    );
  });

  it.each([
    ["xai key", `xai-${FILL}`],
    ["sk key", `sk-${FILL}`],
    ["sk-proj key", `sk-proj-${FILL}`],
    ["github pat", `ghp_${FILL}`],
    ["github oauth", `gho_${FILL}`],
    ["github fine-grained pat", `github_pat_${FILL}`],
    ["aws access key id", "AKIAFAKEFAKEFAKEFAKE"],
    ["bearer token", `Bearer ${FILL}`],
    ["bearer token lowercase", `bearer ${FILL}`],
    ["jwt", "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0In0.FAKEsigFAKEsigFAKE"],
    ["enc token", `enc:${FILL}`],
    ["book ciphertext", `enc:book:v1:${FILL}`],
    ["integration ciphertext", `enc:v1:${FILL}`],
  ])("masks %s", (_label, token) => {
    const out = masked(`note ${token} end`);
    expect(out).toBe("note [secret] end");
    expect(out).not.toContain(token);
  });

  it("masks every key in one string", () => {
    const first = "sk-FAKEFAKEFAKEFAKEFAK1";
    const second = "sk-FAKEFAKEFAKEFAKEFAK2";
    expect(masked(`${first} ${second}`)).toBe("[secret] [secret]");
  });

  it("masks an IBAN and a key in the same string", () => {
    const sk = `sk-${FILL}`;
    expect(masked(`pay DE89 3704 0044 0532 0130 00 via ${sk}`)).toBe(
      "pay [account] via [secret]",
    );
  });

  it("leaves ordinary words, ids, amounts and a bare Bearer", () => {
    const text = [
      "KW42 Einkauf",
      "550e8400-e29b-41d4-a716-446655440000",
      "sk-short",
      "12.50",
      "US0378331005",
      "Use Bearer auth, not a token.",
      "SK-FAKEFAKEFAKEFAKEFAKE",
      "enc:short",
    ].join(" ");
    expect(masked(text)).toBe(text);
  });

  it("redacts nested tool JSON string values", () => {
    const sk = `sk-${FILL}`;
    const enc = `enc:book:v1:${FILL}`;
    expect(
      redactJsonStrings({
        rows: [
          {
            payee: "DE89 3704 0044 0532 0130 00",
            note: `key ${sk}`,
            sealed: enc,
            amount: "12.50",
            id: "550e8400-e29b-41d4-a716-446655440000",
            isin: "US0378331005",
          },
        ],
      }),
    ).toEqual({
      rows: [
        {
          payee: "[account]",
          note: "key [secret]",
          sealed: "[secret]",
          amount: "12.50",
          id: "550e8400-e29b-41d4-a716-446655440000",
          isin: "US0378331005",
        },
      ],
    });
  });
});
