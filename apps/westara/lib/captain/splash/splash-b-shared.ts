import { WESTARA_BRAND } from "@captain/brand-shared";

import { SPLASH_MARK_DATA } from "@/lib/captain/splash/splash-mark-data";
import { SPLASH_MARK_SRC } from "@/lib/captain/splash/splash-mark-shared";

/**
 * Opening screen: the crane alone. Light passes over it, each fold catches it
 * a moment later, and the crane glides to its place as the logo. No name, no bar.
 *
 * Consistent cadence: every fast-to-normal load takes one full pass of light
 * (SPLASH_BEAT_MS), then glides to the logo (SPLASH_LAND_MS). A slower load
 * continues shimmering softly and exits smoothly as soon as ready (no extra
 * full-beat quantum penalty — the fold shimmer cross-fades out during flight).
 *
 * The very first opening after sign-up starts close up instead, inside the
 * folds, and pulls back to the logo.
 *
 * Inline only: CSS, markup, two small scripts and a small crane. The sharp crane
 * picture is preloaded in <head>. The gate runs in <head> before first paint,
 * the timeline as the first <body> child (before DB/runtime Suspense awaits).
 * All movement is GPU-composited transform and opacity, aligned to
 * requestAnimationFrame on landing so hydration does not drop frames.
 *
 * Every full document load of a captain route shows it. Soft navigations do
 * not: the gate script runs only while the browser parses HTML.
 */

/** Hard cap: a splash that never opens its gate is gone by this many ms. */
export const SPLASH_CAP_MS = 8000;
/** Without a logo to land on (error page, scrolled away) it only fades. */
export const SPLASH_FADE_MS = 460;
export const SPLASH_FADE_REDUCED_MS = 150;
/** Guaranteed minimum first pass of light before gliding to the logo. */
export const SPLASH_BEAT_MS = 1250;
/** Full liquid shimmer cycle (slower than beat so slow loads breathe calmly). */
export const SPLASH_SHIMMER_MS = 2200;
/** The way from the middle of the screen to the logo. */
export const SPLASH_LAND_MS = 720;
export const SPLASH_FIRST_LAND_MS = 920;
/** The first opening is seen once, so a fast load may not cut it off. */
export const SPLASH_FIRST_MIN_MS = 1650;
/**
 * Width of the crane in the splash picture and in the logo picture, as a share
 * of each. Their quotient puts one exactly on top of the other.
 */
export const SPLASH_MARK_SHARE = 0.7884;
export const SPLASH_LOGO_SHARE = 0.746;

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
 * captain route (see SPLASH_APP_ROUTE_PREFIXES). A new account arrives with
 * `from=onboarding` in the address, which the app drops once it has settled:
 * that load alone is the first opening.
 */
export function buildSplashGateScript(): string {
  const bridge = SPLASH_DATA_ROUTE_PREFIXES[0];
  return `try{var a=${JSON.stringify(SPLASH_APP_ROUTE_PREFIXES)},q=location.pathname,i=0,h=document.documentElement;for(;i<a.length;i++)if(q===a[i]||q.indexOf(a[i]+"/")===0){h.setAttribute("data-wst-splash","on");if(q===${JSON.stringify(bridge)}||q.indexOf(${JSON.stringify(bridge)}+"/")===0)h.setAttribute("data-wst-splash-wait","data");if(/[?&]from=onboarding(&|$)/.test(location.search))h.setAttribute("data-wst-splash-first","1");break}}catch(e){}`;
}

/**
 * Timeline (first <body> child of the ROOT layout, so it paints with the first
 * HTML bytes, before the captain layout's auth/data awaits resolve).
 * Ends when the layout has hydrated (wst:ready) and, on the Übersicht, its HTML
 * is there (wst:data). While "on", everything else in <body> is
 * visibility:hidden (inert: no Tab/AT reach) but laid out, so the logo can be
 * measured. During "land" the page is visible underneath and the real logo
 * waits for the crane. Reduced motion, an abort and the hard cap only fade, and
 * do not wait for the light.
 */
