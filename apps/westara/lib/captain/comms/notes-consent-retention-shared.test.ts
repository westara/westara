import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  isNotesConsentDueForPurge,
  NOTES_CONSENT_DUE_SQL,
  notesConsentDeletableFrom,
} from "@/lib/captain/comms/notes-consent-retention-shared";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("notes consent retention cutoff", () => {
  const withdrawn = new Date("2026-03-15T10:00:00+01:00");

  it("keeps a 15.03.2026 withdrawal through 2029-12-31 and deletes it on 2030-01-01 Berlin", () => {
    expect(notesConsentDeletableFrom(withdrawn).toISOString()).toBe(
      "2029-12-31T23:00:00.000Z",
    );
    const row = {
      status: "withdrawn",
      endedAt: withdrawn,
      withdrawnAt: withdrawn,
    };
    expect(
      isNotesConsentDueForPurge(row, new Date("2029-12-31T22:59:59.999Z")),
    ).toBe(false);
    expect(
      isNotesConsentDueForPurge(row, new Date("2029-12-31T23:00:00.000Z")),
    ).toBe(true);
  });

  it("uses the Berlin year when UTC is still the previous year", () => {
    const ended = new Date("2025-12-31T23:30:00.000Z");
    expect(notesConsentDeletableFrom(ended).toISOString()).toBe(
      "2029-12-31T23:00:00.000Z",
    );
  });

  it("never deletes a subscribed row and keeps a row with no end", () => {
    const ancient = new Date("2020-01-01T00:00:00.000Z");
    const later = new Date("2099-01-01T00:00:00.000Z");
    expect(
      isNotesConsentDueForPurge(
        { status: "confirmed", endedAt: ancient, withdrawnAt: ancient },
        later,
      ),
    ).toBe(false);
    expect(
      isNotesConsentDueForPurge(
        { status: "pending", endedAt: ancient, withdrawnAt: null },
        later,
      ),
    ).toBe(false);
    expect(
      isNotesConsentDueForPurge(
        { status: "withdrawn", endedAt: null, withdrawnAt: null },
        later,
      ),
    ).toBe(false);
    expect(
      isNotesConsentDueForPurge(
        { status: "none", endedAt: null, withdrawnAt: null },
        later,
      ),
    ).toBe(false);
  });

  it("uses withdrawn_at when ended_at is empty", () => {
    expect(
      isNotesConsentDueForPurge(
        { status: "withdrawn", endedAt: null, withdrawnAt: withdrawn },
        new Date("2029-12-31T23:00:00.000Z"),
      ),
    ).toBe(true);
  });

  it("states the Berlin year-end predicate the purge runs", () => {
    expect(NOTES_CONSENT_DUE_SQL).toContain("Europe/Berlin");
    expect(NOTES_CONSENT_DUE_SQL).toContain("interval '4 years'");
    expect(NOTES_CONSENT_DUE_SQL).toContain(
      "status NOT IN ('confirmed', 'pending')",
    );
    expect(NOTES_CONSENT_DUE_SQL).toContain("$NOW");
  });
});

describe("notes consent retention migration and account delete", () => {
  const migration = readFileSync(
    path.join(here, "../../../db/migrations/0146_notes_consent_retention.sql"),
    "utf8",
  );

  it("keeps proof after profile delete and clears the user link", () => {
    expect(migration).toContain('"ended_at"');
    expect(migration).toContain('"retention_user_id"');
    expect(migration).toContain("DROP NOT NULL");
    expect(migration).toContain("ON DELETE SET NULL");
    expect(migration).toContain("BEFORE DELETE ON profiles");
    for (const action of [
      "comms.email_consent",
      "comms.email_confirm",
      "comms.email_withdraw",
      "comms.email_prompt_dismiss",
    ]) {
      expect(migration).toContain(`'${action}'`);
    }
    expect(migration).not.toMatch(/DROP COLUMN/i);
  });

  it("detaches notes audit on product account delete and wipes it for fixtures", () => {
    const accountDelete = readFileSync(
      path.join(here, "../profile/account-delete.ts"),
      "utf8",
    );
    const tenantDelete = readFileSync(
      path.join(here, "../../ops/tenant-delete.ts"),
      "utf8",
    );
    const fixture = readFileSync(
      path.join(here, "../../ops/fixture-tenant-admin.ts"),
      "utf8",
    );
    expect(accountDelete).toContain("releaseNotesConsentProofForAccountDelete");
    expect(tenantDelete).toContain("releaseNotesConsentProofForAccountDelete");
    expect(accountDelete).not.toContain("delete(emailConsent)");
    expect(tenantDelete).not.toContain("delete(emailConsent)");
    expect(fixture).toContain("delete(emailConsent)");
  });
});
