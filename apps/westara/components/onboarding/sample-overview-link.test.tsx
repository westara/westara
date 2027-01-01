/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/auth/bridge-marketing-preview", () => ({
  BridgeMarketingPreview: () => <div data-testid="sample-figures" />,
}));
vi.mock("@/components/onboarding/calm-onboarding-shell", () => ({
  CalmHeading: ({ title }: { title: React.ReactNode }) => <h1>{title}</h1>,
}));

import { SampleOverviewLink } from "@/components/onboarding/sample-overview-link";
import { SampleOverviewPageView } from "@/components/onboarding/sample-overview-page-view";
import en from "@/messages/en.json";

let root: Root;
let host: HTMLDivElement;

function render(node: React.ReactNode) {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {node}
      </NextIntlClientProvider>,
    ),
  );
}

beforeEach(() => {
  push.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("SampleOverviewLink", () => {
  it("is a quiet text link with the existing label", () => {
    render(<SampleOverviewLink fromOnboarding />);
    const link = host.querySelector("a");
    expect(link?.textContent).toBe(en.calmOnboarding.data.sample);
    expect(link?.getAttribute("href")).toBe("/sample-overview?from=onboarding");
    expect(link?.className).toContain("captain-focus-ring");
    expect(link?.className).toContain("min-h-11");
  });
});

describe("SampleOverviewLink cash mode", () => {
  it("carries mode=cash", () => {
    render(<SampleOverviewLink fromOnboarding mode="cash" />);
    expect(host.querySelector("a")?.getAttribute("href")).toBe(
      "/sample-overview?mode=cash&from=onboarding",
    );
  });
});

describe("SampleOverviewLink with a chosen scope", () => {
  it("carries the scope", () => {
    render(<SampleOverviewLink fromOnboarding scope="logbook" />);
    expect(host.querySelector("a")?.getAttribute("href")).toBe(
      "/sample-overview?scope=logbook&from=onboarding",
    );
  });
});

describe("SampleOverviewPageView", () => {
  it("lets a long exit label wrap and sets no gap above the sample", () => {
    render(<SampleOverviewPageView fromOnboarding />);
    const exit = host.querySelector(".calm__sample-actions button");
    // The shared button keeps its label on one line and never shrinks.
    expect(exit?.classList).toContain("whitespace-normal");
    expect(exit?.classList).toContain("shrink");
    expect(exit?.classList).not.toContain("whitespace-nowrap");
    expect(host.querySelector(".calm__sample")?.classList).toContain(
      "calm__sample--embedded",
    );
  });

  it("returns to the import page with the scope it came with", () => {
    render(<SampleOverviewPageView fromOnboarding scope="workbook" />);
    act(() =>
      host
        .querySelector<HTMLButtonElement>(".calm__sample-actions button")
        ?.click(),
    );
    expect(push).toHaveBeenCalledWith("/import?scope=workbook&from=onboarding");
  });

  it("shows the labelled sample and exits to /bridge", () => {
    render(<SampleOverviewPageView fromOnboarding={false} />);
    expect(host.querySelector('[data-testid="calm-sample"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="sample-figures"]')).toBeTruthy();
    expect(host.textContent).toContain(en.calmOnboarding.sample.badge);
    const exit = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === en.calmOnboarding.sample.exit,
    );
    act(() => exit?.click());
    expect(push).toHaveBeenCalledWith("/bridge");
  });

  it("returns to the import page when the visitor came from onboarding", () => {
    render(<SampleOverviewPageView fromOnboarding />);
    const exit = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === en.calmOnboarding.sample.exit,
    );
    act(() => exit?.click());
    expect(push).toHaveBeenCalledWith("/import?from=onboarding");
  });

  it("returns to cash mode on the import page", () => {
    render(<SampleOverviewPageView fromOnboarding mode="cash" />);
    const exit = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === en.calmOnboarding.sample.exit,
    );
    act(() => exit?.click());
    expect(push).toHaveBeenCalledWith("/import?mode=cash&from=onboarding");
  });
});
