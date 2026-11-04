import fs from 'node:fs';
import path from 'node:path';
import { NPM_CMD, paths } from '../config.js';
import { spawnCommand } from '../execution/spawn.js';

export interface AllureStatus {
  resultsExist: boolean;
  resultCount: number;
  reportExists: boolean;
  reportGeneratedAt: number | null;
  resultsPath: string;
  reportPath: string;
}

export function allureStatus(): AllureStatus {
  let resultCount = 0;
  let resultsExist = false;
  try {
    const files = fs.readdirSync(paths.allureResults);
    resultsExist = true;
    resultCount = files.filter((f) => f.endsWith('-result.json')).length;
  } catch {
    /* allure-results has not been produced yet */
  }

  let reportExists = false;
  let reportGeneratedAt: number | null = null;
  try {
    const index = path.join(paths.allureReport, 'index.html');
    const stat = fs.statSync(index);
    reportExists = true;
    reportGeneratedAt = stat.mtimeMs;
  } catch {
    /* no report generated yet */
  }

  return {
    resultsExist,
    resultCount,
    reportExists,
    reportGeneratedAt,
    resultsPath: paths.allureResults,
    reportPath: paths.allureReport,
  };
}

let generating: Promise<{ ok: boolean; path: string | null; error: string | null }> | null = null;

/**
 * Runs the framework's own `allure:generate` npm script. The Command Center
 * never reimplements Allure — it triggers the existing command and then serves
 * the produced static report.
 */
export function generateAllureReport(): Promise<{ ok: boolean; path: string | null; error: string | null }> {
  if (generating) return generating;

  generating = new Promise((resolve) => {
    const status = allureStatus();
    if (!status.resultsExist || status.resultCount === 0) {
      resolve({
        ok: false,
        path: null,
        error:
          'No Allure results found. Run a test execution first — allure-playwright writes allure-results/ during the run.',
      });
      return;
    }

    const child = spawnCommand(NPM_CMD, ['run', 'allure:generate'], {
      cwd: paths.frameworkRoot,
      env: { ...process.env, FORCE_COLOR: '0' },
    });

    let stderr = '';
    let stdout = '';
    child.stdout?.on('data', (d) => (stdout += d.toString()));
    child.stderr?.on('data', (d) => (stderr += d.toString()));

    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false, path: null, error: 'Allure report generation timed out after 3 minutes.' });
    }, 180_000);

    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, path: null, error: `Could not run allure:generate — ${e.message}` });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && allureStatus().reportExists) {
        resolve({ ok: true, path: paths.allureReport, error: null });
      } else {
        resolve({
          ok: false,
          path: null,
          error:
            `allure:generate exited with code ${code}. ` +
            ((stderr || stdout).trim().slice(0, 400) ||
              'Check that allure-commandline is installed and a Java runtime is available.'),
        });
      }
    });
  }).finally(() => {
    generating = null;
  }) as Promise<{ ok: boolean; path: string | null; error: string | null }>;

  return generating;
}

/**
 * Best-effort deep link into the generated report. Allure's URLs are hash-based
 * over internal uids, so the Command Center links to the report root and to the
 * suites view rather than inventing a uid that may not resolve.
 */
export function allureLinkFor(reportBaseUrl: string, _testKey?: string): string {
  return `${reportBaseUrl}/index.html#suites`;
}
