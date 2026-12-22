import { afterAll, describe, expect, it } from "vitest";
import {
  confirmNotesByToken,
  getEmailNotesConsent,
  issueNotesUnsubscribeUrl,
  peekNotesConfirmToken,
  recordNotesOptIn,
  resetNotesConsentOnEmailChange,
  withdrawNotesByToken,
} from "@/lib/captain/comms/email-notes-consent";
import { canSendProductNotes } from "@/lib/captain/comms/email-notes-consent-shared";
import {
  getLastNotesConfirmTokenForTests,
  resetLastNotesConfirmTokenForTests,
} from "@/lib/captain/comms/email-notes-mail";
import { listConfirmedNotesRecipients } from "@/lib/captain/comms/email-notes-send";
import { createEphemeralCaptainTracker } from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("email notes consent (integration)", () => {
  const tenants = createEphemeralCaptainTracker();
  afterAll(() => tenants.cleanup());

  it("opt-in, peek without confirming, confirm, no-op re-opt-in, unsubscribe, email-change", async () => {
    const captain = await tenants.register("notes-consent");
    resetLastNotesConfirmTokenForTests();

    const first = await recordNotesOptIn(captain.id, "signup", {
      locale: "fr",
      ip: "203.0.113.10",
      userAgent: "Vitest-Notes/1.0",
    });
    expect(first.snapshot.status).toBe("pending");
    expect(first.confirmSent).toBe(true);
    expect(canSendProductNotes(first.snapshot.status)).toBe(false);

    const token = getLastNotesConfirmTokenForTests();
    expect(token).toMatch(/^[a-f0-9]{64}$/i);

    expect(await peekNotesConfirmToken(token ?? "")).toBe("pending");
    expect((await getEmailNotesConsent(captain.id)).status).toBe("pending");

    expect(await confirmNotesByToken(token ?? "", { ip: "198.51.100.2" })).toBe(
      "confirmed",
    );
    const confirmed = await getEmailNotesConsent(captain.id);
    expect(confirmed.status).toBe("confirmed");
    expect(canSendProductNotes(confirmed.status)).toBe(true);

    expect(await peekNotesConfirmToken(token ?? "")).toBe("already");
    expect(await confirmNotesByToken(token ?? "")).toBe("already");

    const again = await recordNotesOptIn(captain.id, "profile");
    expect(again.snapshot.status).toBe("confirmed");
    expect(again.confirmSent).toBe(false);

    const confirmedAfter = await getEmailNotesConsent(captain.id);
    expect(confirmedAfter.welcomeSentAt).toBeTruthy();

    const unsub = await issueNotesUnsubscribeUrl(
      captain.id,
      "https://app.westara.io",
    );
    expect(unsub?.pageUrl).toMatch(/\/notes\/unsubscribe\?token=/);
    expect(unsub?.apiUrl).toMatch(/\/api\/comms\/notes\/unsubscribe\?token=/);
    const unsubToken = new URL(unsub?.pageUrl ?? "").searchParams.get("token");
    expect(await withdrawNotesByToken(unsubToken ?? "")).toBe("withdrawn");
    expect((await getEmailNotesConsent(captain.id)).status).toBe("withdrawn");
    expect(canSendProductNotes("withdrawn")).toBe(false);

    const reOpt = await recordNotesOptIn(captain.id, "profile", {
      locale: "de",
    });
    expect(reOpt.snapshot.status).toBe("pending");
    const nextToken = getLastNotesConfirmTokenForTests();
    expect(nextToken).toBeTruthy();
    expect(await confirmNotesByToken(nextToken ?? "")).toBe("confirmed");

    await resetNotesConsentOnEmailChange(captain.id);
    expect((await getEmailNotesConsent(captain.id)).status).toBe("withdrawn");
  });

  it("does not confirm an invalid token and does not invent consent", async () => {
    const captain = await tenants.register("notes-consent-empty");
    expect((await getEmailNotesConsent(captain.id)).status).toBe("none");
    expect(await peekNotesConfirmToken("a".repeat(64))).toBe("invalid");
    expect(await confirmNotesByToken("a".repeat(64))).toBe("invalid");
    expect((await getEmailNotesConsent(captain.id)).status).toBe("none");

    await resetNotesConsentOnEmailChange(captain.id);
    expect((await getEmailNotesConsent(captain.id)).status).toBe("none");
  });

  it("enumerates only confirmed captains for a notes draft", async () => {
    const confirmed = await tenants.register("notes-draft-confirmed");
    const pending = await tenants.register("notes-draft-pending");
    resetLastNotesConfirmTokenForTests();

    await recordNotesOptIn(pending.id, "signup", { locale: "en" });
    await recordNotesOptIn(confirmed.id, "signup", { locale: "en" });
    const token = getLastNotesConfirmTokenForTests();
    expect(await confirmNotesByToken(token ?? "")).toBe("confirmed");

    const listed = await listConfirmedNotesRecipients();
    expect(listed.recipients.some((row) => row.userId === confirmed.id)).toBe(
      false,
    );
    expect(listed.skippedFixture).toBeGreaterThanOrEqual(1);
    expect(listed.recipients.some((row) => row.userId === pending.id)).toBe(
      false,
    );
    expect(
      canSendProductNotes((await getEmailNotesConsent(pending.id)).status),
    ).toBe(false);
  });
});
