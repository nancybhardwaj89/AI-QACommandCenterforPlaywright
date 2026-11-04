import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * The Command Center lives at <framework>/command-center/backend/src, so the
 * existing Playwright framework is three levels up. Everything the backend does
 * — discovery, execution, artifact serving — is rooted there. The framework is
 * never copied or mirrored.
 */
export const FRAMEWORK_ROOT = path.resolve(here, '..', '..', '..');
export const CC_ROOT = path.resolve(here, '..', '..');

dotenv.config({ path: path.join(FRAMEWORK_ROOT, '.env') });

function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(FRAMEWORK_ROOT, p);
}

export const paths = {
  frameworkRoot: FRAMEWORK_ROOT,
  ccRoot: CC_ROOT,
  playwrightConfig: path.join(FRAMEWORK_ROOT, 'playwright.config.ts'),
  packageJson: path.join(FRAMEWORK_ROOT, 'package.json'),
  testsDir: path.join(FRAMEWORK_ROOT, 'tests'),
  allureResults: path.join(FRAMEWORK_ROOT, 'allure-results'),
  allureReport: path.join(FRAMEWORK_ROOT, 'allure-report'),
  playwrightReport: path.join(FRAMEWORK_ROOT, 'playwright-report'),
  testResults: path.join(FRAMEWORK_ROOT, 'test-results'),
  liveReporter: path.join(CC_ROOT, 'runner', 'live-reporter.cjs'),
  suitesConfig: path.join(CC_ROOT, 'config', 'suites.json'),
  environmentsConfig: path.join(CC_ROOT, 'config', 'environments.json'),
  runEvents: path.join(CC_ROOT, '.runs'),
  dataDir: path.join(CC_ROOT, 'data'),
};

export const config = {
  port: Number(process.env.CC_PORT ?? 4000),
  allurePort: Number(process.env.CC_ALLURE_PORT ?? 4010),
  maxConcurrentRuns: Number(process.env.CC_MAX_CONCURRENT_RUNS ?? 1),
  databaseUrl: resolveFromRoot(
    process.env.DATABASE_URL ?? path.join('command-center', 'data', 'command-center.db')
  ),
  ai: {
    provider: (process.env.AI_PROVIDER ?? 'none').toLowerCase(),
    // Left empty when unset: each provider supplies its own default, so a
    // provider never receives a model id belonging to a different vendor.
    model: process.env.AI_MODEL ?? '',
    baseUrl: process.env.AI_BASE_URL ?? '',
    anthropicKey: process.env.ANTHROPIC_API_KEY ?? '',
    openaiKey: process.env.OPENAI_API_KEY ?? '',
    groqKey: process.env.GROQ_API_KEY ?? '',
    azureEndpoint: process.env.AZURE_OPENAI_ENDPOINT ?? '',
    azureKey: process.env.AZURE_OPENAI_API_KEY ?? '',
    azureDeployment: process.env.AZURE_OPENAI_DEPLOYMENT ?? '',
  },
};

for (const dir of [paths.runEvents, paths.dataDir, path.dirname(config.databaseUrl)]) {
  fs.mkdirSync(dir, { recursive: true });
}

/** npm is a .cmd shim on Windows; spawning the bare name fails there. */
export const NPM_CMD = process.platform === 'win32' ? 'npm.cmd' : 'npm';
export const NPX_CMD = process.platform === 'win32' ? 'npx.cmd' : 'npx';
