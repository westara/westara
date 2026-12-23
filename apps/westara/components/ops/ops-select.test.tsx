/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpsSelect } from "@/components/ops/ops-select";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("OpsSelect", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host = null;
    document.body.innerHTML = "";
  });

  it("renders selected flat option, aria-label, id, and type=button", () => {
    const onChange = vi.fn();
    act(() => {
      root?.render(
        <OpsSelect
          id="utm-destination"
          aria-label="Destination"
          value="plans"
          onValueChange={onChange}
          options={[
            { value: "www", label: "Homepage", description: "westara.io" },
            { value: "plans", label: "Plans", description: "westara.io/plans" },
          ]}
        />,
      );
    });

    const trigger = host?.querySelector<HTMLButtonElement>("#utm-destination");
    expect(trigger).not.toBeNull();
    expect(trigger?.type).toBe("button");
    expect(trigger?.getAttribute("aria-label")).toBe("Destination");
    expect(trigger?.textContent).toContain("Plans");
    expect(trigger?.disabled).toBe(false);
  });

  it("resolves selected option inside groups and falls back to placeholder", () => {
    const onChange = vi.fn();
    act(() => {
      root?.render(
        <OpsSelect
          id="audit-action"
          value="cron.run"
          onValueChange={onChange}
          options={[{ value: "", label: "All actions" }]}
          groups={[
            {
              label: "Cron",
              options: [{ value: "cron.run", label: "cron.run" }],
            },
          ]}
        />,
      );
    });

    const trigger = host?.querySelector<HTMLButtonElement>("#audit-action");
    expect(trigger?.textContent).toContain("cron.run");

    act(() => {
      root?.render(
        <OpsSelect
          id="audit-action"
          value="missing"
          placeholder="Choose action"
          disabled
          onValueChange={onChange}
          options={[{ value: "", label: "All actions" }]}
        />,
      );
    });

    const disabledTrigger =
      host?.querySelector<HTMLButtonElement>("#audit-action");
    expect(disabledTrigger?.textContent).toContain("Choose action");
    expect(disabledTrigger?.disabled).toBe(true);
  });

  it("opens portaled menu and fires onValueChange when selecting an option", () => {
    const onChange = vi.fn();
    act(() => {
      root?.render(
        <OpsSelect
          id="utm-channel"
          value="x"
          onValueChange={onChange}
          options={[
            { value: "x", label: "X", description: "social" },
            { value: "youtube", label: "YouTube", description: "social" },
          ]}
        />,
      );
    });

    const trigger = host?.querySelector<HTMLButtonElement>("#utm-channel");
    act(() => {
      trigger?.click();
    });

    const items = [
      ...document.body.querySelectorAll<HTMLElement>(
        '[data-slot="dropdown-menu-radio-item"]',
      ),
    ];
    expect(items.length).toBe(2);
    expect(items[1]?.textContent).toContain("YouTube");
    expect(items[1]?.textContent).toContain("social");

    act(() => {
      items[1]?.click();
    });

    expect(onChange).toHaveBeenCalledWith("youtube");
  });

  it("supports empty-string values for 'All' filter options", () => {
    const onChange = vi.fn();
    act(() => {
      root?.render(
        <OpsSelect
          id="ops-status-filter"
          value="open"
          onValueChange={onChange}
          options={[
            { value: "", label: "All statuses" },
            { value: "open", label: "Open" },
          ]}
        />,
      );
    });

    const trigger =
      host?.querySelector<HTMLButtonElement>("#ops-status-filter");
    expect(trigger?.textContent).toContain("Open");

    act(() => {
      trigger?.click();
    });

    const items = [
      ...document.body.querySelectorAll<HTMLElement>(
        '[data-slot="dropdown-menu-radio-item"]',
      ),
    ];
    expect(items[0]?.textContent).toContain("All statuses");

    act(() => {
      items[0]?.click();
    });
    expect(onChange).toHaveBeenCalledWith("");

    act(() => {
      root?.render(
        <OpsSelect
          id="ops-status-filter"
          value=""
          onValueChange={onChange}
          options={[
            { value: "", label: "All statuses" },
            { value: "open", label: "Open" },
          ]}
        />,
      );
    });
    expect(
      host?.querySelector<HTMLButtonElement>("#ops-status-filter")?.textContent,
    ).toContain("All statuses");
  });
});
