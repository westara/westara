import { z } from "zod";

import { PASSKEY_NAME_MAX_LENGTH } from "@/lib/auth/passkey-shared";

const encoded = (max: number) => z.string().min(1).max(max);

/** Shape only. The WebAuthn library checks what is inside. */
const credentialFields = {
  id: encoded(2_048),
  rawId: encoded(2_048),
  type: z.literal("public-key"),
  authenticatorAttachment: z.string().max(40).nullish(),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
};

export const passkeySignInSchema = z
  .object({
    response: z.object({
      ...credentialFields,
      response: z.object({
        clientDataJSON: encoded(8_192),
        authenticatorData: encoded(8_192),
        signature: encoded(4_096),
        userHandle: z.string().max(256).nullish(),
      }),
    }),
  })
  .strict();

export const passkeyAddSchema = z
  .object({
    name: z.string().max(200).optional(),
    response: z.object({
      ...credentialFields,
      response: z.object({
        clientDataJSON: encoded(8_192),
        attestationObject: encoded(65_536),
        transports: z.array(z.string().max(40)).max(10).optional(),
      }),
    }),
  })
  .strict();

/** The authenticator code, when two-factor is on. */
export const passkeyProofSchema = z
  .object({
    totpCode: z.string().max(40).optional(),
    recovery: z.boolean().optional(),
  })
  .strict();

export const passkeyRenameSchema = z
  .object({ name: z.string().trim().min(1).max(PASSKEY_NAME_MAX_LENGTH) })
  .strict();

export type PasskeySignInResponse = z.infer<
  typeof passkeySignInSchema
>["response"];
export type PasskeyAddResponse = z.infer<typeof passkeyAddSchema>["response"];
