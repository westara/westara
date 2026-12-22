import { WESTARA_BRAND, westaraPwaIconSrc } from "@captain/brand-shared";

/**
 * Splash B · Falz (2026-10-16).
 * Inline-only cold-start splash: CSS + markup + two tiny scripts; the only
 * request is the same-origin official Kranich WebP. Gate runs in <head> before first paint; timeline runs as
 * the first <body> child. The React node (SplashB) removes itself afterwards.
 *
 * Every full document load of a captain route shows it (login, refresh, home-screen
 * open). Soft navigations do not: the gate script runs only while the browser
 * parses HTML. There is no seen-flag.
 */

/** Hard cap: a splash that never opens its gate starts fading in time to be gone by this many ms. */
export const SPLASH_CAP_MS = 8000;
export const SPLASH_FADE_MS = 450;
export const SPLASH_FADE_REDUCED_MS = 150;
/** Width ease once the gate opens. */
export const SPLASH_BAR_MS = 350;
/** Still time at full, after that ease, before the fade. */
export const SPLASH_HOLD_MS = 250;
/** Wait-creep ceiling. The fill approaches this and does not reach it. */
export const SPLASH_CREEP_CAP = 90;
/** Time constant for the wait creep. */
export const SPLASH_CREEP_TAU_MS = 3100;

/**
 * Captain (app) route prefixes, i.e. the top-level segments of app/(captain).
 * The gate is an inline <head> script in the root layout (it must run before
 * first paint), so it skips every other route (/login, /register, /kuendigen,
 * /ops, /invite, …). proxy.ts uses the same list for the onboarding document gate.
 */
export const SPLASH_APP_ROUTE_PREFIXES = [
  "/accounts",
  "/bridge",
  "/budget",
  "/cash",
  "/fleet",
  "/help",
  "/import",
  "/intelligence",
  "/log",
  "/radar",
  "/reports",
  "/settings",
] as const;

/** Routes whose splash waits for the page's own data milestone (Übersicht). */
export const SPLASH_DATA_ROUTE_PREFIXES = ["/bridge"] as const;

