import { notFound, redirect } from "next/navigation";

import { isSovereign } from "@/lib/deployment/mode";

type RegisterPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Friendly alias — forwards to the canonical sign-up page (404 when self-hosted). */
export default async function RegisterPage({
  searchParams,
}: RegisterPageProps) {
  if (isSovereign()) {
    notFound();
  }
  const params = await searchParams;
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") query.set(key, value);
    else if (Array.isArray(value)) {
      for (const entry of value) query.append(key, entry);
    }
  }

  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  redirect(`/sign-up${suffix}`);
}
