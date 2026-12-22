import {
  deriveWestaraBuildIdentity,
  type WestaraBuildIdentity,
} from "@/lib/captain/about/westara-build-identity";

/**
 * Values inlined by next.config.ts `env` at build time.
 * Direct `process.env.NEXT_PUBLIC_*` reads so Next can replace them.
 */
export function readWestaraBuildIdentity(): WestaraBuildIdentity {
  return deriveWestaraBuildIdentity({
    packageVersion: process.env.NEXT_PUBLIC_WESTARA_PACKAGE_VERSION,
    buildDate: process.env.NEXT_PUBLIC_WESTARA_BUILD_DATE,
    commitSha: process.env.NEXT_PUBLIC_WESTARA_GIT_COMMIT,
  });
}
