import { Illustration } from "@/components/captain/illustration";

/** Contracts that renew soon. The sentence stays the existing notice copy. */
export function ContractRenewalNote({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-3 captain-type-meta text-muted-foreground">
      <Illustration name="contract-renewal" />
      <span>{label}</span>
    </p>
  );
}
