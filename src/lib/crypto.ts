import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { authConfig } from "./env";

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function secretsMatch(received: string, expected: string) {
  return timingSafeEqual(
    Buffer.from(digest(received), "hex"),
    Buffer.from(digest(expected), "hex"),
  );
}

function emailKey() {
  return createHash("sha256")
    .update("gradmy-outbox:v1\0")
    .update(authConfig().secret)
    .digest();
}

export function encryptEmail(payload: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", emailKey(), nonce);
  const ciphertext = Buffer.concat([
    cipher.update(payload, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString(
    "base64url",
  );
}

export function decryptEmail(payload: string) {
  const bytes = Buffer.from(payload, "base64url");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    emailKey(),
    bytes.subarray(0, 12),
  );
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([
    decipher.update(bytes.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
