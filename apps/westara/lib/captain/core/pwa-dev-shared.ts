/** Self-destructing service worker served in development instead of public/sw.js */
export const DEV_NOOP_SERVICE_WORKER = `self.addEventListener("install",function(e){self.skipWaiting();});
self.addEventListener("activate",function(e){e.waitUntil((async function(){
var keys=await caches.keys();
await Promise.all(keys.map(function(k){return caches.delete(k);}));
await self.registration.unregister();
})());});`;

/** Next.js dev debug-channel sessionStorage prefix — preserve on `?dev_reset=1`. */
export const NEXT_DEBUG_CHANNEL_STORAGE_PREFIX = "__next_debug_channel:";

/**
 * Pre-hydration dev cleanup only — no reloads, no chunk listeners.
 * Default dev is Turbopack; production SW is never registered here.
 * If HMR chunk loops appear, fall back to `pnpm dev:webpack`.
 */
export const PWA_DEV_PURGE_SCRIPT = `(function(){try{if("serviceWorker"in navigator){navigator.serviceWorker.getRegistrations().then(function(regs){return Promise.all(regs.map(function(r){return r.unregister();}));}).catch(function(){});}if("caches"in window){caches.keys().then(function(keys){return Promise.all(keys.map(function(k){return caches.delete(k);}));}).catch(function(){});}if(location.search.indexOf("dev_reset=1")>=0){try{var keep=[];var p=${JSON.stringify(NEXT_DEBUG_CHANNEL_STORAGE_PREFIX)};for(var i=0;i<sessionStorage.length;i++){var sk=sessionStorage.key(i);if(sk&&sk.indexOf(p)===0)keep.push({k:sk,v:sessionStorage.getItem(sk)});}sessionStorage.clear();for(var j=0;j<keep.length;j++)sessionStorage.setItem(keep[j].k,keep[j].v);var u=new URL(location.href);u.searchParams.delete("dev_reset");history.replaceState(null,"",u.pathname+u.search+u.hash);}catch(x){}}}catch(e){}})();`;

/** @deprecated Use PWA_DEV_PURGE_SCRIPT — kept for proxy/tests that referenced the key name. */
export const DEV_SW_BLOCKING_SCRIPT = PWA_DEV_PURGE_SCRIPT;

/** @deprecated Use PWA_DEV_PURGE_SCRIPT — chunk auto-recovery removed (caused reload loops). */
export const PWA_DEV_BOOTSTRAP_SCRIPT = PWA_DEV_PURGE_SCRIPT;

/** Detect Turbopack/webpack chunk load failures — used by unit tests / docs only. */
export const DEV_CHUNK_LOAD_ERROR_PATTERN = /Failed to load chunk/i;

/** HMR chunk paths that rotate during hot reload. */
export const DEV_HMR_CHUNK_PATTERN =
  /hmr-client|hot-update|react-refresh-utils/i;

export function isDevHmrChunkContext(context: string): boolean {
  return DEV_HMR_CHUNK_PATTERN.test(context);
}

export function isDevChunkLoadRecoveryError(
  reason: unknown,
  message?: string,
): boolean {
  const msg = message ?? "";
  const ctx = [
    msg,
    reason &&
    typeof reason === "object" &&
    "request" in reason &&
    reason.request != null
      ? String(reason.request)
      : "",
  ].join(" ");

  if (
    reason &&
    typeof reason === "object" &&
    "name" in reason &&
    reason.name === "ChunkLoadError"
  ) {
    if (isDevHmrChunkContext(ctx)) return false;
    return true;
  }

  if (DEV_CHUNK_LOAD_ERROR_PATTERN.test(msg)) {
    if (isDevHmrChunkContext(ctx)) return false;
    return true;
  }

  return false;
}