export const SPLASH_TIMELINE_SCRIPT = `(function(){var d=document.documentElement,n=document.getElementById("wst-splash");if(!n||d.getAttribute("data-wst-splash")!=="on")return;var r=matchMedia("(prefers-reduced-motion: reduce)").matches,F=!r&&d.getAttribute("data-wst-splash-first")==="1",A=d.getAttribute("data-wst-splash-wait")!=="data",Y=0,x=0,t0=Date.now(),raf=typeof requestAnimationFrame==="function"?requestAnimationFrame:function(fn){fn()};n.setAttribute("aria-busy","true");function D(){A=1;c()}function R(){Y=1;c()}function un(){removeEventListener("wst:data",D);removeEventListener("wst:ready",R);removeEventListener("wst:splash-abort",end)}function leave(v,ms){d.setAttribute("data-wst-splash",v);n.setAttribute("aria-busy","false");n.style.pointerEvents="none";setTimeout(function(){d.setAttribute("data-wst-splash","done");dispatchEvent(new Event("wst:splash-done"))},ms)}function fade(){var f=r?${SPLASH_FADE_REDUCED_MS}:${SPLASH_FADE_MS};n.style.transition="opacity "+f+"ms cubic-bezier(.22,1,.36,1)";n.style.opacity="0";leave("fade",f)}function end(){if(x===2)return;x=2;un();fade()}function logo(){var l=document.querySelectorAll("[data-wst-logo] img"),i=0,q;for(;i<l.length;i++){q=l[i].getBoundingClientRect();if(q.width>0&&q.top>=0&&q.bottom<=innerHeight)return q}}function land(){if(x===2)return;var q=!r&&logo();if(!q){end();return}x=2;un();var w=n.querySelector("#w-fly"),m=n.querySelector("#w-cam"),b=w.getBoundingClientRect(),T=F?${SPLASH_FIRST_LAND_MS}:${SPLASH_LAND_MS},e=" "+T+"ms cubic-bezier(.32,.72,0,1)",k=q.width*${SPLASH_LOGO_SHARE}/(b.width*${SPLASH_MARK_SHARE}),dx=q.left+q.width/2-b.left-b.width/2,dy=q.top+q.height/2-b.top-b.height/2;if(F){m.style.transform=getComputedStyle(m).transform;m.style.animation="none";void m.offsetWidth}raf(function(){if(F){m.style.transition="transform"+e;m.style.transform="none"}w.style.transition="transform"+e;w.style.transform="translate("+dx+"px,"+dy+"px) scale("+k+")";leave("land",T)})}function c(){if(!(A&&Y)||x)return;x=1;var g=Date.now()-t0,left=r?0:(F?${SPLASH_FIRST_MIN_MS}:${SPLASH_BEAT_MS})-g;if(left>0)setTimeout(function(){raf(land)},left);else raf(land)}addEventListener("wst:data",D);addEventListener("wst:ready",R);addEventListener("wst:splash-abort",end);if(window.__wstD)D();setTimeout(end,${SPLASH_CAP_MS - 50 - SPLASH_FADE_MS})})();`;

/** Inline milestone script (runs as its HTML streams in, no hydration needed). */
export const SPLASH_DATA_MILESTONE_SCRIPT = `window.__wstD=1;dispatchEvent(new Event("wst:data"))`;

/** The five flat pieces of the crane, measured on the splash picture. */
const FOLDS: readonly { points: string; turn: number; delay: number }[] = [
  {
    points:
      "28.56% 32.68%,23.78% 36.29%,10.45% 40.45%,10.52% 38.99%,22.88% 28.50%,29.55% 31.84%",
    turn: 24,
    delay: 0,
  },
  {
    points:
      "25.47% 41.57%,28.56% 32.68%,29.55% 31.84%,39.55% 48.54%,33.67% 64.14%,34.64% 67.83%,34.95% 68.20%,34.15% 71.75%,33.75% 71.75%",
    turn: -12,
    delay: 0.13,
  },
  {
    points:
      "33.75% 71.84%,34.64% 67.83%,47.04% 35.30%,51.65% 35.30%,55.06% 44.23%,48.54% 47.90%,42.13% 53.56%,41.54% 54.68%,49.21% 58.33%,42.66% 71.91%",
    turn: 16,
    delay: 0.26,
  },
  {
    points:
      "49.85% 58.24%,61.89% 60.49%,64.27% 67.83%,65.73% 61.57%,67.13% 61.57%,64.94% 71.82%,56.22% 71.91%",
    turn: -26,
    delay: 0.38,
  },
  {
    points: "89.10% 28.13%,69.57% 59.55%,41.54% 54.68%,42.13% 53.56%",
    turn: 38,
    delay: 0.48,
  },
];

const FOLD_CSS = FOLDS.map(
  ({ points, turn, delay }, index) =>
    `#w-cam>u:nth-of-type(${index + 1}){clip-path:polygon(${points});--r:${turn}deg;--d:${delay}s}`,
).join("");

const SPLASH_DARK_BG = WESTARA_BRAND.plateDark.toLowerCase();

const SHIMMER = `${SPLASH_SHIMMER_MS / 1000}s`;

const LIVE = ["on", "fade", "land"]
  .map((state) => `html[data-wst-splash=${state}] #wst-splash`)
  .join(",");
const FIRST_ATTR = "[data-wst-splash-first]";
const FIRST = `html${FIRST_ATTR}`;
const LAND = "html[data-wst-splash=land]";

