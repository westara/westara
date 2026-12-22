import { NextResponse } from "next/server";
import { z } from "zod";

import { PROFILE_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  getCaptainAvatar,
  updateCaptainAvatar,
} from "@/lib/captain/profile/avatar";
import { AVATAR_DATA_URL_MAX_CHARS } from "@/lib/captain/profile/avatar-shared";
import { consumeUserRateLimit } from "@/lib/rate-limit";

const avatarPutSchema = z.object({
  image: z
    .string()
    .min(1)
    .max(AVATAR_DATA_URL_MAX_CHARS)
    .refine((v) => v.startsWith("data:image/"), {
      message: "Expected a data URL",
    }),
});

const NO_STORE = {
  "Cache-Control": "private, no-store",
} as const;

/**
 * GET — shell / account menu loads photo without bloating layout RSC payload.
 * PUT — set profile photo (compressed data URL from client).
 * DELETE — remove photo (fallback to initials).
 *
 * Responses never embed the photo on CaptainProfile — use `image` field only.
 */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const image = await getCaptainAvatar(userId);
    return NextResponse.json({ ok: true, image }, { headers: NO_STORE });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.profile.avatar.get",
      userId,
      requestId,
      domainMessages: PROFILE_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load profile photo.",
    });
  }
}

export async function PUT(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof avatarPutSchema>;
  try {
    const json: unknown = await request.json();
    body = avatarPutSchema.parse(json);
  } catch {
    return jsonApiError(
      {
        error: "Invalid profile photo.",
        code: "AVATAR_INVALID",
        requestId,
      },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "avatar_update");
    const image = await updateCaptainAvatar(userId, body.image);
    return NextResponse.json({ ok: true, image }, { headers: NO_STORE });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.profile.avatar.put",
      userId,
      requestId,
      domainMessages: PROFILE_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update profile photo.",
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await consumeUserRateLimit(userId, "avatar_update");
    await updateCaptainAvatar(userId, null);
    return NextResponse.json({ ok: true, image: null }, { headers: NO_STORE });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.profile.avatar.delete",
      userId,
      requestId,
      domainMessages: PROFILE_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not remove profile photo.",
    });
  }
}
