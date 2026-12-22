/**
 * Legal L-66: no IBAN leaves the app towards xAI.
 * L-110: the same choke point masks key and token shapes.
 * 1. Choke point: the xai-client middleware redacts the whole provider prompt.
 * 2. Source scan: every file in lib/ and app/ that calls a model or reaches xAI
 *    must build its model via createCaptainXaiProvider (xai-client), or be on
 *    the allowlist below with a reason.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = path.resolve(__dirname, "../../..");
const SCAN_DIRS = ["lib", "app"];

const MODEL_CALL =
  /\b(?:generateText|streamText|generateObject|streamObject)\s*\(/;
const XAI_REACH = /api\.x\.ai|management-api\.x\.ai|["']@ai-sdk\/xai["']/;
const VIA_CLIENT = /\bcreateCaptainXaiProvider\b/;

/** Files allowed to reach xAI without the redacting client, with the reason. */
const ALLOWLIST: Record<string, string> = {
  "lib/captain/ai/xai-client.ts":
    "the choke point itself (constructs the provider + redaction middleware)",
  "lib/ops/xai-platform-zdr-probe.ts":
    "ops probe: fixed constant prompt, reads the ZDR header; no user data",
  "lib/ops/xai-billing.ts":
    "management API billing read; no prompts or user data",
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      out.push(...sourceFiles(full));
    } else if (
      /\.(ts|tsx|mts)$/.test(entry.name) &&
      !/\.test\.tsx?$/.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

/** Offending files: model call or xAI reach, not via the client, not allowlisted. */
function unguardedXaiFiles(
  files: readonly { rel: string; src: string }[],
): string[] {
  return files
    .filter(({ src }) => MODEL_CALL.test(src) || XAI_REACH.test(src))
    .filter(
      ({ rel, src }) =>
        !(rel in ALLOWLIST) &&
        !(MODEL_CALL.test(src) && VIA_CLIENT.test(src) && !XAI_REACH.test(src)),
    )
    .map(({ rel }) => rel);
}

function scan(): { rel: string; src: string }[] {
  return SCAN_DIRS.flatMap((dir) =>
    sourceFiles(path.join(ROOT, dir)).map((full) => ({
      rel: path.relative(ROOT, full).split(path.sep).join("/"),
      src: readFileSync(full, "utf8"),
    })),
  );
}

describe("xAI outbound IBAN redaction guard (L-66)", () => {
  it("every model call / xAI reach goes through xai-client or the allowlist", () => {
    const files = scan();
    expect(
      files.filter(({ src }) => MODEL_CALL.test(src)).length,
    ).toBeGreaterThan(5);
    expect(unguardedXaiFiles(files)).toEqual([]);
  });

  it("allowlist has no stale entries", () => {
    const rels = new Set(scan().map(({ rel }) => rel));
    for (const rel of Object.keys(ALLOWLIST))
      expect(rels.has(rel), rel).toBe(true);
  });

  it("flags a chat path that builds its own xAI provider", () => {
    const mutated = [
      {
        rel: "lib/captain/ai/ai-chat-stream.ts",
        src: 'import { createXai } from "@ai-sdk/xai";\nstreamText({ model: createXai({ apiKey })("grok") });',
      },
    ];
    expect(unguardedXaiFiles(mutated)).toEqual([
      "lib/captain/ai/ai-chat-stream.ts",
    ]);
  });

  it("choke point: middleware redacts system, user, tool-call and tool-result", async () => {
    const { xaiNoStoreMiddleware } = await import(
      "@/lib/captain/ai/xai-client"
    );
    const iban = "DE89 3704 0044 0532 0130 00";
    const sk = "sk-FAKEFAKEFAKEFAKEFAKE";
    const enc = "enc:book:v1:FAKEFAKEFAKEFAKE";
    const params = {
      prompt: [
        { role: "system", content: `ctx ${iban}` },
        {
          role: "user",
          content: [{ type: "text", text: `pay ${iban} now ${sk}` }],
        },
        {
          role: "assistant",
          content: [
            { type: "text", text: "retry" },
            {
              type: "tool-call",
              toolCallId: "c1",
              toolName: "queryActuals",
              input: { payee: `Miete ${iban}`, sealed: enc },
            },
          ],
        },
        {
          role: "tool",
          content: [
            {
              type: "tool-result",
              toolCallId: "c1",
              toolName: "queryActuals",
              output: {
                type: "json",
                value: {
                  rows: [
                    {
                      id: "tx-1700000000000",
                      payee: `DE89370400440532013000`,
                      isin: "US0378331005",
                    },
                  ],
                },
              },
            },
          ],
        },
      ],
    };
    type HookArgs = Parameters<
      NonNullable<typeof xaiNoStoreMiddleware.transformParams>
    >[0];
    const out = (await xaiNoStoreMiddleware.transformParams?.({
      params,
      type: "generate",
    } as unknown as HookArgs)) as unknown as {
      prompt: unknown;
      providerOptions: { xai: { store: boolean } };
    };
    const sent = JSON.stringify(out.prompt);
    expect(sent).not.toContain("DE89");
    expect(sent).toContain("[account]");
    expect(sent).toContain("[secret]");
    expect(sent).not.toContain(sk);
    expect(sent).not.toContain(enc);
    expect(sent).toContain("tx-1700000000000");
    expect(sent).toContain("US0378331005");
    expect(out.providerOptions.xai.store).toBe(false);
  });
});
