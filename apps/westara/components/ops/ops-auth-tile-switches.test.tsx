/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpsAuthTileSwitches } from "@/components/ops/ops-auth-tile-switches";
import type { OpsCockpitAuthControls } from "@/lib/ops/ops-cockpit-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const patchOpsAuthFlags = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ops/ops-auth-flags-client", () => ({ patchOpsAuthFlags }));

const controls = (passkeys: boolean, calm = false): OpsCockpitAuthControls => ({
  turnstile: { enforced: true, configured: true, envHardOff: false },
  registration: { open: false, envHardOff: false },
  social: {
    envHardOff: false,
    saas: true,
    googleEnabled: false,
    appleEnabled: false,
    googleSecrets: true,
    appleSecrets: true,
    preview: false,
  },
  passkeys: { enabled: passkeys },
  calmOnboarding: { enabled: calm },
});

let root: Root;

async function show(
  passkeys: boolean,
  layout: "inline" | "rows",
  { calm = false, label = "Passkeys" } = {},
) {
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(OpsAuthTileSwitches, {
          controls: controls(passkeys, calm),
          layout,
        }),
      ),
    ),
  );
  const found = document.querySelector<HTMLElement>(
    `[role="switch"][aria-label^="${label}"]`,
  );
  if (!found) throw new Error(`no ${label} switch`);
  return found;
}
const press = (target: HTMLElement | undefined) =>
  act(async () => {
    if (!target) throw new Error("nothing to press");
    target.click();
  });
const dialogButton = (name: string) =>
  [
    ...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button'),
  ].find((button) => button.textContent?.trim() === name);

beforeEach(() => {
  patchOpsAuthFlags.mockReset().mockResolvedValue(undefined);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe.each(["rows", "inline"] as const)("passkey switch (%s)", (layout) => {
  it("asks before it turns passkeys off", async () => {
    const toggle = await show(true, layout);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    await press(toggle);
    expect(patchOpsAuthFlags).not.toHaveBeenCalled();

    await press(dialogButton("Turn off passkeys"));
    expect(patchOpsAuthFlags.mock.calls[0]?.[0]).toEqual({
      passkeysEnabled: false,
    });
  });

  it("changes nothing on Cancel", async () => {
    await press(await show(true, layout));
    await press(dialogButton("Cancel"));
    expect(patchOpsAuthFlags).not.toHaveBeenCalled();
  });

  it("turns them back on without asking", async () => {
    const toggle = await show(false, layout);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await press(toggle);
    expect(patchOpsAuthFlags.mock.calls[0]?.[0]).toEqual({
      passkeysEnabled: true,
    });
  });
});

describe.each(["rows", "inline"] as const)("calm sign-up (%s)", (layout) => {
  const label = "New sign-up";

  it("asks before it takes the new sign-up away", async () => {
    const toggle = await show(true, layout, { calm: true, label });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    await press(toggle);
    expect(patchOpsAuthFlags).not.toHaveBeenCalled();

    await press(dialogButton("Turn off new sign-up"));
    expect(patchOpsAuthFlags.mock.calls[0]?.[0]).toEqual({
      calmOnboardingEnabled: false,
    });
  });

  it("comes back without asking", async () => {
    await press(await show(true, layout, { label }));
    expect(patchOpsAuthFlags.mock.calls[0]?.[0]).toEqual({
      calmOnboardingEnabled: true,
    });
  });
});
