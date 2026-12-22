import {
  CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY,
  CAPTAIN_SIDEBAR_COMFORT_VIEWPORT,
  CAPTAIN_SIDEBAR_MIN_VIEWPORT,
} from "@/lib/captain/theme/sidebar-preference";

/**
 * Pre-paint: set `data-captain-sidebar-collapsed` when SSR had no cookie.
 * Priority matches `resolveCaptainSidebarCollapsedNow` (dataset already set →
 * leave it; else localStorage; else compact md viewport).
 */
export function buildSidebarBootstrapScriptSource(): string {
  return `(function(){try{var r=document.documentElement;var d=r.dataset.captainSidebarCollapsed;if(d==="0"||d==="1")return;var v=null;try{v=localStorage.getItem(${JSON.stringify(CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY)})}catch(e){}if(v!=="0"&&v!=="1"){var w=window.innerWidth;v=(w>=${CAPTAIN_SIDEBAR_MIN_VIEWPORT}&&w<${CAPTAIN_SIDEBAR_COMFORT_VIEWPORT})?"1":"0"}r.dataset.captainSidebarCollapsed=v}catch(e){}})();`;
}

export const CAPTAIN_SIDEBAR_BOOTSTRAP_SCRIPT =
  buildSidebarBootstrapScriptSource();
