import { Resend } from "resend";
import { env } from "./env";

let resendClient: Resend | null = null;

export function isResendConfigured(): boolean {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export function getResend(): Resend {
  if (!env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is required");
  }

  if (!resendClient) {
    resendClient = new Resend(env.RESEND_API_KEY);
  }

  return resendClient;
}

export async function pingResend(): Promise<string> {
  const client = getResend();

  // Lightweight API call to verify credentials and connectivity.
  const result = await client.domains.list();

  if (result.error) {
    throw new Error(result.error.message);
  }

  return "ok";
}
