import type { Metadata } from "next";
import { redirect } from "next/navigation";

/**
 * eToro was merged into Connect (`/ops/connect?tab=brokers`).
 */
export const metadata: Metadata = {
  title: "eToro · Captain Ops",
};

export default function OpsEtoroRedirectPage() {
  redirect("/ops/connect?tab=brokers");
}
