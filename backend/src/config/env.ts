import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  PUBLIC_SITE_URL: z.string().url().default("http://127.0.0.1:4173"),
  API_BASE_URL: z.string().url().default("http://localhost:4000"),

  // Database
  DATABASE_URL: z.string().min(1),
  // Separate direct URL for migrations (bypasses pgBouncer in production)
  DIRECT_URL: z.string().optional(),

  // Cache
  REDIS_URL: z.string().min(1).optional(),

  // Auth
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default("7d"),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default("30d"),

  // Rate limiting
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_WINDOW: z.string().default("1 minute"),

  // Cloudinary
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_UPLOAD_FOLDER: z.string().default("boi-stn"),

  // Supabase
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default("boi-stn-media"),

  // Email (Resend / SendGrid)
  EMAIL_PROVIDER: z.enum(["resend", "sendgrid", "smtp", "none"]).default("none"),
  RESEND_API_KEY: z.string().optional(),
  SENDGRID_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().email().default("noreply@boistanwrld.com"),
  EMAIL_FROM_NAME: z.string().default("BOI ST#N"),

  // Error tracking
  SENTRY_DSN: z.string().optional(),

  // Analytics
  ANALYTICS_ENABLED: z.string().default("true").transform((v) => v === "true"),

  // Admin
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
});

// Treat empty variables (e.g. REDIS_URL="" on Railway) as "not set",
// so optional settings don't fail validation and crash the server.
const rawEnv = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined && value.trim() !== "")
);

export const env = envSchema.parse(rawEnv);
export const isProduction = env.NODE_ENV === "production";
export const isDevelopment = env.NODE_ENV === "development";
export const isTest = env.NODE_ENV === "test";
