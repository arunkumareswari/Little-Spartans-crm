import type { FastifyBaseLogger } from 'fastify';

/**
 * Runs the WhatsApp send queue every few seconds inside the API process. One pass at a time (the next pass is
 * timed from the end of the last), errors are logged and never stop the loop. Several API processes are safe:
 * rows are claimed with SKIP LOCKED.
 */
export class WhatsappSenderLoop {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> | null = null;
  private stopped = false;

  constructor(
    private readonly pass: () => Promise<number>,
    private readonly intervalMs: number,
    private readonly logger: Pick<FastifyBaseLogger, 'error'>,
  ) {}

  start(): void {
    if (this.intervalMs <= 0) return;
    this.schedule();
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.pass()
        .catch((err: unknown) => this.logger.error({ err }, 'whatsapp sender pass failed'))
        .finally(() => {
          this.running = null;
          this.schedule();
        });
    }, this.intervalMs);
    this.timer.unref();
  }

  /** Stops the loop and waits for a pass in progress to finish. */
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.running;
  }
}
