import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import { sourceQueryFromSearchRecord } from "@/lib/captain/core/pwa-display-shared";
import { redirectStandalonePwaSignedOutToLogin } from "@/lib/deployment/pwa-standalone";

type HomePageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function HomePage({ searchParams }: HomePageProps) {
  const session = await getSession();
  if (session) {
    redirect("/bridge");
  }

  const params = (await searchParams) ?? {};
  const sourceQuery = sourceQueryFromSearchRecord(params);
  await redirectStandalonePwaSignedOutToLogin("/", { sourceQuery });

  // Signed-out root is the app sign-in, regardless of the marketing cutover.
  redirect("/login");
}
