import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { SecuritySettings } from "@/components/captain/settings/security-settings";
import { pendingEmailChange } from "@/lib/auth/email-change";
import { getPasskeySettings } from "@/lib/auth/passkey-settings";
import { passwordSheetAuthFromSession } from "@/lib/auth/password-session-strength-shared";
import { getSession } from "@/lib/auth/session";
import { getCaptainTwoFactorSettings } from "@/lib/auth/two-factor";
import { getCaptainProfile } from "@/lib/captain/profile";
import { isSaaS } from "@/lib/deployment/mode";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settingsSecurity");
  return { title: t("title"), description: t("description") };
}

type SecuritySettingsPageProps = {
  searchParams: Promise<{ password?: string }>;
};

export default async function SecuritySettingsPage({
  searchParams,
}: SecuritySettingsPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const params = await searchParams;
  const passwordAuth = passwordSheetAuthFromSession({
    provider: session.signInProvider,
    signInAtMs: session.signInAt,
  });
  const byLink = isSaaS();
  const [profile, twoFactor, passkeys, pendingEmail, t] = await Promise.all([
    getCaptainProfile(userId),
    getCaptainTwoFactorSettings(userId),
    getPasskeySettings(userId),
    byLink ? pendingEmailChange(userId) : null,
    getTranslations("pages.settingsSecurity"),
  ]);

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={t("shellDescription")}
      compact
      showDescription
      className="profile-page-shell"
    >
      <SecuritySettings
        initial={profile}
        twoFactor={twoFactor}
        passkeys={passkeys}
        emailChange={{
          byLink,
          pendingEmail,
          recentSignIn: passkeys.recentSignIn,
        }}
        openPassword={params.password === "1"}
        passwordAuth={passwordAuth}
      />
    </CaptainPageShell>
  );
}
