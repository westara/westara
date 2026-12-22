import { describe, expect, it } from "vitest";

import {
  OPS_OPEN_BANKING_CAPTAIN_STEPS,
  OPS_OPEN_BANKING_CAPTAIN_UNAVAILABLE_COPY,
  OPS_OPEN_BANKING_OPTIONAL_CHECKS,
  OPS_OPEN_BANKING_PHASE1_LABELS,
  OPS_OPEN_BANKING_RUNBOOK_SHORT,
  opsOpenBankingGoLiveLead,
} from "@/lib/ops/ops-open-banking-runbook-shared";

describe("opsOpenBankingGoLiveLead", () => {
  it("quotes the captain unavailable line when no aggregator is wired", () => {
    const lead = opsOpenBankingGoLiveLead(false);
    expect(lead).toContain(OPS_OPEN_BANKING_CAPTAIN_UNAVAILABLE_COPY);
    expect(lead).toMatch(/finAPI|BANKSapi/);
    expect(lead.toLowerCase()).not.toContain("gocardless");
    expect(lead.toLowerCase()).not.toContain("nordigen");
  });

  it("says an aggregator is wired when configured", () => {
    expect(opsOpenBankingGoLiveLead(true)).toMatch(/aggregator is wired/i);
    expect(opsOpenBankingGoLiveLead(true)).toMatch(/Connectors/i);
  });
});

describe("go-live constants", () => {
  it("names Phase 1 aggregators and never GoCardless", () => {
    expect(OPS_OPEN_BANKING_PHASE1_LABELS).toEqual(["finAPI", "BANKSapi"]);
    expect(OPS_OPEN_BANKING_RUNBOOK_SHORT.toLowerCase()).not.toContain(
      "gocardless",
    );
    expect(OPS_OPEN_BANKING_CAPTAIN_STEPS.join(" ")).toMatch(/Bank verbinden/);
    expect(OPS_OPEN_BANKING_OPTIONAL_CHECKS.join(" ")).toMatch(/CSV/);
    expect(OPS_OPEN_BANKING_OPTIONAL_CHECKS.join(" ")).toMatch(
      /BANKSapi depotpositionen/,
    );
    expect(OPS_OPEN_BANKING_RUNBOOK_SHORT).toMatch(/opt-in/);
  });
});
