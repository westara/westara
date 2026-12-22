import "server-only";

import { and, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import type {
  ContactLocale,
  ContactTopic,
} from "@/lib/captain/contact/contact-inquiry-shared";
import { feedbackScreenshotToDataUrl } from "@/lib/captain/feedback/feedback-screenshot-codec-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { contactInquiries } from "@/lib/db/schema";
import {
  appendContactReply,
  type ContactInquiryDetail,
  type ContactInquiryListItem,
  type ContactInquiryStatus,
  type ContactReplyRecord,
  contactListPreview,
  contactResolvedFields,
  isContactLocale,
  isContactPlan,
  isContactStatus,
  isContactTopic,
  isContactWhere,
  parseContactReplies,
} from "@/lib/ops/contact-inbox-shared";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

function escapeIlike(q: string): string {
  return `%${q.replace(/%/g, "\\%").replace(/_/g, "\\_")}%`;
}

export type ContactSearchInput = {
  q?: string;
  status?: ContactInquiryStatus;
  topic?: ContactTopic;
  limit?: number;
};

function asTopic(value: string): ContactTopic {
  return isContactTopic(value) ? value : "question";
}

function asStatus(value: string): ContactInquiryStatus {
  return isContactStatus(value) ? value : "new";
}

function asLocale(value: string): ContactLocale {
  return isContactLocale(value) ? value : "en";
}

export async function searchContactInquiries(
  input: ContactSearchInput,
): Promise<ContactInquiryListItem[]> {
  const limit = Math.min(MAX_LIMIT, Math.max(1, input.limit ?? DEFAULT_LIMIT));
  const filters: SQL[] = [];
  if (input.status) filters.push(eq(contactInquiries.status, input.status));
  if (input.topic) filters.push(eq(contactInquiries.topic, input.topic));
  const q = input.q?.trim();
  if (q) {
    const pattern = escapeIlike(q);
    const match = or(
      ilike(contactInquiries.name, pattern),
      ilike(contactInquiries.email, pattern),
      ilike(contactInquiries.message, pattern),
    );
    if (match) filters.push(match);
  }

  const rows = await withServiceDb(async (db) =>
    db
      .select({
        id: contactInquiries.id,
        createdAt: contactInquiries.createdAt,
        name: contactInquiries.name,
        email: contactInquiries.email,
        topic: contactInquiries.topic,
        status: contactInquiries.status,
        locale: contactInquiries.locale,
        message: contactInquiries.message,
        hasScreenshot: sql<boolean>`${contactInquiries.screenshotData} is not null`,
      })
      .from(contactInquiries)
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(desc(contactInquiries.createdAt))
      .limit(limit),
  );

  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    name: row.name,
    email: row.email,
    topic: asTopic(row.topic),
    status: asStatus(row.status),
    locale: asLocale(row.locale),
    messagePreview: contactListPreview(row.message),
    hasScreenshot: Boolean(row.hasScreenshot),
  }));
}

export async function countNewContactInquiries(): Promise<number> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        value: sql<number>`count(*)::int`,
      })
      .from(contactInquiries)
      .where(eq(contactInquiries.status, "new")),
  );
  return Number(row?.value ?? 0);
}

export async function getContactInquiry(
  id: string,
): Promise<ContactInquiryDetail | null> {
  const row = await withServiceDb(async (db) => {
    const [found] = await db
      .select({
        id: contactInquiries.id,
        createdAt: contactInquiries.createdAt,
        name: contactInquiries.name,
        email: contactInquiries.email,
        topic: contactInquiries.topic,
        whereId: contactInquiries.whereId,
        planId: contactInquiries.planId,
        status: contactInquiries.status,
        locale: contactInquiries.locale,
        message: contactInquiries.message,
        screenshotData: contactInquiries.screenshotData,
        internalNote: contactInquiries.internalNote,
        resolvedAt: contactInquiries.resolvedAt,
        resolvedByEmail: users.email,
        confirmationSentAt: contactInquiries.confirmationSentAt,
        replies: contactInquiries.replies,
      })
      .from(contactInquiries)
      .leftJoin(users, eq(users.id, contactInquiries.resolvedBy))
      .where(eq(contactInquiries.id, id))
      .limit(1);
    return found ?? null;
  });
  if (!row) return null;
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    name: row.name,
    email: row.email,
    topic: asTopic(row.topic),
    where: row.whereId && isContactWhere(row.whereId) ? row.whereId : null,
    plan: row.planId && isContactPlan(row.planId) ? row.planId : null,
    status: asStatus(row.status),
    locale: asLocale(row.locale),
    message: row.message,
    messagePreview: contactListPreview(row.message),
    hasScreenshot: Boolean(row.screenshotData),
    screenshotDataUrl: feedbackScreenshotToDataUrl(row.screenshotData),
    internalNote: row.internalNote,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedByEmail: row.resolvedByEmail,
    confirmationSentAt: row.confirmationSentAt?.toISOString() ?? null,
    replies: parseContactReplies(row.replies),
  };
}

export async function updateContactInquiry(input: {
  id: string;
  actorUserId: string;
  status?: ContactInquiryStatus;
  internalNote?: string | null;
}): Promise<ContactInquiryDetail | null> {
  const current = await getContactInquiry(input.id);
  if (!current) return null;
  const nextStatus = input.status ?? current.status;
  const resolved =
    input.status != null
      ? contactResolvedFields({
          nextStatus,
          actorUserId: input.actorUserId,
        })
      : null;
  const note =
    input.internalNote === undefined
      ? undefined
      : input.internalNote?.trim()
        ? input.internalNote.trim()
        : null;

  await withServiceDb(async (db) => {
    await db
      .update(contactInquiries)
      .set({
        ...(input.status ? { status: input.status } : {}),
        ...(note !== undefined ? { internalNote: note } : {}),
        ...(resolved
          ? { resolvedAt: resolved.resolvedAt, resolvedBy: resolved.resolvedBy }
          : {}),
      })
      .where(eq(contactInquiries.id, input.id));
  });
  return getContactInquiry(input.id);
}

/** Hard-delete one website message, including the stored screenshot and replies. */
export async function deleteContactInquiry(
  id: string,
): Promise<{ id: string; topic: string } | null> {
  const [row] = await withServiceDb((db) =>
    db.delete(contactInquiries).where(eq(contactInquiries.id, id)).returning({
      id: contactInquiries.id,
      topic: contactInquiries.topic,
    }),
  );
  return row ?? null;
}

export async function recordContactReply(input: {
  id: string;
  actorUserId: string;
  body: string;
}): Promise<ContactInquiryDetail | null> {
  const current = await getContactInquiry(input.id);
  if (!current) return null;
  const replies: ContactReplyRecord[] = appendContactReply(current.replies, {
    sentAt: new Date().toISOString(),
    actorUserId: input.actorUserId,
    body: input.body.trim(),
  });
  const nextStatus: ContactInquiryStatus =
    current.status === "new" ? "triaged" : current.status;
  await withServiceDb(async (db) => {
    await db
      .update(contactInquiries)
      .set({
        replies,
        status: nextStatus,
      })
      .where(eq(contactInquiries.id, input.id));
  });
  return getContactInquiry(input.id);
}
