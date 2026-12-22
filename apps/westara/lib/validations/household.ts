import { z } from "zod";

import { INVITE_ROLES } from "@/lib/household/roles-shared";

export const householdInviteSchema = z
  .object({
    email: z.string().email(),
    role: z.enum(INVITE_ROLES).default("member"),
  })
  .strict();

export const householdNameSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
  })
  .strict();

export const householdInviteAcceptSchema = z
  .object({
    token: z.string().trim().min(1),
  })
  .strict();

export const householdMemberRoleSchema = z
  .object({
    role: z.enum(INVITE_ROLES),
  })
  .strict();

export const transferOwnershipSchema = z
  .object({
    newOwnerUserId: z.string().uuid(),
  })
  .strict();

export const deleteHouseholdSchema = z
  .object({
    confirmName: z.string().trim().min(1).max(120),
  })
  .strict();

export const householdWelcomeDismissSchema = z
  .object({
    householdId: z.string().uuid(),
  })
  .strict();
