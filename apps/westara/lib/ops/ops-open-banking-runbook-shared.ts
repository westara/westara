/**
 * Operator playbook for /ops/banking.
 * Provider-neutral — no vendor brand in captain copy; Ops may name Phase 1 shortlist.
 */

import {
  AGGREGATION_PHASE1_PROVIDERS,
  labelAggregationProvider,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

export const OPS_OPEN_BANKING_RUNBOOK_SHORT =
  "SaaS live-connect uses a licensed DE aggregator (finAPI default-on; BANKSapi opt-in). File import stays first-class. Sovereign stays CSV. Never store bank passwords";

export const OPS_OPEN_BANKING_CAPTAIN_UNAVAILABLE_COPY =
  "Live-Bankabgleich ist noch nicht verfügbar";

export const OPS_OPEN_BANKING_PHASE1_LABELS = AGGREGATION_PHASE1_PROVIDERS.map(
  (id) => labelAggregationProvider(id),
);

export const OPS_OPEN_BANKING_CAPTAIN_STEPS = [
  "Tarif Solo or Familie (SaaS only — sovereign stays file import)",
  "Konten → Bank verbinden (or Einrichtung, or Istwerte)",
  "Pick a bank → approve on the bank website — Westara never sees the password",
  "Bankkonten zuordnen — Giro, savings, card, or depot to the matching Westara account",
  "Return: cash → Istwerte, depot → Activity. Holen on Accounts / Actuals / Activity, or wait for the daily job",
] as const;

export const OPS_OPEN_BANKING_OPTIONAL_CHECKS = [
  "File import (CSV/CAMT and broker CSV) must stay working — it is the fallback and the sovereign path",
  "Depot Holen uses AIS holdings (finAPI securities / BANKSapi depotpositionen) and booked trades when the aggregator exposes them (finAPI securitiesTransactions; BANKSapi depotumsaetze or the same depot product’s kontoumsaetze — never a sibling Giro). Empty positions are a successful talk, not a crash. File import stays the trade-history path when the bank sends no booked Kauf/Verkauf",
  "Do not store online-banking passwords. Consent only, typically 90–180 days, then Zugang erneuern",
] as const;

export function opsOpenBankingGoLiveLead(configured: boolean): string {
  if (configured) {
    return "A licensed aggregator is wired. Tenants on Solo/Familie can connect from Accounts. Ops Connectors can pause new connects / Holen. File import stays first-class";
  }
  return `Live-Bankabgleich is off until finAPI or BANKSapi secrets are set on SaaS. The connect UI is built; without an adapter tenants see ${OPS_OPEN_BANKING_CAPTAIN_UNAVAILABLE_COPY}`;
}
