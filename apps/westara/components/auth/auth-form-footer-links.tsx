"use client";

import Link from "next/link";

import { useAuthCopy } from "@/hooks/use-auth-copy";

/** Quiet secondary links below auth forms — Product, Plans, Help. */
export function AuthFormFooterLinks({ className }: { className?: string }) {
  const auth = useAuthCopy();

  return (
    <p
      className={
        className ??
        "mt-6 text-center text-sm leading-relaxed text-muted-foreground"
      }
    >
      <Link
        href="/welcome"
        className="text-[var(--captain-gold)] underline-offset-2 hover:underline"
      >
        {auth.site.learnMore}
      </Link>
      {" · "}
      <Link
        href={auth.pricing.plansHref}
        className="text-[var(--captain-gold)] underline-offset-2 hover:underline"
      >
        {auth.site.plans}
      </Link>
      {" · "}
      <Link
        href="/help"
        className="text-[var(--captain-gold)] underline-offset-2 hover:underline"
      >
        {auth.site.help}
      </Link>
    </p>
  );
}
