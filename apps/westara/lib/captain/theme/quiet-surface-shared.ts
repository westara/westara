/**
 * Clean Light funnel surfaces — shared by auth conversion and onboarding.
 *
 * Visual tokens + utilities live in `app/globals.css`:
 *   --captain-quiet-surface-light | --captain-quiet-surface-dark
 *   --captain-elevated-panel-bg | --captain-elevated-panel-shadow
 *   .captain-quiet-atmosphere | .captain-elevated-panel
 *
 * Prefer these class names over one-off glass/grid backgrounds so day mode
 * cannot drift between sign-up and first-run setup.
 */

/** Full-page / full-column ground (cream day · navy night). */
export const CAPTAIN_QUIET_ATMOSPHERE_CLASS = "captain-quiet-atmosphere";

/**
 * Solid elevated card — hairline + soft lift + whisper gold edge.
 * Also applied via CSS alias to `.onboarding-panel` and `.marketing-auth-card`.
 */
export const CAPTAIN_ELEVATED_PANEL_CLASS = "captain-elevated-panel";

/** Onboarding page ground — same recipe as CAPTAIN_QUIET_ATMOSPHERE_CLASS. */
export const ONBOARDING_ATMOSPHERE_CLASS = "onboarding-atmosphere";

/** Onboarding main step card. */
export const ONBOARDING_PANEL_CLASS = "onboarding-panel";
