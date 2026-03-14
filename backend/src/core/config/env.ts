import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const optionalString = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}, z.string().optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),
  SKIP_EXTERNAL_SERVICES: z.string().optional().transform((value) => value === "true"),
  SUPABASE_URL: optionalString,
  SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  DATABASE_URL: optionalString,
  UPSTASH_REDIS_REST_URL: optionalString,
  UPSTASH_REDIS_REST_TOKEN: optionalString,
  CLOUDINARY_CLOUD_NAME: optionalString,
  CLOUDINARY_API_KEY: optionalString,
  CLOUDINARY_API_SECRET: optionalString,
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  LOG_DIR: optionalString.default("logs"),
  JWT_ACCESS_SECRET: optionalString,
  JWT_ACCESS_EXPIRES_IN: optionalString.default("15m"),
  JWT_REFRESH_SECRET: optionalString,
  JWT_REFRESH_EXPIRES_IN: optionalString.default("7d"),
  AUTH_IDENTITY_ENCRYPTION_KEY: optionalString,
  OAUTH_GOOGLE_CLIENT_ID: optionalString,
  OAUTH_GOOGLE_CLIENT_SECRET: optionalString,
  OAUTH_GOOGLE_REDIRECT_URI: optionalString,
  OAUTH_FACEBOOK_CLIENT_ID: optionalString,
  OAUTH_FACEBOOK_CLIENT_SECRET: optionalString,
  OAUTH_FACEBOOK_REDIRECT_URI: optionalString,
  PAYCHANGU_API_URL: z.string().url().default("https://api.paychangu.com"),
  PAYCHANGU_API_KEY: optionalString,
  PAYCHANGU_SECRET_KEY: optionalString,
  PAYCHANGU_WEBHOOK_SECRET: optionalString,
  PAYCHANGU_CHECKOUT_URL: optionalString,
  PAYCHANGU_RETURN_URL: optionalString,
  ESCROW_RELEASE_WINDOW_HOURS: z.coerce.number().int().min(1).max(168).optional(),
  DB_IP_FAMILY: z
    .preprocess((value) => {
      if (typeof value === "string" && value.trim() === "") {
        return undefined;
      }
      return value;
    }, z.coerce.number().int().min(0).max(6).optional())
    .default(4),
})
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && data.SKIP_EXTERNAL_SERVICES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "SKIP_EXTERNAL_SERVICES cannot be enabled in production",
        path: ["SKIP_EXTERNAL_SERVICES"],
      });
    }

    if (!data.SKIP_EXTERNAL_SERVICES && !data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "DATABASE_URL is required unless SKIP_EXTERNAL_SERVICES=true",
        path: ["DATABASE_URL"],
      });
    }

    if (!data.JWT_ACCESS_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "JWT_ACCESS_SECRET is required",
        path: ["JWT_ACCESS_SECRET"],
      });
    }

    if (!data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "JWT_REFRESH_SECRET is required",
        path: ["JWT_REFRESH_SECRET"],
      });
    }

    if (data.PAYCHANGU_RETURN_URL && !data.PAYCHANGU_CHECKOUT_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "PAYCHANGU_CHECKOUT_URL is required when PAYCHANGU_RETURN_URL is provided",
        path: ["PAYCHANGU_CHECKOUT_URL"],
      });
    }

    if (data.PAYCHANGU_CHECKOUT_URL) {
      const hasSecret = Boolean(data.PAYCHANGU_SECRET_KEY ?? data.PAYCHANGU_API_KEY);
      if (!hasSecret) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "PAYCHANGU_SECRET_KEY or PAYCHANGU_API_KEY is required when PAYCHANGU_CHECKOUT_URL is defined",
          path: ["PAYCHANGU_SECRET_KEY"],
        });
      }
      if (!data.PAYCHANGU_WEBHOOK_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "PAYCHANGU_WEBHOOK_SECRET is required when PayChangu checkout is enabled",
          path: ["PAYCHANGU_WEBHOOK_SECRET"],
        });
      }
    }

    const oauthConfigured = Boolean(
      (data.OAUTH_GOOGLE_CLIENT_ID && data.OAUTH_GOOGLE_CLIENT_SECRET && data.OAUTH_GOOGLE_REDIRECT_URI)
        || (data.OAUTH_FACEBOOK_CLIENT_ID && data.OAUTH_FACEBOOK_CLIENT_SECRET && data.OAUTH_FACEBOOK_REDIRECT_URI),
    );

    if (oauthConfigured && !data.AUTH_IDENTITY_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "AUTH_IDENTITY_ENCRYPTION_KEY is required when OAuth providers are enabled",
        path: ["AUTH_IDENTITY_ENCRYPTION_KEY"],
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
