import fs from 'node:fs';
import dotenv from 'dotenv';
import { defineConfig } from 'vitest/config';

const envFile = fs.existsSync('.env.test') ? '.env.test' : '.env.test.example';
const testEnv = dotenv.parse(fs.readFileSync(envFile));

export default defineConfig({
  test: {
    environment: 'node',
    env: { ...testEnv, NODE_ENV: 'test' },
    globalSetup: './tests/globalSetup.js',
    // All API suites share one test database.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
