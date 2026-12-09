import type { FastifyBaseLogger } from 'fastify';

type Log = Pick<FastifyBaseLogger, 'info' | 'error' | 'fatal'>;

export interface ShutdownDeps {
  /** Closes the HTTP server and the database pool, in that order. */
  close: () => Promise<void>;
  logger: Log;
  exit: (code: number) => void;
  /** F-08: exit anyway if closing has not finished by then (a stuck request or connection). */
  forceExitAfterMs?: number;
}

/**
 * Builds the shutdown routine used for SIGINT/SIGTERM and fatal errors. It runs once: a second
 * signal while closing does not start another close. Exit code 0 only when a signal closed cleanly.
 */
export function createShutdown({ close, logger, exit, forceExitAfterMs = 10_000 }: ShutdownDeps) {
  let started = false;
  return async (reason: string, exitCode = 0): Promise<void> => {
    if (started) return;
    started = true;
    logger.info({ reason }, 'Shutting down');
    const force = setTimeout(() => {
      logger.error({ reason, forceExitAfterMs }, 'Shutdown did not finish in time; forcing exit');
      exit(1);
    }, forceExitAfterMs);
    force.unref?.();
    try {
      await close();
      clearTimeout(force);
      exit(exitCode);
    } catch (error) {
      clearTimeout(force);
      logger.error({ err: error }, 'Shutdown failed');
      exit(1);
    }
  };
}

type ProcessEvents = Pick<NodeJS.Process, 'on'>;

/**
 * F-08: a rejected promise nobody handled, or an exception nobody caught, leaves the process in an
 * unknown state. Log it and shut down with exit code 1; Docker (`restart: unless-stopped`) starts a fresh one.
 */
export function installProcessHandlers(proc: ProcessEvents, logger: Log, shutdown: (reason: string, exitCode?: number) => Promise<void>): void {
  proc.on('SIGINT', () => void shutdown('SIGINT'));
  proc.on('SIGTERM', () => void shutdown('SIGTERM'));
  proc.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection');
    void shutdown('unhandledRejection', 1);
  });
  proc.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    void shutdown('uncaughtException', 1);
  });
}
