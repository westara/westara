/**
 * @vitest-environment happy-dom
 */
import { MARKETING_COOKIE_CONSENT_KEY } from "@captain/marketing-shared";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  CAPTAIN_CONSENT_STORED_ATTR,
  PRODUCT_COOKIE_CONSENT_CHANGE_EVENT,
  resetProductCookieConsent,
} from "@/lib/captain/cookie-consent";
import {
  CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT,
  CAPTAIN_CONSENT_CLICK_SCRIPT,
  CAPTAIN_CONSENT_READY_ATTR,
  wasConsentClickHandledByBootstrap,
} from "@/lib/captain/cookie-consent-bootstrap-script";

function run(source: string) {
  new Function(source)();
}

const html = () => document.documentElement;

afterEach(() => {
  window.localStorage.clear();
  html().removeAttribute(CAPTAIN_CONSENT_STORED_ATTR);
  html().removeAttribute(CAPTAIN_CONSENT_READY_ATTR);
  document.body.innerHTML = "";
});

describe("consent head bootstrap", () => {
  it("reads only the consent key and never writes storage", () => {
    const src = CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT;
    expect(src).toContain(JSON.stringify(MARKETING_COOKIE_CONSENT_KEY));
    expect(src.match(/localStorage\.\w+/g)).toEqual(["localStorage.getItem"]);
    expect(src.match(/getItem\(/g)).toHaveLength(1);
    expect(src).not.toMatch(
      /setItem|removeItem|sessionStorage|document\.cookie|<script|src=/,
    );
  });

  it.each(["essential", "all"])("marks <html> for stored %s", (value) => {
    window.localStorage.setItem(MARKETING_COOKIE_CONSENT_KEY, value);
    run(CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT);
    expect(html().getAttribute(CAPTAIN_CONSENT_STORED_ATTR)).toBe("stored");
  });

  it.each([null, "", "track-everything", "ALL"])(
    "ignores missing or invalid value %s and writes nothing",
    (value) => {
      if (value !== null) {
        window.localStorage.setItem(MARKETING_COOKIE_CONSENT_KEY, value);
      }
      const before = JSON.stringify({ ...window.localStorage });
      run(CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT);
      expect(html().hasAttribute(CAPTAIN_CONSENT_STORED_ATTR)).toBe(false);
      expect(JSON.stringify({ ...window.localStorage })).toBe(before);
    },
  );
});

describe("consent inline click handler", () => {
  let events: unknown[] = [];
  let handled: boolean[] = [];

  beforeAll(() => {
    run(CAPTAIN_CONSENT_CLICK_SCRIPT);
    window.addEventListener(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT, (event) =>
      events.push((event as CustomEvent).detail),
    );
    document.addEventListener("click", (event) =>
      handled.push(wasConsentClickHandledByBootstrap(event)),
    );
  });

  afterEach(() => {
    events = [];
    handled = [];
  });

  function mountBanner() {
    document.body.innerHTML = `
      <div class="captain-cookie-consent" data-testid="product-cookie-consent">
        <p id="body-text">Cookies <a id="privacy" href="#">Privacy</a></p>
        <button id="essential" data-captain-consent-choice="essential"><span id="inner">Essential</span></button>
        <button id="all" data-captain-consent-choice="all">All</button>
      </div>
      <button id="outside" data-captain-consent-choice="all">Elsewhere</button>
      <button id="login">Log in</button>`;
  }

  const click = (id: string) =>
    (document.getElementById(id) as HTMLElement).click();

  it.each([
    ["essential", "essential"],
    ["inner", "essential"],
    ["all", "all"],
  ])("click on #%s stores %s, hides, and dispatches once", (id, value) => {
    mountBanner();
    click(id);
    expect(window.localStorage.getItem(MARKETING_COOKIE_CONSENT_KEY)).toBe(
      value,
    );
    expect(html().getAttribute(CAPTAIN_CONSENT_STORED_ATTR)).toBe("stored");
    expect(events).toEqual([value]);
    expect(handled).toEqual([true]);
  });

  it.each(["body-text", "privacy", "outside", "login"])(
    "click on #%s is never consent",
    (id) => {
      mountBanner();
      click(id);
      expect(
        window.localStorage.getItem(MARKETING_COOKIE_CONSENT_KEY),
      ).toBeNull();
      expect(html().hasAttribute(CAPTAIN_CONSENT_STORED_ATTR)).toBe(false);
      expect(events).toEqual([]);
      expect(handled).toEqual([false]);
    },
  );

  it("stands down once the banner has hydrated", () => {
    mountBanner();
    html().setAttribute(CAPTAIN_CONSENT_READY_ATTR, "");
    click("all");
    expect(
      window.localStorage.getItem(MARKETING_COOKIE_CONSENT_KEY),
    ).toBeNull();
    expect(events).toEqual([]);
    expect(handled).toEqual([false]);
  });
});

describe("resetProductCookieConsent", () => {
  it("removes the stored marker so the banner shows again", () => {
    window.localStorage.setItem(MARKETING_COOKIE_CONSENT_KEY, "all");
    run(CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT);
    expect(html().hasAttribute(CAPTAIN_CONSENT_STORED_ATTR)).toBe(true);

    resetProductCookieConsent();

    expect(html().hasAttribute(CAPTAIN_CONSENT_STORED_ATTR)).toBe(false);
    expect(
      window.localStorage.getItem(MARKETING_COOKIE_CONSENT_KEY),
    ).toBeNull();
  });
});
