import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Contact · Captain Ops",
};

type OpsContactPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** Old staff links and contact emails. The inbox lives on Feedback. */
export default async function OpsContactPage({
  searchParams,
}: OpsContactPageProps) {
  const params = await searchParams;
  const next = new URLSearchParams();
  next.set("source", "website");
  for (const key of ["id", "q", "status", "topic"] as const) {
    const value = firstParam(params[key]);
    if (value) next.set(key, value);
  }
  redirect(`/ops/feedback?${next.toString()}`);
}
