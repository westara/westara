import "server-only";

import { createHash } from "node:crypto";

import { and, count, desc, eq, gte, sql } from "drizzle-orm";

import {
  CONTACT_INTAKE_LIMITS,
  type ContactInquirySubmit,
  type ContactLocale,
  contactClientIp,
  decideContactIntake,
  normalizeContactEmail,
  resolveContactLocale,
  storedContactScreenshot,
} from "@/lib/captain/contact/contact-inquiry-shared";
import { withServiceDb } from "@/lib/db";
import { contactInquiries } from "@/lib/db/schema";
import { logger } from "@/lib/logger";

export function contactIntakeKeyHash(
  kind: "email" | "ip",
  value: string,
): string {
  return createHash("sha256")
    .update(`contact:${kind}:${value.trim().toLowerCase()}`)
    .digest("hex");
}

function limitsSkipped(): boolean {
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  );
}

export type PreparedContactInquiry = {
  locale: ContactLocale;
  name: string;
  email: string;
  topic: ContactInquirySubmit["topic"];
  whereId: ContactInquirySubmit["where"] | null;
  planId: ContactInquirySubmit["plan"] | null;
  message: string;
  screenshotData: string | null;
  ipHash: string | null;
  userAgent: string | null;
};

export function prepareContactInquiry(
  input: ContactInquirySubmit,
  meta: { clientIp: string | null; userAgent: string | null },
): PreparedContactInquiry {
  const email = normalizeContactEmail(input.email);
  const ip = contactClientIp(meta.clientIp);
  return {
    locale: resolveContactLocale(input.locale),
    name: input.name.trim(),
    email,
    topic: input.topic,
    whereId: input.topic === "bug" ? (input.where ?? null) : null,
    planId: input.plan ?? null,
    message: input.message.trim(),
    screenshotData: storedContactScreenshot(input.screenshot ?? null),
    ipHash: ip ? contactIntakeKeyHash("ip", ip) : null,
    userAgent: meta.userAgent?.trim().slice(0, 300) || null,
  };
}

export type StoredContactInquiry = {
  id: string;
  createdAt: Date;
  confirmationSentAt: Date | null;
  duplicate: boolean;
};

/**
 * Insert one inquiry, or return the recent duplicate of the same email + message.
 * Throws SCREENSHOT from prepare. Returns "rate" when the hour budget is spent.
 */
export async function saveContactInquiry(
  prepared: PreparedContactInquiry,
): Promise<{ kind: "rate" } | { kind: "saved"; row: StoredContactInquiry }> {
  const sinceHour = new Date(Date.now() - 60 * 60_000);
  const sinceDedupe = new Date(Date.now() - CONTACT_INTAKE_LIMITS.dedupeMs);
  const emailHash = contactIntakeKeyHash("email", prepared.email);

  return withServiceDb(async (db) => {
    const [duplicate] = await db
      .select({
        id: contactInquiries.id,
        createdAt: contactInquiries.createdAt,
        confirmationSentAt: contactInquiries.confirmationSentAt,
      })
      .from(contactInquiries)
      .where(
        and(
          eq(contactInquiries.email, prepared.email),
          eq(contactInquiries.message, prepared.message),
          gte(contactInquiries.createdAt, sinceDedupe),
        ),
      )
      .orderBy(desc(contactInquiries.createdAt))
      .limit(1);

    const [emailRow] = limitsSkipped()
      ? [{ value: 0 }]
      : await db
          .select({ value: count() })
          .from(contactInquiries)
          .where(
            and(
              eq(contactInquiries.email, prepared.email),
              gte(contactInquiries.createdAt, sinceHour),
            ),
          );

    const [ipRow] =
      limitsSkipped() || !prepared.ipHash
        ? [{ value: 0 }]
        : await db
            .select({ value: count() })
            .from(contactInquiries)
            .where(
              and(
                eq(contactInquiries.ipHash, prepared.ipHash),
                gte(contactInquiries.createdAt, sinceHour),
              ),
            );

    const [globalRow] = limitsSkipped()
      ? [{ value: 0 }]
      : await db
          .select({ value: count() })
          .from(contactInquiries)
          .where(gte(contactInquiries.createdAt, sinceHour));

    const decision = decideContactIntake({
      duplicate: Boolean(duplicate),
      emailCount: Number(emailRow?.value ?? 0),
      ipCount: prepared.ipHash ? Number(ipRow?.value ?? 0) : null,
      globalCount: Number(globalRow?.value ?? 0),
    });

    if (decision === "rate") return { kind: "rate" };
    if (decision === "duplicate" && duplicate) {
      return {
        kind: "saved",
        row: {
          id: duplicate.id,
          createdAt: duplicate.createdAt,
          confirmationSentAt: duplicate.confirmationSentAt,
          duplicate: true,
        },
      };
    }

    const [inserted] = await db
      .insert(contactInquiries)
      .values({
        locale: prepared.locale,
        name: prepared.name,
        email: prepared.email,
        topic: prepared.topic,
        whereId: prepared.whereId,
        planId: prepared.planId,
        message: prepared.message,
        screenshotData: prepared.screenshotData,
        ipHash: prepared.ipHash,
        userAgent: prepared.userAgent,
      })
      .returning({
        id: contactInquiries.id,
        createdAt: contactInquiries.createdAt,
      });

    if (!inserted) {
      throw new Error("CONTACT_INSERT_EMPTY");
    }

    logger.info("contact.inquiry.saved", {
      inquiryId: inserted.id,
      topic: prepared.topic,
      locale: prepared.locale,
      emailHash,
    });

    return {
      kind: "saved",
      row: {
        id: inserted.id,
        createdAt: inserted.createdAt,
        confirmationSentAt: null,
        duplicate: false,
      },
    };
  });
}

export async function markContactConfirmationSent(
  inquiryId: string,
): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(contactInquiries)
      .set({ confirmationSentAt: sql`now()` })
      .where(eq(contactInquiries.id, inquiryId));
  });
}
