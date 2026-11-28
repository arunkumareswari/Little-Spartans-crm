import { execSync } from 'node:child_process';

/**
 * Applies pending migrations to the dedicated test database once per run.
 * Uses `migrate deploy` (non-destructive); each test file truncates its own
 * data via `resetDatabase()` in test/helpers.ts.
 */
export default function setup(): void {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/ls_test?schema=public';
  if (!/test/i.test(url)) {
    throw new Error(`Refusing to use a database whose URL does not contain "test": ${url}`);
  }
  process.env.TEST_DATABASE_URL = url;
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
}