/** Same gold as the picture, for the close-up, where a picture would blur. */
const GOLD =
  "linear-gradient(90deg,#8e6a33 10.3%,#b58f4c 26%,#e4bf6f 56%,#c29b51 72%,#8f6a30 89%)";
/** Liquid champagne-gold sheen: soft warm core without harsh metallic dark strobe bands. */
const GLINT =
  "linear-gradient(90deg,transparent 0%,#ffd98200 18%,#f4cf7a38 36%,#fff3d48c 50%,#fffaf0b8 53%,#f4cf7a38 66%,#ffd98200 84%,transparent 100%)";

/**
 * On phones the crane has the size and place it has in the start picture iOS
 * shows first (`pwa-splash-*.png`), so nothing jumps between the two.
 * The mark is on screen in the very first frame: a dark page with nothing on it
 * reads as broken.
 */
export const SPLASH_CSS = `#wst-splash{display:none}${LIVE}{display:flex}html[data-wst-splash=on] body>:not(#wst-splash):not(style):not(script){visibility:hidden}#wst-splash{--m:min(220px,48.03vw,34svh);position:fixed;inset:0;z-index:2147483000;align-items:center;justify-content:center;overflow:hidden;contain:strict}@media (min-width:1100px) and (min-height:700px){#wst-splash{--m:min(260px,24vw,30svh)}}#wst-splash>b{position:absolute;inset:0;background:radial-gradient(60% 50% at 50% 48%,color-mix(in srgb,var(--background,#fdfaf4) 55%,#fff),transparent) var(--background,#fdfaf4)}html.dark #wst-splash>b{background:radial-gradient(60% 50% at 50% 48%,color-mix(in srgb,var(--background,${SPLASH_DARK_BG}) 93%,var(--captain-gold,#d4af37)),transparent) var(--background,${SPLASH_DARK_BG})}#w-fly{position:relative;flex-shrink:0;width:var(--m);aspect-ratio:1;backface-visibility:hidden}html[data-wst-splash=on] #w-fly,${LAND} #w-fly{will-change:transform}html[data-wst-splash=on] #wst-splash>b,${LAND} #wst-splash>b{will-change:opacity}html[data-wst-splash=on] #w-cam>u>i{will-change:transform}#w-cam,#w-cam>*{position:absolute;inset:0}#w-mark{width:100%;height:100%;object-fit:contain;background:url(${SPLASH_MARK_DATA}) center/contain no-repeat}#w-cam>u::before,#w-cam>u::after{content:"";position:absolute;inset:0;opacity:0;animation:w-dim ${SHIMMER} ease-in-out calc(var(--d) - var(--e,.12s)) infinite}#w-cam>u::before{background:#3b2108}#w-cam>u::after{background:#ffe6a8;animation-name:w-glow}#w-cam>u>i{position:absolute;top:-40%;left:-64%;width:64%;height:180%;background:${GLINT};animation:w-glint ${SHIMMER} cubic-bezier(.37,0,.63,1) calc(var(--d) - var(--e,.12s)) infinite both}${FOLD_CSS}@keyframes w-glint{0%{transform:rotate(var(--r))}72%,100%{transform:translateX(265%) rotate(var(--r))}}@keyframes w-dim{0%,72%,100%{opacity:0}26%{opacity:.14}}@keyframes w-glow{0%,14%,72%,100%{opacity:0}42%{opacity:.22}}${FIRST} #wst-splash{--m:min(170vw,1100px)}${FIRST} #w-mark{opacity:0}${FIRST} #w-cam>u{background:${GOLD};--e:.3s}${FIRST} #w-cam{transform-origin:41.6% 54.5%;animation:w-cam 8s cubic-bezier(.2,.3,.3,1) both}@keyframes w-cam{from{transform:translate(4%,-3%) rotate(-15deg) scale(1.75)}to{transform:rotate(-9deg) scale(1.45)}}${LAND} #wst-splash>b{opacity:0;transition:opacity .56s cubic-bezier(.22,1,.36,1) .06s}${LAND} #w-cam>u{opacity:0;transition:opacity .34s ease-out}${LAND}${FIRST_ATTR} #w-mark{opacity:1;transition:opacity .24s ease-out}${LAND}${FIRST_ATTR} #w-cam>u{transition-delay:.18s}${LAND} [data-wst-logo] img{opacity:0}@media (prefers-reduced-motion:reduce){#w-cam,#w-cam>u>i,#w-cam>u::before,#w-cam>u::after{animation:none!important}#w-cam>u>i{visibility:hidden}}`;

/** Static markup: background, crane, and one glint per fold. */
export const SPLASH_MARKUP = `<b></b><div id="w-fly"><div id="w-cam"><img id="w-mark" src="${SPLASH_MARK_SRC}" width="220" height="220" alt="" decoding="async" fetchpriority="high">${"<u><i></i></u>".repeat(FOLDS.length)}</div></div>`;
