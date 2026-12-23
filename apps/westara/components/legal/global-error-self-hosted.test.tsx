/**
 * @vitest-environment happy-dom
 *
 * The error page has no providers, so it learns from the page it replaces
 * whether the install is self-hosted. It must keep that answer once its own
 * <html> has replaced the old one.
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: () => undefined,
}));

import GlobalError from "@/app/global-error";

const LEGAL = /\/(?:[a-z]{2}\/)?(?:privacy|imprint)\b/;

function FailedPage({ deployment }: { deployment?: string }) {
  return createElement(
    "html",
    { lang: "de", "data-captain-deployment": deployment },
    createElement("body", null, "page"),
  );
}

function errorPage(message = "boom"): ReactNode {
  return createElement(GlobalError, {
    error: new Error(message),
    reset: () => undefined,
  });
}

let root: Root | null = null;

function show(node: ReactNode) {
  act(() => {
    root ??= createRoot(document);
    root.render(node);
  });
}

describe("error page that replaces a failed page", () => {
  beforeAll(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
  });

  it("shows no Westara GbR links on a self-hosted install, also after an update", () => {
    show(createElement(FailedPage, { deployment: "sovereign" }));
    show(errorPage());
    expect(document.body.textContent).toContain("Something went wrong");
    expect(document.documentElement.outerHTML).not.toMatch(LEGAL);

    show(errorPage("boom again"));
    expect(document.body.textContent).toContain("boom again");
    expect(document.documentElement.outerHTML).not.toMatch(LEGAL);
  });

  it("shows the links in the hosted app", () => {
    show(createElement(FailedPage));
    show(errorPage());
    expect(document.documentElement.outerHTML).toMatch(LEGAL);
  });

  it("takes over a server-rendered error page without a mismatch", () => {
    const onRecoverableError = vi.fn();
    const html = renderToString(errorPage());
    expect(html).toMatch(LEGAL);
    document.documentElement.innerHTML = html
      .replace(/^<html[^>]*>/, "")
      .replace(/<\/html>$/, "");
    document.documentElement.lang = "en";
    document.documentElement.dataset.captainDeployment = "sovereign";
    act(() => {
      root = hydrateRoot(document, errorPage(), { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(document.documentElement.outerHTML).not.toMatch(LEGAL);
  });
});
