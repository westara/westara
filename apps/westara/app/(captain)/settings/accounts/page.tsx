import { redirect } from "next/navigation";

/** Legacy path — fleet accounts moved to /accounts under Command. */
export default function LegacyAccountsSettingsRedirect() {
  redirect("/accounts");
}
