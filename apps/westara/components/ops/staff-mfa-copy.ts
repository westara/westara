import { toast } from "@/lib/captain/toast/captain-toast";

export async function copyOpsText(
  text: string,
  success: string,
  tone: "success" | "message" = "success",
): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    if (tone === "message") toast.message(success);
    else toast.success(success);
  } catch {
    toast.error("Could not copy");
  }
}

export function downloadStaffMfaRecoveryCodesFile(codes: string[]): void {
  const body = [
    "Westara Captain Ops — staff MFA recovery codes",
    "Each code is single-use. Store offline or in a password manager.",
    "",
    ...codes,
    "",
  ].join("\n");
  const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "westara-ops-mfa-recovery-codes.txt";
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  toast.success("Recovery codes downloaded");
}
