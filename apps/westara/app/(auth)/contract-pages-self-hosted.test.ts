/**
 * The contract pages are for Westara GbR's own customers. A self-hosted
 * install must not take a cancellation or withdrawal it cannot act on.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mode, services } = vi.hoisted(() => ({
  mode: { sovereign: true },
  services: {
    recordContractCancellation: vi.fn(),
    confirmCancellationByToken: vi.fn(),
    sendCancellationConfirmationEmail: vi.fn(),
    submitContractRequest: vi.fn(),
    recordContractObjection: vi.fn(),
    inspectCancellationConfirmToken: vi.fn(),
    loadCancellationPrefill: vi.fn(),
  },
}));

class NotFound extends Error {}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mode.sovereign,
  isSaaS: () => !mode.sovereign,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => null,
  getApiUserId: async () => null,
}));
vi.mock("@/lib/auth/throttle", () => ({
  AuthRateLimitError: class extends Error {},
  assertWithinAuthRateLimit: vi.fn(),
  consumeAuthRateLimit: vi.fn(),
}));
vi.mock("@/lib/auth/turnstile", () => ({
  TurnstileError: class extends Error {},
  assertTurnstileToken: vi.fn(),
}));
vi.mock("@/lib/billing/contract-cancellation", () => ({
  CancellationRateError: class extends Error {},
  cancellationIpHash: () => "hash",
  markCancellationEmailed: vi.fn(),
  loadCancellationPrefill: services.loadCancellationPrefill,
  recordContractCancellation: services.recordContractCancellation,
}));
vi.mock("@/lib/billing/contract-cancellation-confirm", () => ({
  confirmCancellationByToken: services.confirmCancellationByToken,
  inspectCancellationConfirmToken: services.inspectCancellationConfirmToken,
}));
vi.mock("@/lib/billing/contract-cancellation-email", () => ({
  sendCancellationConfirmationEmail: services.sendCancellationConfirmationEmail,
}));
vi.mock("@/lib/billing/contract-request-adapters", () => ({
  productionContractRequestDeps: vi.fn(),
}));
vi.mock("@/lib/billing/contract-request-service", () => ({
  clipUserAgent: vi.fn(),
  hashContractRequestIp: vi.fn(),
  processContractRequest: vi.fn(),
  submitContractRequest: services.submitContractRequest,
}));
vi.mock("@/lib/billing/contract-request-execution", () => ({
  recordContractObjection: services.recordContractObjection,
}));
vi.mock("@/components/billing/contract-cancellation-form", () => ({
  ContractCancellationForm: () => null,
}));
vi.mock("@/components/billing/contract-cancellation-leave-link", () => ({
  CancellationLeaveLink: () => null,
}));
vi.mock("@/components/legal/contract-request-flow", () => ({
  ContractRequestFlow: () => null,
}));
vi.mock("@/components/legal/contract-objection-flow", () => ({
  ContractObjectionFlow: () => null,
}));

import CancelPage from "@/app/(auth)/cancel/page";
import EinwandPage from "@/app/(auth)/einwand/page";
import ConfirmPage from "@/app/(auth)/kuendigen/bestaetigen/page";
import KuendigenPage from "@/app/(auth)/kuendigen/page";
import WiderrufenPage from "@/app/(auth)/widerrufen/page";
import WithdrawPage from "@/app/(auth)/withdraw/page";
import { POST as postConfirm } from "@/app/api/billing/cancellations/confirm/route";
import { POST as postCancellation } from "@/app/api/billing/cancellations/route";
import { POST as postObjection } from "@/app/api/legal/contract-objection/route";
import { POST as postRequest } from "@/app/api/legal/contract-requests/route";

const searchParams = Promise.resolve({ token: "t" });

const PAGES: [string, () => unknown][] = [
  ["/kuendigen", () => KuendigenPage()],
  ["/cancel", () => CancelPage()],
  ["/kuendigen/bestaetigen", () => ConfirmPage({ searchParams })],
  ["/widerrufen", () => WiderrufenPage()],
  ["/withdraw", () => WithdrawPage()],
  ["/einwand", () => EinwandPage({ searchParams })],
];

const ROUTES: [string, (request: Request) => Promise<Response>][] = [
  ["/api/billing/cancellations", postCancellation],
  ["/api/billing/cancellations/confirm", postConfirm],
  ["/api/legal/contract-requests", postRequest],
  ["/api/legal/contract-objection", postObjection],
];

function post(path: string): Request {
  return new Request(`https://home.example${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
}

describe("contract pages on a self-hosted install", () => {
  beforeEach(() => {
    mode.sovereign = true;
    vi.clearAllMocks();
    services.confirmCancellationByToken.mockResolvedValue({
      outcome: "invalid",
    });
    services.inspectCancellationConfirmToken.mockResolvedValue("invalid");
  });

  it.each(PAGES)("%s answers 404", async (_path, page) => {
    await expect((async () => page())()).rejects.toBeInstanceOf(NotFound);
  });

  it.each(ROUTES)(
    "%s answers 404 and stores nothing",
    async (path, handler) => {
      const response = await handler(post(path));
      expect(response.status).toBe(404);
      for (const service of Object.values(services)) {
        expect(service).not.toHaveBeenCalled();
      }
    },
  );

  it.each(PAGES)("%s still opens in the hosted app", async (_path, page) => {
    mode.sovereign = false;
    await expect((async () => page())()).resolves.toBeTruthy();
  });

  it.each(ROUTES)(
    "%s still answers in the hosted app",
    async (path, handler) => {
      mode.sovereign = false;
      expect((await handler(post(path))).status).not.toBe(404);
    },
  );
});
