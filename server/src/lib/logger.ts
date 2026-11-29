import { pino, type Logger } from 'pino';
import type { AppConfig } from '../config/env.js';

/** One logger shared by Fastify and background services. Secrets in headers are redacted. */
export function createLogger(config: AppConfig): Logger {
  return pino({
    level: config.logLevel,
    redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
    ...(config.nodeEnv === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
  });
}
