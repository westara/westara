/** Session `userId` has no `users` row (deleted, or not visible yet). */
export function isProfileNotFoundError(
  err: unknown,
): err is Error & { message: "PROFILE_NOT_FOUND" } {
  return err instanceof Error && err.message === "PROFILE_NOT_FOUND";
}
