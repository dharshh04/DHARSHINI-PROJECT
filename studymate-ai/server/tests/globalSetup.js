import { execSync } from 'node:child_process';
import fs from 'node:fs';
import dotenv from 'dotenv';

/** Apply migrations to the test database once before the suites run. */
export default function setup() {
  const envFile = fs.existsSync('.env.test') ? '.env.test' : '.env.test.example';
  const { DATABASE_URL, UPLOAD_DIR } = dotenv.parse(fs.readFileSync(envFile));
  if (!/test/i.test(DATABASE_URL ?? '')) {
    throw new Error('Refusing to run tests: DATABASE_URL in .env.test must point at a database whose name contains "test".');
  }
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL } });

  return () => {
    if (UPLOAD_DIR && UPLOAD_DIR.includes('test')) fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  };
}
