import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShutdown, installProcessHandlers } from './process-lifecycle.js';

const logger = () => ({ info: vi.fn(), error: vi.fn(), fatal: vi.fn() });

describe('F-08 graceful shutdown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('closes and exits 0 on a signal', async () => {
    const exit = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    await createShutdown({ close, logger: logger(), exit })('SIGTERM');
    expect(close).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('forces exit 1 after 10 seconds when closing hangs', async () => {
    const exit = vi.fn();
    const log = logger();
    void createShutdown({ close: () => new Promise<void>(() => {}), logger: log, exit })('SIGTERM');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(log.error).toHaveBeenCalled();
  });

  it('exits 1 when closing fails, and runs only once for repeated signals', async () => {
    const exit = vi.fn();
    const close = vi.fn().mockRejectedValue(new Error('pool'));
    const shutdown = createShutdown({ close, logger: logger(), exit });
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(close).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(exit).toHaveBeenCalledOnce();
  });
});

describe('F-08 crash handlers', () => {
  it.each(['unhandledRejection', 'uncaughtException'] as const)('logs %s as fatal and shuts down with exit code 1', (event) => {
    const proc = new EventEmitter();
    const log = logger();
    const shutdown = vi.fn().mockResolvedValue(undefined);
    installProcessHandlers(proc as unknown as NodeJS.Process, log, shutdown);
    proc.emit(event, new Error('boom'));
    expect(log.fatal).toHaveBeenCalledOnce();
    expect(shutdown).toHaveBeenCalledExactlyOnceWith(event, 1);
  });

  it('shuts down cleanly on SIGTERM and SIGINT', () => {
    const proc = new EventEmitter();
    const shutdown = vi.fn().mockResolvedValue(undefined);
    installProcessHandlers(proc as unknown as NodeJS.Process, logger(), shutdown);
    proc.emit('SIGTERM');
    proc.emit('SIGINT');
    expect(shutdown.mock.calls).toEqual([['SIGTERM'], ['SIGINT']]);
  });
});
