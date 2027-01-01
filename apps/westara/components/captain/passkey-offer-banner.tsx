"use client";

import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { CaptainNoticeLine } from "@/components/captain/captain-notice-line";
import { SignInAgainDialog } from "@/components/captain/settings/sign-in-again-dialog";
import { usePasskeysSupported } from "@/hooks/use-passkeys-supported";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  readForgotPasswordBannerVisible,
  readForgotPasswordBannerVisibleServer,
  subscribeForgotPasswordBanner,
} from "@/lib/auth/forgot-password-banner-shared";
import { profilePasswordSettingsHref } from "@/lib/auth/forgot-password-shared";
import {
  addPasskey,
  type UnusedPasskeyChallenge,
} from "@/lib/auth/passkey-client";
import {
  claimPasskeyUsedHere,
  isPasskeySettledOnDevice,
  settlePasskeyOnDevice,
} from "@/lib/auth/passkey-device-shared";
import { mayOfferPasskey, type PasskeyOffer } from "@/lib/auth/passkey-shared";
import {
  readNamePromptVisible,
  readNamePromptVisibleServer,
  subscribeNamePromptVisible,
} from "@/lib/captain/profile/name-prompt-visible-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

const OFFER_PATH = "/api/settings/passkeys/offer";
const SECURITY_PATH = "/settings/security";

/**
 * One quiet line for someone whose only way in is an emailed code. The server
 * decides and keeps a "no", so it holds on every device. While only the first
 * account or booking is missing, the next page asks again.
 *
 * With a passkey on another device the line asks about this one, and the no
 * stays on this device.
 */
export function PasskeyOfferBanner({
  onboardingCompletedAt,
}: {
  onboardingCompletedAt?: string | null;
}) {
  const t = useTranslations("auth.login.passkeyOffer");
  const tToasts = useTranslations("profile.passkeys.toasts");
  const router = useRouter();
  const pathname = usePathname();
  const supported = usePasskeysSupported();
  const { data: session } = useSession();
  const [show, setShow] = useState(false);
  const [anotherDevice, setAnotherDevice] = useState(false);
  const [busy, setBusy] = useState(false);
  // On the page where it happened. The next page shows the offer again.
  const [cancelledOn, setCancelledOn] = useState<string | null>(null);
  const cancelled = cancelledOn === pathname;
  const [reauthOpen, setReauthOpen] = useState(false);
  const settled = useRef(false);
  const unusedChallenge = useRef<UnusedPasskeyChallenge>(undefined);
  const askingForPassword = useSyncExternalStore(
    subscribeForgotPasswordBanner,
    readForgotPasswordBannerVisible,
    readForgotPasswordBannerVisibleServer,
  );
  const askingForName = useSyncExternalStore(
    subscribeNamePromptVisible,
    readNamePromptVisible,
    readNamePromptVisibleServer,
  );
  // Passkeys and the password live there. Ask again afterwards: there may be
  // one now.
  const onSecurityPage = pathname === SECURITY_PATH;
  if (onSecurityPage && show) setShow(false);
  const userId = session?.user?.id;
  const signInProvider = session?.signInProvider;
  const signInAtMs = session?.signInAt;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `pathname` asks again on the next page while the answer is "later"
  useEffect(() => {
    if (onSecurityPage) {
      settled.current = false;
      return;
    }
    if (!userId || !supported || settled.current) return;
    if (signInProvider === "passkey") claimPasskeyUsedHere(userId);
    const possible = mayOfferPasskey({
      signInProvider,
      signInAtMs,
      onboardingCompletedAt,
      nowMs: Date.now(),
    });
    if (!possible) return;
    let stopped = false;
    void captainFetchJson<PasskeyOffer>(OFFER_PATH)
      .then((offer) => {
        if (stopped) return;
        settled.current = !offer.later;
        setAnotherDevice(offer.anotherDevice);
        setShow(
          offer.show &&
            !(offer.anotherDevice && isPasskeySettledOnDevice(userId)),
        );
      })
      // An offer is never worth an error message.
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [
    userId,
    supported,
    pathname,
    onSecurityPage,
    signInProvider,
    signInAtMs,
    onboardingCompletedAt,
  ]);

  function decline() {
    setShow(false);
    if (anotherDevice) {
      // A no for this device only.
      if (userId) settlePasskeyOnDevice(userId);
      return;
    }
    void captainFetchJson(OFFER_PATH, { method: "DELETE" }).catch(
      () => undefined,
    );
  }

  async function add() {
    if (busy) return;
    setBusy(true);
    setCancelledOn(null);
    const result = await addPasskey({
      name: "",
      proof: {},
      unused: unusedChallenge.current,
    }).finally(() => setBusy(false));
    unusedChallenge.current = result.unused;
    if (result.kind === "added") {
      if (userId) settlePasskeyOnDevice(userId);
      setShow(false);
      toast.success(tToasts("added"));
      return;
    }
    if (result.kind === "cancelled") {
      setCancelledOn(pathname);
      return;
    }
    switch (result.code) {
      case "RECENT_SIGN_IN_REQUIRED":
        setReauthOpen(true);
        return;
      case "TWO_FACTOR_REQUIRED":
        // The code field is there.
        router.push(`${SECURITY_PATH}#passkeys`);
        return;
      case "PASSKEY_UNAVAILABLE":
        setShow(false);
        return;
      case "PASSKEY_EXISTS":
        if (userId) settlePasskeyOnDevice(userId);
        toast.message(tToasts("exists"));
        setShow(false);
        return;
      default:
        toast.error(
          tToasts(result.code === "RATE_LIMITED" ? "rateLimited" : "addFailed"),
        );
    }
  }

  // One line at a time: the forgotten password and the name come first.
  if (!show || askingForPassword || askingForName || onSecurityPage) {
    return null;
  }

  return (
    <>
      <CaptainNoticeLine
        text={
          cancelled
            ? t("cancelled")
            : t(anotherDevice ? "anotherDevice" : "text")
        }
        action={t("action")}
        onAction={() => void add()}
        busy={busy}
        secondary={
          anotherDevice
            ? undefined
            : { label: t("password"), href: profilePasswordSettingsHref() }
        }
        closeLabel={t("decline")}
        onClose={decline}
        testId="passkey-offer"
      />
      <SignInAgainDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        backTo={pathname}
        // "Another device" means there is a passkey already, just not here.
        canConfirm={anotherDevice}
        onConfirmed={() => void add()}
      />
    </>
  );
}
