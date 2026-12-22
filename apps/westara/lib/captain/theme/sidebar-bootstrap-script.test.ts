import { describe, expect, it } from "vitest";

import { CAPTAIN_SIDEBAR_COLLAPSED_COOKIE } from "@/lib/captain/theme/shell-html-props-shared";
import {
  buildSidebarBootstrapScriptSource,
  CAPTAIN_SIDEBAR_BOOTSTRAP_SCRIPT,
} from "@/lib/captain/theme/sidebar-bootstrap-script";
import {
  CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY,
  CAPTAIN_SIDEBAR_COMFORT_VIEWPORT,
  CAPTAIN_SIDEBAR_MIN_VIEWPORT,
} from "@/lib/captain/theme/sidebar-preference";

describe("sidebar bootstrap script", () => {
  it("reads storage then compact viewport when SSR left dataset unset", () => {
    const src = buildSidebarBootstrapScriptSource();
    expect(src).toContain(CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY);
    expect(src).toContain(String(CAPTAIN_SIDEBAR_MIN_VIEWPORT));
    expect(src).toContain(String(CAPTAIN_SIDEBAR_COMFORT_VIEWPORT));
    expect(src).toContain("dataset.captainSidebarCollapsed");
    expect(src).toContain('d==="0"||d==="1"');
    expect(CAPTAIN_SIDEBAR_BOOTSTRAP_SCRIPT).toBe(src);
  });

  it("does not rewrite a cookie already stamped on <html>", () => {
    expect(CAPTAIN_SIDEBAR_COLLAPSED_COOKIE).toBe("captain-sidebar-collapsed");
    expect(CAPTAIN_SIDEBAR_BOOTSTRAP_SCRIPT).toContain(
      'if(d==="0"||d==="1")return',
    );
  });
});
