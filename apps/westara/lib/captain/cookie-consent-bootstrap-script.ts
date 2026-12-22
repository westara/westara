/**
 * Pre-hydration product cookie banner (LCP on /login, /register).
 *
 * The banner is server-rendered. Two tiny inline scripts keep it correct
 * before React hydrates:
 * - Head bootstrap: read-only. A valid stored choice sets
 *   `data-captain-consent="stored"` on <html>; CSS hides the banner, so
 *   returning visitors never see it flash.
 * - Click handler: only clicks on the banner's `data-captain-consent-choice`
 *   buttons count. Writes the same value as `writeProductCookieConsent`,
 *   hides the banner, and dispatches the same change event. It stands down
 *   once the banner has hydrated (React `onClick` owns the click).
 */
import { MARKETING_COOKIE_CONSENT_KEY } from "@captain/marketing-shared";

import {
  CAPTAIN_CONSENT_STORED_ATTR,
  PRODUCT_COOKIE_CONSENT_CHANGE_EVENT,
} from "@/lib/captain/cookie-consent";

/** On each banner button: "essential" | "all". */
export const CAPTAIN_CONSENT_CHOICE_ATTR = "data-captain-consent-choice";
/** On <html>: the banner has hydrated; the inline click handler stands down. */
export const CAPTAIN_CONSENT_READY_ATTR = "data-captain-consent-ready";
/** Expando on the native click event the inline handler already handled. */
const HANDLED_FLAG = "captainConsentHandled";

/** True when the inline handler already wrote this click (hydration gap). */
export function wasConsentClickHandledByBootstrap(event: Event): boolean {
  return (event as Event & { [HANDLED_FLAG]?: boolean })[HANDLED_FLAG] === true;
}

export function buildConsentBootstrapScriptSource(): string {
  const key = JSON.stringify(MARKETING_COOKIE_CONSENT_KEY);
  const attr = JSON.stringify(CAPTAIN_CONSENT_STORED_ATTR);
  return `(function(){try{var v=null;try{v=localStorage.getItem(${key})}catch(e){}if(v==="essential"||v==="all")document.documentElement.setAttribute(${attr},"stored")}catch(e){}})();`;
}

export function buildConsentClickScriptSource(): string {
  const key = JSON.stringify(MARKETING_COOKIE_CONSENT_KEY);
  const stored = JSON.stringify(CAPTAIN_CONSENT_STORED_ATTR);
  const choice = JSON.stringify(CAPTAIN_CONSENT_CHOICE_ATTR);
  const ready = JSON.stringify(CAPTAIN_CONSENT_READY_ATTR);
  const event = JSON.stringify(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT);
  return `(function(){try{document.addEventListener("click",function(e){var r=document.documentElement;if(r.hasAttribute(${ready}))return;var t=e.target;var b=t&&t.closest?t.closest("[${CAPTAIN_CONSENT_CHOICE_ATTR}]"):null;if(!b||!b.closest(".captain-cookie-consent"))return;var v=b.getAttribute(${choice});if(v!=="essential"&&v!=="all")return;e.${HANDLED_FLAG}=true;try{localStorage.setItem(${key},v)}catch(x){}r.setAttribute(${stored},"stored");window.dispatchEvent(new CustomEvent(${event},{detail:v}))})}catch(e){}})();`;
}

export const CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT =
  buildConsentBootstrapScriptSource();
export const CAPTAIN_CONSENT_CLICK_SCRIPT = buildConsentClickScriptSource();
