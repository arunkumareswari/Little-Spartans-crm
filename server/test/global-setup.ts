import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

/**
 * Applies pending migrations to the dedicated test database once per run.
 * Uses `migrate deploy` (non-destructive); each test file truncates its own
 * data via `resetDatabase()` in test/helpers.ts.
 *
 * R2-02: migrations, truncation and test setup use the owner connection (TEST_DATABASE_URL);
 * the API under test connects as the least-privilege role `ls_app`. Its password is random per
 * run and reaches the test files as TEST_APP_DATABASE_URL.
 */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/ls_test?schema=public';
  if (!/test/i.test(url)) {
    throw new Error(`Refusing to use a database whose URL does not contain "test": ${url}`);
  }
  process.env.TEST_DATABASE_URL = url;
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });

  const password = randomBytes(24).toString('hex'); // hex only: safe inside the SQL literal below
  const owner = new PrismaClient({ datasourceUrl: url });
  try {
    await owner.$executeRawUnsafe(`ALTER ROLE ls_app PASSWORD '${password}'`);
  } finally {
    await owner.$disconnect();
  }
  const app = new URL(url);
  app.username = 'ls_app';
  app.password = password;
  process.env.TEST_APP_DATABASE_URL = app.toString();
}
