/**
 * A passkey device in software, for tests: a real P-256 key, real signatures,
 * and every field a dishonest browser could change.
 */
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";

import type {
  PasskeyAddResponse,
  PasskeySignInResponse,
} from "@/lib/validations/passkeys";

const b64 = (data: Uint8Array | string) =>
  Buffer.from(data).toString("base64url");
const sha256 = (data: Uint8Array | string) =>
  createHash("sha256").update(data).digest();

const PRESENT = 0x01;
const VERIFIED = 0x04;
const HAS_KEY = 0x40;

type Ceremony = {
  challenge: string;
  origin: string;
  rpId: string;
  /** The device checked face, fingerprint or PIN. */
  verified?: boolean;
  counter?: number;
};

export function createPasskeyDevice() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const credentialId = randomBytes(32);
  const id = b64(credentialId);
  let userHandle = "";

  const clientData = (type: string, { challenge, origin }: Ceremony) =>
    Buffer.from(
      JSON.stringify({ type, challenge, origin, crossOrigin: false }),
    );

  function authenticatorData(input: Ceremony, extra: Buffer | null): Buffer {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(input.counter ?? 0);
    const flags =
      PRESENT |
      (input.verified === false ? 0 : VERIFIED) |
      (extra ? HAS_KEY : 0);
    return Buffer.concat([
      sha256(input.rpId),
      Buffer.from([flags]),
      counter,
      extra ?? Buffer.alloc(0),
    ]);
  }

  return {
    id,
    create(input: Ceremony & { userHandle: string }): PasskeyAddResponse {
      userHandle = input.userHandle;
      const jwk = publicKey.export({ format: "jwk" });
      // COSE key as CBOR: EC2, ES256, P-256, x, y.
      const cose = Buffer.concat([
        Buffer.from("a5010203262001215820", "hex"),
        Buffer.from(jwk.x ?? "", "base64url"),
        Buffer.from("225820", "hex"),
        Buffer.from(jwk.y ?? "", "base64url"),
      ]);
      const authData = authenticatorData(
        input,
        Buffer.concat([
          Buffer.alloc(16),
          Buffer.from([0, credentialId.length]),
          credentialId,
          cose,
        ]),
      );
      // {fmt: "none", attStmt: {}, authData}
      const attestationObject = Buffer.concat([
        Buffer.from("a363666d74646e6f6e656761747453746d74a068", "hex"),
        Buffer.from("authData"),
        Buffer.from([0x58, authData.length]),
        authData,
      ]);
      return {
        id,
        rawId: id,
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64(clientData("webauthn.create", input)),
          attestationObject: b64(attestationObject),
          transports: ["internal"],
        },
      };
    },
    get(input: Ceremony & { userHandle?: string }): PasskeySignInResponse {
      const client = clientData("webauthn.get", input);
      const authData = authenticatorData(input, null);
      return {
        id,
        rawId: id,
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64(client),
          authenticatorData: b64(authData),
          signature: b64(
            sign(
              "sha256",
              Buffer.concat([authData, sha256(client)]),
              privateKey,
            ),
          ),
          userHandle: input.userHandle ?? userHandle,
        },
      };
    },
  };
}
