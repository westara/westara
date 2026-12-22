"use client";

import { Suspense, use } from "react";

/**
 * „Nächste Abbuchung“ under its figure (Haushalt, „Monat im Blick“):
 * „{name} · {date}“. The name streams (2026-12-22): the row paints with the
 * amount and date, a short bone holds the name's place until it arrives.
 * `due` is null when the date is the figure itself (no amount known).
 */
export function BridgeContractNextName({
  name,
  due,
}: {
  name: Promise<string | null>;
  due: string | null;
}) {
  return (
    <Suspense fallback={<ContractNextNameBone due={due} />}>
      <ContractNextNameLine name={name} due={due} />
    </Suspense>
  );
}

function ContractNextNameLine({
  name,
  due,
}: {
  name: Promise<string | null>;
  due: string | null;
}) {
  const resolved = use(name);
  if (!resolved) return due;
  return due ? `${resolved} · ${due}` : resolved;
}

function ContractNextNameBone({ due }: { due: string | null }) {
  return (
    <>
      <span
        data-slot="skeleton"
        data-contract-next-name-bone=""
        aria-hidden="true"
        className="inline-block h-2.5 w-24 rounded-sm bg-[var(--captain-skeleton)] align-[-0.0625rem]"
      />
      {due ? ` · ${due}` : null}
    </>
  );
}
