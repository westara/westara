/**
 * Bank rows in the demo dataset are fixtures.
 * Live finAPI sandbox is a later swap at this function. The seed must not call it.
 */
export const BANK_CONNECT_MODE = "fixture" as const;

export function connectFinapiSandbox(): never {
  throw new Error("FINAPI_SANDBOX_NOT_WIRED");
}
