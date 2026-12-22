import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { ProfileSettings } from "@/components/captain/profile-settings";
import { ProfileSecurityHashRedirect } from "@/components/captain/settings/profile-security-hash-redirect";
import { getSession } from "@/lib/auth/session";
import { getCaptainTwoFactorSettings } from "@/lib/auth/two-factor";
import { getCaptainProfile } from "@/lib/captain/profile";
import { getCaptainAvatar } from "@/lib/captain/profile/avatar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settingsProfile");
  return { title: t("title"), description: t("description") };
}

type ProfileSettingsPageProps = {
  searchParams: Promise<{ password?: string }>;
};

export default async function ProfileSettingsPage({
  searchParams,
}: ProfileSettingsPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const params = await searchParams;
  if (params.password === "1") {
    redirect("/settings/security?password=1");
  }
  const [profile, image, twoFactor, t] = await Promise.all([
    getCaptainProfile(userId),
    getCaptainAvatar(userId),
    getCaptainTwoFactorSettings(userId),
    getTranslations("pages.settingsProfile"),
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
      <ProfileSecurityHashRedirect />
      <ProfileSettings
        initial={profile}
        initialImage={image}
        twoFactor={twoFactor}
      />
    </CaptainPageShell>
  );
}
