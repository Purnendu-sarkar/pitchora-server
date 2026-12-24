import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ quiet: true });

const postgresUrlSchema = z
  .string()
  .trim()
  .min(1, "Database connection URL is required")
  .refine(
    (value) =>
      value.startsWith("postgres://") || value.startsWith("postgresql://"),
    "Must be a valid PostgreSQL connection URL (postgres:// or postgresql://)",
  );

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const optionalUrlString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().url().optional(),
);

const optionalPositiveInt = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.coerce.number().int().min(1).max(65535).optional(),
);

const booleanFromString = z.preprocess(
  (value) => {
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "" || normalized === "true") return true;
      if (normalized === "false") return false;
    }
    return value;
  },
  z.boolean().default(true),
);

const envSchema = z.object({
  PORT: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(1).max(65535).default(5000),
  ),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),
  SERVER_PUBLIC_URL: optionalUrlString,
  DATABASE_URL: postgresUrlSchema,
  DIRECT_URL: postgresUrlSchema,
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters long"),
  GOOGLE_CLIENT_ID: optionalNonEmptyString,
  GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
  GOOGLE_REDIRECT_URI: optionalUrlString,
  CLOUDINARY_CLOUD_NAME: optionalNonEmptyString,
  CLOUDINARY_API_KEY: optionalNonEmptyString,
  CLOUDINARY_API_SECRET: optionalNonEmptyString,
  SSLCOMMERZ_STORE_ID: optionalNonEmptyString,
  SSLCOMMERZ_STORE_PASSWORD: optionalNonEmptyString,
  SSLCOMMERZ_IS_SANDBOX: booleanFromString,
  BREVO_API_KEY: optionalNonEmptyString,
  SMTP_HOST: optionalNonEmptyString,
  SMTP_PORT: optionalPositiveInt,
  SMTP_USER: optionalNonEmptyString,
  SMTP_PASS: optionalNonEmptyString,
  MAIL_FROM: optionalNonEmptyString,
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Invalid environment variables:");
  for (const issue of parsedEnv.error.issues) {
    const field = issue.path.join(".") || "env";
    console.error(`  - ${field}: ${issue.message}`);
  }
  process.exit(1);
}

const rawEnv = parsedEnv.data;

export const env = {
  ...rawEnv,
  SERVER_PUBLIC_URL: (
    rawEnv.SERVER_PUBLIC_URL ?? `http://localhost:${rawEnv.PORT}`
  ).replace(/\/+$/, ""),
};

export const isGoogleOAuthConfigured = Boolean(
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI,
);

export const isCloudinaryConfigured = Boolean(
  env.CLOUDINARY_CLOUD_NAME &&
    env.CLOUDINARY_API_KEY &&
    env.CLOUDINARY_API_SECRET,
);

export const isSslcommerzConfigured = Boolean(
  env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD,
);

export const isBrevoConfigured = Boolean(
  env.BREVO_API_KEY && (env.MAIL_FROM || env.SMTP_USER),
);

export const isSmtpTransportConfigured = Boolean(
  env.SMTP_HOST &&
    env.SMTP_PORT &&
    env.SMTP_USER &&
    env.SMTP_PASS &&
    env.MAIL_FROM,
);

export const isSmtpConfigured = isBrevoConfigured || isSmtpTransportConfigured;
