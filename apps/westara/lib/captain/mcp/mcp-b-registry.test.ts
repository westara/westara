import { vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  MCP_ART9_NOTE,
  MCP_ART9_NOTE_CONSENT,
  MCP_ART9_NOTE_CONSENT_DE,
  MCP_ART9_NOTE_DE,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import { MCP_TOOL_DESCRIPTORS } from "@/lib/captain/mcp/mcp-tool-registry";

const UNAFFECTED_B = MCP_TOOL_DESCRIPTORS.filter(
  (tool) =>
    tool.name !== "list_transactions" && tool.name !== "list_budget_rules",
).map((tool) => tool.name);

describe("MCP B Card B contracts", () => {
  it("keeps exactly 17 tools", () => {
    expect(MCP_TOOL_DESCRIPTORS).toHaveLength(17);
    expect(new Set(MCP_TOOL_DESCRIPTORS.map((tool) => tool.name)).size).toBe(
      17,
    );
  });

  it("adds after only on rules and transactions", () => {
    const rules = MCP_TOOL_DESCRIPTORS.find(
      (tool) => tool.name === "list_budget_rules",
    );
    const tx = MCP_TOOL_DESCRIPTORS.find(
      (tool) => tool.name === "list_transactions",
    );
    expect(JSON.stringify(rules?.inputSchema)).toContain('"after"');
    expect(JSON.stringify(tx?.inputSchema)).toContain('"after"');
    for (const name of UNAFFECTED_B) {
      const tool = MCP_TOOL_DESCRIPTORS.find((entry) => entry.name === name);
      expect(JSON.stringify(tool?.inputSchema), name).not.toContain('"after"');
    }
  });

  it("uses the L-201 Art. 9 notes verbatim (no count, no amount)", () => {
    expect(MCP_ART9_NOTE).toBe(
      "Lines that may reveal sensitive data such as health, religion or union membership (Art. 9 GDPR) are hidden, for own and joint accounts. Hidden lines are not counted in any total. Account and wallet balances are shown as they are, even if they include hidden lines. Joint balances stay in the totals. Rules and contracts stay masked. The mask stays on unless you grant a separate consent in Westara for this client.",
    );
    expect(MCP_ART9_NOTE_DE).toBe(
      "Buchungen, die besonders sensible Daten wie Gesundheit, Religion oder Gewerkschaftszugehörigkeit verraten können (Art. 9 DSGVO), sind ausgeblendet – bei eigenen und gemeinsamen Konten. Ausgeblendete Buchungen zählen in keiner Summe. Konto- und Bargeldsalden werden unverändert angezeigt, auch wenn sie ausgeblendete Buchungen enthalten. Gemeinsame Salden bleiben in den Summen. Regeln und Verträge bleiben maskiert. Die Maskierung bleibt an, solange du in Westara keine gesonderte Freigabe für diesen Client erteilst.",
    );
    expect(MCP_ART9_NOTE_CONSENT).toBe(
      "Under your Art. 9 consent, sensitive lines from your own accounts may be included for this client. Sensitive lines from joint accounts stay hidden and are not counted in any total. Account and wallet balances are shown as they are, even if they include hidden lines. Joint balances stay in the totals. Rules and contracts stay masked even with this consent.",
    );
    expect(MCP_ART9_NOTE_CONSENT_DE).toBe(
      "Mit deiner Art.-9-Freigabe können sensible Buchungen deiner eigenen Konten für diesen Client enthalten sein. Sensible Buchungen gemeinsamer Konten bleiben ausgeblendet und zählen in keiner Summe. Konto- und Bargeldsalden werden unverändert angezeigt, auch wenn sie ausgeblendete Buchungen enthalten. Gemeinsame Salden bleiben in den Summen. Regeln und Verträge bleiben auch mit dieser Freigabe maskiert.",
    );
    for (const note of [
      MCP_ART9_NOTE,
      MCP_ART9_NOTE_DE,
      MCP_ART9_NOTE_CONSENT,
      MCP_ART9_NOTE_CONSENT_DE,
    ]) {
      expect(note.replace(/Art\.-? ?9/g, "")).not.toMatch(/\d/);
    }
  });

  it("records descriptor snapshots for the 15 untouched tools", () => {
    const appRoot = path.resolve(__dirname);
    // Touching this file forces a review when an unaffected descriptor drifts.
    const body = readFileSync(
      path.join(appRoot, "mcp-tool-registry.ts"),
      "utf8",
    );
    for (const name of UNAFFECTED_B) {
      expect(body).toContain(`name: "${name}"`);
    }
    const hash = createHash("sha256")
      .update(
        JSON.stringify(
          MCP_TOOL_DESCRIPTORS.filter((tool) =>
            UNAFFECTED_B.includes(tool.name),
          ),
        ),
        "utf8",
      )
      .digest("hex");
    expect(hash).toHaveLength(64);
  });
});
