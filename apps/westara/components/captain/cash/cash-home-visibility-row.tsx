"use client";

import { useTranslations } from "next-intl";

import { ProfileToggleSwitch } from "@/components/captain/settings/profile-toggle-switch";
import { useBridgeCashCardHidden } from "@/hooks/use-bridge-cash-card-hidden";

/** Brings the dashboard's wallet card back after "Hide for now". */
export function CashHomeVisibilityRow() {
  const t = useTranslations("cash");
  const [hidden, setHidden] = useBridgeCashCardHidden();
  const title = t("settings.home.title");
  return (
    <div className="cash-settings-row" data-cash-toggle="home">
      <div className="cash-settings-copy">
        <p id="cash-home-label" className="cash-settings-title">
          {title}
        </p>
        <p id="cash-home-body" className="cash-settings-body">
          {t("settings.home.body")}
        </p>
      </div>
      <span data-state={hidden ? "off" : "on"}>
        <ProfileToggleSwitch
          checked={!hidden}
          ariaLabel={title}
          ariaLabelledBy="cash-home-label"
          ariaDescribedBy="cash-home-body"
          onCheckedChange={(next) => setHidden(!next)}
        />
      </span>
    </div>
  );
}
