/**
 * Open the mobile account sheet (bar avatar) from elsewhere — e.g. nav drawer.
 * Desktop uses the dropdown; this event is a no-op if no listener is mounted.
 */

export const CAPTAIN_OPEN_ACCOUNT_MENU_EVENT = "captain:open-account-menu";

export function openCaptainAccountMenu(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAPTAIN_OPEN_ACCOUNT_MENU_EVENT));
}
