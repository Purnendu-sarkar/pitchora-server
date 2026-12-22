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

const envSchema = z.object({
  PORT: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(1).max(65535).default(5000),
  ),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: postgresUrlSchema,
  DIRECT_URL: postgresUrlSchema,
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

export const env = parsedEnv.data;
