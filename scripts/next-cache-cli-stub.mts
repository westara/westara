/**
 * Stand-in for `next/cache` inside bundled CLI scripts
 * (packaging/start9/bundle-scripts.mjs aliases it for create-sovereign-admin).
 *
 * Outside a Next.js request, revalidateTag/revalidatePath throw
 * "Invariant: static generation store missing". A CLI has no Next cache to
 * bust, so these are no-ops here. Never import this from app code.
 */

export function revalidateTag(): void {}

export function revalidatePath(): void {}

export function updateTag(): void {}

export function refresh(): void {}

export function unstable_cache<T extends (...args: never[]) => unknown>(
  fn: T,
): T {
  return fn;
}

export function unstable_noStore(): void {}
