import { randomUUID } from 'node:crypto';
import { repo } from '../db/repo.js';
import { discoverFramework, loadSuites, suiteForTags, testsForSuite } from '../framework/discovery.js';
import { DEFAULT_OPTIONS } from '../execution/runner.js';
import type { RunRecord, TestResultRecord, TestStatus } from '../types.js';

/**
 * Seeds clearly-labelled demo history so Trends, Flaky detection and Failure
 * Intelligence have something to show before a real run exists.
 *
 * Every row is written with `is_demo = 1`. The UI renders a "Demo Data" badge
 * wherever such a row appears, and the whole set can be deleted in one call.
 * Demo results are never presented as real executions.
 *
 * The *tests* are the real ones discovered from the framework; only the
 * outcomes are synthetic, so the demo data is consistent with the actual suite.
 */

const DEMO_ERRORS: { message: string; stack: string }[] = [
  {
    message:
      'TimeoutError: locator.click: Timeout 30000ms exceeded.\nCall log:\n  - waiting for getByRole(\'button\', { name: \'Finish\' })',
    stack: 'at OverviewPage.clickFinishButton (pages/OverviewPage.ts:32:24)',
  },
  {
    message:
      'Error: expect(received).toBe(expected)\n\nExpected: "Checkout: Overview"\nReceived: "Checkout: Your Information"',
    stack: 'at tests/OverviewPage.Spec.ts:18:22',
  },
  {
    message: 'Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at https://www.saucedemo.com/',
    stack: 'at LoginPage.goTologin (pages/LoginPage.ts:36:25)',
  },
  {
    message:
      'Error: strict mode violation: getByText(\'Products\') resolved to 2 elements',
    stack: 'at ProductsPage.getPageTitle (pages/ProductsPage.ts:42:35)',
  },
];

/** Deterministic pseudo-random so repeated seeding produces the same history. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export async function seedDemoData(): Promise<number> {
  if (repo.hasDemoData()) return 0;

  const snapshot = await discoverFramework();
  if (!snapshot.ok || snapshot.tests.length === 0) return 0;

  const suites = loadSuites().filter((s) => !s.custom && s.id !== 'all');
  const project = snapshot.projects[0] ?? 'Google Chrome';
  const environments = ['QA', 'QA', 'UAT', 'QA', 'Staging'];
  const random = rng(20260923);

  // Tests that will misbehave, so flaky detection and grouping have signal.
  const allTests = snapshot.tests;
  const flakyTest = allTests.find((t) => t.file.includes('Overview')) ?? allTests[0];
  const persistentTest = allTests.find((t) => t.file.includes('YourInformation')) ?? allTests[1] ?? allTests[0];

  let created = 0;
  const RUNS = 12;
  const now = Date.now();

  for (let i = RUNS - 1; i >= 0; i--) {
    const suite = suites[i % suites.length];
    const tests = testsForSuite(snapshot, suite);
    if (!tests.length) continue;

    const startedAt = now - (i + 1) * 6 * 60 * 60 * 1000 - Math.floor(random() * 90 * 60 * 1000);
    const runId = randomUUID();
    const environment = environments[i % environments.length];

    const results: TestResultRecord[] = [];
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    let flaky = 0;
    let durationMs = 0;

    for (const t of tests) {
      const duration = 1500 + Math.floor(random() * 6000);
      durationMs += duration;

      let status: TestStatus = 'passed';
      let retry = 0;

      const isFlakyTest = t.key === flakyTest?.key;
      const isPersistent = t.key === persistentTest?.key;

      if (isPersistent && i <= 4) {
        // A test that has been broken for the five most recent runs.
        status = 'failed';
      } else if (isFlakyTest) {
        const roll = random();
        if (roll < 0.35) status = 'failed';
        else if (roll < 0.6) { status = 'passed'; retry = 1; }
      } else if (random() < 0.06) {
        status = 'failed';
      }

      const errorSource =
        status === 'failed'
          ? DEMO_ERRORS[(isPersistent ? 1 : isFlakyTest ? 0 : Math.floor(random() * DEMO_ERRORS.length)) % DEMO_ERRORS.length]
          : null;

      if (status === 'passed') { passed++; if (retry > 0) flaky++; }
      else if (status === 'failed') failed++;
      else skipped++;

      results.push({
        runId,
        testKey: t.key,
        title: t.title,
        titlePath: t.titlePath.join(' > '),
        file: t.file,
        line: t.line,
        project,
        tags: t.tags,
        suite: suiteForTags(t.tags, loadSuites()),
        status,
        expectedStatus: 'passed',
        outcome: status === 'passed' && retry > 0 ? 'flaky' : status === 'passed' ? 'expected' : 'unexpected',
        duration,
        retry,
        errorMessage: errorSource?.message ?? null,
        errorStack: errorSource?.stack ?? null,
        steps: [],
        attachments: [],
        stdout: null,
        stderr: null,
        startedAt,
      });
    }

    const record: RunRecord = {
      id: runId,
      suiteId: suite.id,
      suiteName: suite.name,
      environment,
      baseURL: 'https://www.saucedemo.com/',
      project,
      status: failed > 0 ? 'failed' : 'passed',
      command: `npm run ${suite.npmScript}`,
      total: tests.length,
      passed,
      failed,
      skipped,
      flaky,
      durationMs,
      startedAt,
      completedAt: startedAt + durationMs,
      options: DEFAULT_OPTIONS,
      allureReportPath: null,
      rerunOfRunId: null,
      isDemo: 1,
      errorMessage: null,
    };

    repo.createRun(record);
    repo.insertResults(results);
    created++;
  }

  return created;
}
