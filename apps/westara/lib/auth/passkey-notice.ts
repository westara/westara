import "server-only";

import { eq } from "drizzle-orm";

import { captainMailGreetingName } from "@/lib/auth/auth-email-copy-shared";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { formatSessionEmailTime } from "@/lib/auth/captain-session-email-shared";
import {
  captainAppOrigin,
  captainEmailAssetOrigin,
} from "@/lib/auth/captain-sessions";
import {
  buildPasskeyEmail,
  type PasskeyMailKind,
} from "@/lib/auth/passkey-email-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { scheduleServerAfter } from "@/lib/server-after";

type PasskeyNotice = { userId: string; kind: PasskeyMailKind; name: string };

/** Tells the owner by email. A failed mail never undoes the change. */
export function schedulePasskeyNotice(notice: PasskeyNotice): void {
  const at = new Date();
  scheduleServerAfter("auth.passkey_notice", () =>
    sendPasskeyNotice(notice, at),
  );
}

async function sendPasskeyNotice(
  notice: PasskeyNotice,
  at: Date,
): Promise<void> {
  const { userId, kind, name } = notice;
  try {
    const [user] = await withServiceDb((db) =>
      db
        .select({
          email: users.email,
          name: users.name,
          timezone: profiles.timezone,
          displayName: profiles.displayName,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.id, users.id))
        .where(eq(users.id, userId))
        .limit(1),
    );
    if (!user?.email) return;
    const locale = await resolveAuthEmailLocale();
    const mail = buildPasskeyEmail({
      kind,
      locale,
      passkeyName: name,
      timeLabel: formatSessionEmailTime(at, locale, user.timezone),
      securityUrl: `${captainAppOrigin()}/settings/security#passkeys`,
      assetOrigin: captainEmailAssetOrigin(),
      greetingName: captainMailGreetingName({
        displayName: user.displayName,
        name: user.name,
      }),
    });
    const result = await sendCaptainEmail({
      to: user.email,
      ...mail,
      actor: { userId, email: user.email },
    });
    if (!result.ok) throw new Error(result.error);
  } catch (error) {
    logger.error("auth.passkey_notice_failed", {
      userId,
      kind,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
