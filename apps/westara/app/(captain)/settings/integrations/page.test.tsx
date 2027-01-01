import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ sovereign: false }));
const getXaiIntegrationStatus = vi.hoisted(() => vi.fn());
const panelProps = vi.hoisted(() => vi.fn());

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => state.sovereign,
  isSaaS: () => !state.sovereign,
}));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ user: { id: "user_1" } }),
}));
vi.mock("@/lib/captain/integrations/xai-integration", () => ({
  getXaiIntegrationStatus,
}));
vi.mock("@/lib/captain/integrations/pricing-integration", () => ({
  getPricingIntegrationStatus: async () => ({ id: "pricing" }),
}));
vi.mock("@/lib/captain/bank-ais/bank-ais-service", () => ({
  loadBankAisPlatformStatus: async () => ({
    configured: false,
    entitled: false,
    connections: [],
  }),
}));
vi.mock("@/lib/captain/integrations/data-status", () => ({
  loadDataStatusSnapshot: async () => ({}),
}));
vi.mock("@/lib/captain/integrations/data-status-shared", () => ({
  buildDataStatusRows: () => [],
}));
vi.mock("@/components/captain/captain-page-shell", () => ({
  CaptainPageShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/captain/captain-loading-skeletons", () => ({
  SettingsContentSkeleton: () => null,
}));
vi.mock("@/components/captain/integrations/integrations-panel", () => ({
  IntegrationsPanel: (props: Record<string, unknown>) => {
    panelProps(props);
    return null;
  },
}));

import IntegrationsSettingsPage from "./page";

describe("IntegrationsSettingsPage", () => {
  beforeEach(() => {
    panelProps.mockReset();
    getXaiIntegrationStatus.mockReset();
    getXaiIntegrationStatus.mockResolvedValue({ id: "xai" });
  });

  it("hands the panel no AI status on a self-hosted server", async () => {
    state.sovereign = true;
    renderToStaticMarkup(await IntegrationsSettingsPage());
    expect(panelProps).toHaveBeenCalledOnce();
    expect(panelProps.mock.calls[0][0]).toMatchObject({
      xai: null,
      pricing: { id: "pricing" },
    });
    expect(getXaiIntegrationStatus).not.toHaveBeenCalled();
  });

  it("hands the panel the AI status in SaaS", async () => {
    state.sovereign = false;
    renderToStaticMarkup(await IntegrationsSettingsPage());
    expect(panelProps.mock.calls[0][0]).toMatchObject({
      xai: { id: "xai" },
      pricing: { id: "pricing" },
    });
    expect(getXaiIntegrationStatus).toHaveBeenCalledWith("user_1");
  });
});
