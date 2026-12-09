import { pino, type DestinationStream, type Logger } from 'pino';
import type { AppConfig } from '../config/env.js';

/** One logger shared by Fastify and background services. Secrets in headers are redacted. */
export function createLogger(config: Pick<AppConfig, 'logLevel' | 'nodeEnv'>, destination?: DestinationStream): Logger {
  const options = {
    level: config.logLevel,
    redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
    ...(config.nodeEnv === 'development' && !destination ? { transport: { target: 'pino-pretty' } } : {}),
  };
  // `destination` lets tests read exactly what production would write.
  return destination ? pino(options, destination) : pino(options);
}
