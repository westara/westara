import type { Metadata } from "next";
import { redirect } from "next/navigation";

/**
 * Open Banking was merged into Connect (`/ops/connect` · Banks tab).
 */
export const metadata: Metadata = {
  title: "Open Banking · Captain Ops",
};

export default function OpsBankingRedirectPage() {
  redirect("/ops/connect");
}
