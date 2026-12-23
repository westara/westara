/**
 * @vitest-environment happy-dom
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const deploymentState = vi.hoisted(() => ({
  mode: "saas" as "saas" | "sovereign",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => createElement("a", { href, ...rest }, children),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/providers/deployment-provider", () => ({
  useOptionalDeploymentRuntime: () => ({ mode: deploymentState.mode }),
}));

import { SidebarOpsLink } from "@/components/captain/sidebar-ops-link";

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  deploymentState.mode = "saas";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("SidebarOpsLink sovereign mode hiding", () => {
  it("renders the /ops link in SaaS mode", () => {
    deploymentState.mode = "saas";
    act(() => {
      root.render(<SidebarOpsLink isCollapsed={false} />);
    });
    const link = host.querySelector('a[href="/ops"]');
    expect(link).not.toBeNull();
  });

  it("renders nothing in sovereign mode", () => {
    deploymentState.mode = "sovereign";
    act(() => {
      root.render(<SidebarOpsLink isCollapsed={false} />);
    });
    expect(host.querySelector('a[href="/ops"]')).toBeNull();
    expect(host.innerHTML).toBe("");
  });
});
