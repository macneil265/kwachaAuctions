import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../config/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getKey(): Buffer {
  if (!env.AUTH_IDENTITY_ENCRYPTION_KEY) {
    throw new Error("AUTH_IDENTITY_ENCRYPTION_KEY is required to store OAuth provider tokens");
  }

  const key = Buffer.from(env.AUTH_IDENTITY_ENCRYPTION_KEY, "base64");
  if (key.length !== 32) {
    throw new Error("AUTH_IDENTITY_ENCRYPTION_KEY must decode to 32 bytes");
  }

  return key;
}

export function encryptSecret(value: string | null | undefined): string | null {
  if (!value) return null;

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString("base64")}.${authTag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptSecret(value: string | null | undefined): string | null {
  if (!value) return null;

  const [ivPart, authTagPart, encryptedPart] = value.split(".");
  if (!ivPart || !authTagPart || !encryptedPart) {
    throw new Error("Encrypted value format is invalid");
  }

  const decipher = createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivPart, "base64"));
  decipher.setAuthTag(Buffer.from(authTagPart, "base64"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(encryptedPart, "base64")), decipher.final()]);
  return decrypted.toString("utf8");
}
