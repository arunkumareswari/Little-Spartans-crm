import { z } from 'zod';
import { ROLES, type RoleName } from '../core/permissions.js';

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const csv = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().url(),
  WEB_ORIGINS: z.string().default('http://localhost:5173').transform(csv),
  /** Public URL of the web app, used in invite and reset links. */
  APP_BASE_URL: z.string().url().default('http://localhost:5173').transform((v) => v.replace(/\/+$/, '')),
  /** Server secret for hashing one-time codes and links. 32+ random characters. */
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
  /** 32 random bytes, base64. Encrypts TOTP secrets and (later) coach KYC fields. */
  FIELD_ENCRYPTION_KEY: z.string().min(40, 'FIELD_ENCRYPTION_KEY must be 32 bytes, base64-encoded'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 30).default(24 * 7),
  PARENT_SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 90).default(24 * 30),
  MFA_REQUIRED_ROLES: z
    .string()
    .default('ADMIN,SUPER_COACH')
    .transform(csv)
    .pipe(z.array(z.enum(ROLES))),
  PASSWORD_MIN_LENGTH: z.coerce.number().int().min(8).max(64).default(8),
  LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
  /** CC-03: every request from one IP, checked before the session is looked up. High, because a centre's staff can share one IP. */
  RATE_LIMIT_PER_IP_PER_MINUTE: z.coerce.number().int().min(1).default(1200),
  /** CC-03: requests per signed-in user (anonymous requests: per IP). */
  RATE_LIMIT_PER_USER_PER_MINUTE: z.coerce.number().int().min(1).default(300),
  COOKIE_SECURE: booleanString.optional(),
  /** Folder for uploaded files (check-in photos). Keep it outside the web root and back it up. */
  UPLOAD_DIR: z.string().default('./uploads'),
  /** Shared rate-limit counters (CC-02). Set it when more than one API process runs; without it each process counts on its own. */
  REDIS_URL: z.string().url().optional(),
  /** Outgoing email. Leave SMTP_HOST empty until there is a mailbox: nothing is emailed then. */
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASSWORD: z.string().default(''),
  /** The sender, for example "Little Spartans <no-reply@example.com>". */
  MAIL_FROM: z.string().trim().default(''),
  /** Meta Graph API version for WhatsApp Cloud API calls. */
  WHATSAPP_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v23.0'),
  /** Seconds between passes of the WhatsApp send queue; 0 turns the sender off (e.g. on a second API process). */
  WHATSAPP_SENDER_INTERVAL_SECONDS: z.coerce.number().int().min(0).max(3600).default(5),
});

export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  logLevel: string;
  databaseUrl: string;
  webOrigins: string[];
  appBaseUrl: string;
  authSecret: string;
  fieldEncryptionKey: string;
  sessionTtlHours: number;
  parentSessionTtlHours: number;
  mfaRequiredRoles: RoleName[];
  passwordMinLength: number;
  loginRateLimitPerMinute: number;
  ipRateLimitPerMinute: number;
  userRateLimitPerMinute: number;
  cookieSecure: boolean;
  uploadDir: string;
  redisUrl: string | null;
  smtp: { host: string; port: number; user: string; password: string; from: string } | null;
  whatsappGraphVersion: string;
  whatsappSenderIntervalSeconds: number;
};

/** Parses and validates process.env once at startup. Fails fast on bad config. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const e = parsed.data;
  if (e.SMTP_HOST && !(e.SMTP_USER && e.SMTP_PASSWORD && e.MAIL_FROM)) {
    throw new Error('Invalid environment configuration: SMTP_HOST is set, so SMTP_USER, SMTP_PASSWORD and MAIL_FROM are needed too');
  }
  return {
    nodeEnv: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    databaseUrl: e.DATABASE_URL,
    webOrigins: e.WEB_ORIGINS,
    appBaseUrl: e.APP_BASE_URL,
    authSecret: e.AUTH_SECRET,
    fieldEncryptionKey: e.FIELD_ENCRYPTION_KEY,
    sessionTtlHours: e.SESSION_TTL_HOURS,
    parentSessionTtlHours: e.PARENT_SESSION_TTL_HOURS,
    mfaRequiredRoles: e.MFA_REQUIRED_ROLES,
    passwordMinLength: e.PASSWORD_MIN_LENGTH,
    loginRateLimitPerMinute: e.LOGIN_RATE_LIMIT_PER_MINUTE,
    ipRateLimitPerMinute: e.RATE_LIMIT_PER_IP_PER_MINUTE,
    userRateLimitPerMinute: e.RATE_LIMIT_PER_USER_PER_MINUTE,
    // Secure cookies by default in production; can be overridden explicitly.
    cookieSecure: e.COOKIE_SECURE ?? e.NODE_ENV === 'production',
    uploadDir: e.UPLOAD_DIR,
    redisUrl: e.REDIS_URL ?? null,
    smtp: e.SMTP_HOST ? { host: e.SMTP_HOST, port: e.SMTP_PORT, user: e.SMTP_USER, password: e.SMTP_PASSWORD, from: e.MAIL_FROM } : null,
    whatsappGraphVersion: e.WHATSAPP_GRAPH_VERSION,
    whatsappSenderIntervalSeconds: e.WHATSAPP_SENDER_INTERVAL_SECONDS,
  };
}