export function isSplashAppRoute(pathname: string): boolean {
  return SPLASH_APP_ROUTE_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/** Pure gate (mirrors the inline script; unit-tested). */
export function shouldShowSplash(pathname = "/bridge"): boolean {
  return isSplashAppRoute(pathname);
}

/**
 * <head> gate: sets html[data-wst-splash="on"] on every cold start of a
 * captain route (see SPLASH_APP_ROUTE_PREFIXES). No storage.
 */
export function buildSplashGateScript(): string {
  const bridge = SPLASH_DATA_ROUTE_PREFIXES[0];
  return `try{var a=${JSON.stringify(SPLASH_APP_ROUTE_PREFIXES)},q=location.pathname,i=0;for(;i<a.length;i++)if(q===a[i]||q.indexOf(a[i]+"/")===0){document.documentElement.setAttribute("data-wst-splash","on");if(q===${JSON.stringify(bridge)}||q.indexOf(${JSON.stringify(bridge)}+"/")===0)document.documentElement.setAttribute("data-wst-splash-wait","data");break}}catch(e){}`;
}

/**
 * Timeline (first <body> child of the ROOT layout, so it paints with the first
 * HTML bytes, before the captain layout's auth/data awaits resolve).
 * Real stages, bar never goes down:
 *   15 % first paint (rAF) · 35 % wst:shell (captain layout streamed = session
 *   resolved) · 55 % fonts.ready · 80 % wst:data (Übersicht HTML streamed, only
 *   while hydration is still ahead) · 100 % when ready AND (data, if waiting).
 * Between stages the fill eases toward SPLASH_CREEP_CAP and stays under it.
 * On the real gate it eases to 100 %, holds, then fades. Reduced motion skips
 * the creep and the hold. Abort and the hard cap fade at once, so a stuck
 * splash is gone by SPLASH_CAP_MS. While "on", everything else in <body> is
 * visibility:hidden (inert: no Tab/AT reach); during the fade
 * (data-wst-splash=fade) the page is visible underneath.
 * Progressbar semantics via aria-valuenow, stepped so the creep is quiet.
 */
export const SPLASH_TIMELINE_SCRIPT = `(function(){var d=document.documentElement,n=document.getElementById("wst-splash");if(!n||d.getAttribute("data-wst-splash")!=="on")return;var r=matchMedia("(prefers-reduced-motion: reduce)").matches,f=r?${SPLASH_FADE_REDUCED_MS}:${SPLASH_FADE_MS},b=n.querySelector("[data-bar]"),w=d.getAttribute("data-wst-splash-wait")==="data",p=0,x=0,A=!w,Y=0,ann=-1,last=-1,cap=${SPLASH_CREEP_CAP};n.setAttribute("aria-busy","true");function s(v){if(!(v>p))return;p=v>100?100:v;b.style.width=p+"%";var a=Math.round(p);if(a===100||a>=ann+10){ann=a;n.setAttribute("aria-valuenow",String(a))}}function S(){s(35)}function D(){A=1;if(Y)c();else s(80)}function R(){Y=1;c()}function un(){removeEventListener("wst:shell",S);removeEventListener("wst:data",D);removeEventListener("wst:ready",R);removeEventListener("wst:splash-abort",end)}function fade(){d.setAttribute("data-wst-splash","fade");n.setAttribute("aria-busy","false");n.style.pointerEvents="none";n.style.transition="opacity "+f+"ms cubic-bezier(.22,1,.36,1)";n.style.opacity="0";setTimeout(function(){d.setAttribute("data-wst-splash","done");dispatchEvent(new Event("wst:splash-done"))},f)}function end(){if(x)return;x=1;un();fade()}function c(){if(!(A&&Y)||x)return;x=1;un();if(!r){b.style.transition="width ${SPLASH_BAR_MS}ms cubic-bezier(.22,1,.36,1)";void b.offsetWidth}s(100);if(r)fade();else setTimeout(fade,${SPLASH_BAR_MS + SPLASH_HOLD_MS})}function tick(now){if(x)return;var t=typeof now==="number"?now:Date.now();if(last<0)last=t;var dt=t-last;if(dt>80)dt=80;if(dt<0)dt=0;last=t;if(p<cap){var next=p+(cap-p)*(1-Math.exp(-dt/${SPLASH_CREEP_TAU_MS}));if(next>cap-0.4)next=cap-0.4;if(next>p)s(next)}requestAnimationFrame(tick)}requestAnimationFrame(function(){s(15)});if(!r)requestAnimationFrame(tick);document.fonts&&document.fonts.ready.then(function(){s(55)});addEventListener("wst:shell",S);addEventListener("wst:data",D);addEventListener("wst:ready",R);addEventListener("wst:splash-abort",end);if(window.__wstS)S();if(window.__wstD)D();setTimeout(end,${SPLASH_CAP_MS - 50}-f)})();`;

/** Inline milestone scripts (run as their HTML streams in, no hydration needed). */
export const SPLASH_SHELL_MILESTONE_SCRIPT = `window.__wstS=1;dispatchEvent(new Event("wst:shell"))`;
export const SPLASH_DATA_MILESTONE_SCRIPT = `window.__wstD=1;dispatchEvent(new Event("wst:data"))`;

const SPLASH_DARK_BG = WESTARA_BRAND.plateDark.toLowerCase();
const SPLASH_DARK_TRACK = `${WESTARA_BRAND.onPlateDark.toLowerCase()}1f`;

export const SPLASH_CSS = `#wst-splash{display:none}html[data-wst-splash=on] #wst-splash,html[data-wst-splash=fade] #wst-splash{display:flex}html[data-wst-splash=on] body>:not(#wst-splash):not(style):not(script){visibility:hidden}#wst-splash{--g:var(--captain-gold,#a9862d);--splash-mark:178px;--splash-mark:min(220px,52vw,34svh);position:fixed;inset:0;z-index:2147483000;box-sizing:border-box;flex-direction:column;align-items:center;justify-content:center;gap:clamp(12px,2.6svh,22px);padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));background:radial-gradient(60% 60% at 50% 30%,color-mix(in srgb,var(--background,#fdfaf4) 60%,#fff),var(--background,#f5f1e9) 70%) var(--background,#fdfaf4);overflow:hidden;contain:strict}@media (min-width:1100px) and (min-height:700px){#wst-splash{--splash-mark:min(260px,24vw,30svh)}}html.dark #wst-splash{--g:var(--captain-gold,#d4af37);background:var(--background,${SPLASH_DARK_BG})}html.dark #wst-splash>b{display:none}#wst-splash>b{position:absolute;left:50%;top:50%;width:70vmax;height:70vmax;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--g) 14%,transparent),transparent 70%);pointer-events:none}#w-mark{position:relative;display:block;width:var(--splash-mark);max-width:100%;height:auto;aspect-ratio:1;object-fit:contain;flex-shrink:0;transform-origin:50% 50%;animation:wst-fold 1.3s cubic-bezier(.22,1,.36,1) .2s both}#wst-splash>span{position:relative;max-width:100%;font:420 clamp(20px,calc(var(--splash-mark)*.2),36px)/1 var(--font-inter),ui-sans-serif,system-ui,sans-serif;letter-spacing:-.018em;color:var(--g);text-align:center;animation:wst-in .5s cubic-bezier(.22,1,.36,1) .9s both}#wst-splash>s{position:relative;width:min(100%,var(--splash-mark));height:2px;border-radius:2px;background:#20191014;overflow:hidden;text-decoration:none;flex-shrink:0}html.dark #wst-splash>s{background:${SPLASH_DARK_TRACK}}#wst-splash [data-bar]{display:block;height:100%;width:0;border-radius:2px;background:linear-gradient(90deg,var(--g),var(--g) calc(100% - 12px),color-mix(in srgb,var(--g) 12%,transparent));transition:none}@keyframes wst-fold{from{transform:perspective(700px) rotate3d(.16,1,0,-150deg);opacity:0;filter:brightness(.6)}to{transform:none;opacity:1;filter:none}}@keyframes wst-in{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){#w-mark,#wst-splash>span{animation:none}#wst-splash [data-bar]{transition:none}}`;

/**
 * Transparent Kranich. Cream (light) or dark cacao (html.dark) shows through the mark.
 * An opaque dark plate is the dark-mode image, so it must not be the light splash.
 */
export const SPLASH_MARK_SRC = westaraPwaIconSrc(
  "/brand/westara-mark-splash.webp",
);

/** Static markup (official Kranich mark, wordmark, bar). Brand only, no translatable text. */
export const SPLASH_MARKUP = `<b></b><img id="w-mark" src="${SPLASH_MARK_SRC}" width="178" height="178" alt="" decoding="async" fetchpriority="high"><span>Westara</span><s><i data-bar></i></s>`;
