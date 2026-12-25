import "server-only";

import type { Adapter, AdapterUser } from "next-auth/adapters";

import { isSovereign } from "@/lib/deployment/mode";

/** Thrown by the wrapped adapter when something tries to add a user on a self-hosted install. */
export const SOVEREIGN_ACCOUNT_CREATION_BLOCKED =
  "SOVEREIGN_ACCOUNT_CREATION_BLOCKED";

/**
 * Self-hosted (sovereign) installs sign in with email + password only.
 * Magic links (they would send email and can create users) and any OAuth
 * provider are refused there; SaaS is untouched.
 */
export function sovereignBlocksAuthProvider(
  provider: string | null | undefined,
): boolean {
  return isSovereign() && provider !== "credentials";
}

type CreateUser = NonNullable<Adapter["createUser"]>;

/**
 * Wrap adapter.createUser: on a self-hosted install NextAuth may never insert
 * a user, whatever REGISTRATION_ENABLED says. Accounts come from the admin
 * CLIs (create-sovereign-admin, add-household-member).
 */
export function wrapAuthAdapterSovereignCreateUser(adapter: Adapter): Adapter {
  const inner = adapter.createUser;
  if (!inner) return adapter;
  const createUser: CreateUser = async (user: AdapterUser) => {
    if (isSovereign()) {
      throw new Error(SOVEREIGN_ACCOUNT_CREATION_BLOCKED);
    }
    return inner(user);
  };
  return { ...adapter, createUser };
}
