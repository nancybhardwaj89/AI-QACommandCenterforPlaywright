import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { config } from '../config.js';
import { repo } from '../db/repo.js';
import {
  discoverFramework,
  loadEnvironments,
  loadSuites,
  suiteForTags,
  testsForSuite,
} from '../framework/discovery.js';
import { generateAllureReport } from '../allure/report.js';
import { buildCommand, DEFAULT_OPTIONS, PlaywrightProcess, type LiveEvent } from './runner.js';
import type {
  DiscoveredTest,
  ExecutionOptions,
  RunRecord,
  RunRequest,
  TestResultRecord,
  TestStatus,
} from '../types.js';

export interface LiveTest {
  key: string;
  title: string;
  titlePath: string[];
  file: string;
  line: number;
  project: string;
  tags: string[];
  status: 'pending' | 'running' | TestStatus;
  duration: number;
  retry: number;
  error: string | null;
}

export interface LiveRunState {
  runId: string;
  suiteId: string;
  suiteName: string;
  environment: string;
  project: string;
  status: RunRecord['status'];
  command: string;
  total: number;
  completed: number;
  passed: number;
  failed: number;
  skipped: number;
  flaky: number;
  startedAt: number;
  completedAt: number | null;
  elapsedMs: number;
  tests: LiveTest[];
  errorMessage: string | null;
  hint: string | null;
  allureReady: boolean;
}

class ExecutionManager extends EventEmitter {
  private active = new Map<string, { proc: PlaywrightProcess; state: LiveRunState; results: TestResultRecord[] }>();

  get activeCount(): number {
    return [...this.active.values()].filter((r) => r.state.status === 'running').length;
  }

  getState(runId: string): LiveRunState | null {
    return this.active.get(runId)?.state ?? null;
  }

  listActive(): LiveRunState[] {
    return [...this.active.values()].map((r) => r.state);
  }

  getLogs(runId: string): string {
    return this.active.get(runId)?.proc.output ?? '';
  }

  async start(request: RunRequest): Promise<LiveRunState> {
    if (this.activeCount >= config.maxConcurrentRuns) {
      throw Object.assign(
        new Error(
          `A test execution is already in progress. The Command Center runs at most ${config.maxConcurrentRuns} concurrent execution(s) so runs do not compete for browsers.`,
        ),
        { statusCode: 409 },
      );
    }

    const suites = loadSuites();
    const suite = suites.find((s) => s.id === request.suiteId);
    if (!suite) throw Object.assign(new Error(`Unknown suite "${request.suiteId}".`), { statusCode: 400 });

    const { environments, default: defaultEnv } = loadEnvironments();
    const environment =
      environments.find((e) => e.id === request.environmentId) ??
      environments.find((e) => e.id === defaultEnv);
    if (!environment)
      throw Object.assign(new Error(`Unknown environment "${request.environmentId}".`), { statusCode: 400 });

    const snapshot = await discoverFramework(true);
    if (!snapshot.ok) {
      throw Object.assign(
        new Error(snapshot.error ?? 'Playwright test discovery failed; cannot start a run.'),
        { statusCode: 502 },
      );
    }

    const project =
      snapshot.projects.includes(request.project) ? request.project : snapshot.projects[0] ?? '';

    const options: ExecutionOptions = { ...DEFAULT_OPTIONS, ...(request.options ?? {}) };

    const grep = sanitiseGrep(request.grep);

    const expected: DiscoveredTest[] = request.locations?.length
      ? snapshot.tests.filter((t) => request.locations!.some((loc) => loc === `${t.file}:${t.line}`))
      : testsForSuite(snapshot, suite).filter((t) =>
          grep
            ? t.tags.some((tag) => tag.includes(grep.replace('@', ''))) || t.title.includes(grep)
            : true,
        );

    if (!expected.length && !grep && !request.locations?.length) {
      throw Object.assign(
        new Error(
          `Suite "${suite.name}" matched 0 tests. ${
            suite.grep ? `No test in the framework carries the ${suite.grep} tag.` : 'The test directory is empty.'
          }`,
        ),
        { statusCode: 400 },
      );
    }

    const runId = randomUUID();
    const command = buildCommand({
      runId,
      suite,
      environment,
      project,
      options,
      grep,
      locations: request.locations,
      availableScripts: snapshot.npmScripts,
    });

    const startedAt = Date.now();
    const record: RunRecord = {
      id: runId,
      suiteId: suite.id,
      suiteName: suite.name,
      environment: environment.id,
      baseURL: environment.baseURL,
      project,
      status: 'running',
      command: command.display,
      total: expected.length,
      passed: 0,
      failed: 0,
      skipped: 0,
      flaky: 0,
      durationMs: 0,
      startedAt,
      completedAt: null,
      options,
      allureReportPath: null,
      rerunOfRunId: request.rerunOfRunId ?? null,
      isDemo: 0,
      errorMessage: null,
    };
    repo.createRun(record);

    const state: LiveRunState = {
      runId,
      suiteId: suite.id,
      suiteName: suite.name,
      environment: environment.id,
      project,
      status: 'running',
      command: command.display,
      total: expected.length,
      completed: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      flaky: 0,
      startedAt,
      completedAt: null,
      elapsedMs: 0,
      errorMessage: null,
      hint: null,
      allureReady: false,
      tests: expected.map((t) => ({
        key: t.key,
        title: t.title,
        titlePath: t.titlePath,
        file: t.file,
        line: t.line,
        project: t.project,
        tags: t.tags,
        status: 'pending',
        duration: 0,
        retry: 0,
        error: null,
      })),
    };

    const proc = new PlaywrightProcess(command);
    const entry = { proc, state, results: [] as TestResultRecord[] };
    this.active.set(runId, entry);

    proc.on('event', (e: LiveEvent) => this.onEvent(runId, e, suites));
    proc.on('log', (chunk: string) => this.emit('log', { runId, chunk }));
    proc.on('failed', ({ message, hint }: { message: string; hint: string | null }) => {
      state.status = 'error';
      state.errorMessage = message;
      state.hint = hint;
      repo.updateRun(runId, { status: 'error', errorMessage: message, completedAt: Date.now() });
      this.publish(runId);
    });
    proc.on('close', ({ code, cancelled }: { code: number; cancelled: boolean }) =>
      void this.onClose(runId, code, cancelled),
    );

    proc.start();
    this.publish(runId);
    return state;
  }

  cancel(runId: string): boolean {
    const entry = this.active.get(runId);
    if (!entry || entry.state.status !== 'running') return false;
    entry.proc.cancel();
    return true;
  }

  private onEvent(runId: string, e: LiveEvent, suites: ReturnType<typeof loadSuites>): void {
    const entry = this.active.get(runId);
    if (!entry) return;
    const { state } = entry;
    state.elapsedMs = Date.now() - state.startedAt;

    if (e.type === 'begin') {
      const total = Number(e.total ?? state.total);
      if (total > 0) state.total = total;
      const listed = (e.tests ?? []) as DiscoveredTest[];
      if (listed.length) {
        // Trust the runner's own list over the pre-run estimate.
        const existing = new Map(state.tests.map((t) => [t.key, t]));
        state.tests = listed.map(
          (t) =>
            existing.get(t.key) ?? {
              key: t.key, title: t.title, titlePath: t.titlePath, file: t.file, line: t.line,
              project: t.project, tags: t.tags, status: 'pending', duration: 0, retry: 0, error: null,
            },
        );
      }
    }

    if (e.type === 'testBegin') {
      const t = this.findOrAdd(state, e);
      t.status = 'running';
      t.retry = Number(e.retry ?? 0);
    }

    if (e.type === 'testEnd') {
      const t = this.findOrAdd(state, e);
      const status = String(e.status) as TestStatus;
      t.status = status;
      t.duration = Number(e.duration ?? 0);
      t.retry = Number(e.retry ?? 0);
      t.error = (e.error as { message?: string } | null)?.message ?? null;

      const err = e.error as { message?: string; stack?: string; snippet?: string } | null;
      entry.results.push({
        runId,
        testKey: String(e.key),
        title: String(e.title),
        titlePath: (e.titlePath as string[] | undefined)?.join(' > ') ?? String(e.title),
        file: String(e.file),
        line: Number(e.line ?? 0),
        project: String(e.project ?? ''),
        tags: (e.tags as string[]) ?? [],
        suite: suiteForTags((e.tags as string[]) ?? [], suites),
        status,
        expectedStatus: String(e.expectedStatus ?? 'passed'),
        outcome: String(e.outcome ?? ''),
        duration: Number(e.duration ?? 0),
        retry: Number(e.retry ?? 0),
        errorMessage: err?.message ?? null,
        errorStack: [err?.stack, err?.snippet].filter(Boolean).join('\n\n') || null,
        steps: e.steps ?? [],
        attachments: (e.attachments as TestResultRecord['attachments']) ?? [],
        stdout: (e.stdout as string) || null,
        stderr: (e.stderr as string) || null,
        startedAt: Number(e.ts ?? Date.now()),
      });

      this.recount(state);
    }

    if (e.type === 'runError') {
      state.errorMessage = (e.error as { message?: string } | null)?.message ?? 'Playwright reported a run-level error.';
    }

    this.publish(runId);
  }

  /** Recomputes the headline counters from the final attempt of each test. */
  private recount(state: LiveRunState): void {
    const finals = new Map<string, LiveTest>();
    for (const t of state.tests) {
      if (t.status === 'pending' || t.status === 'running') continue;
      const prev = finals.get(t.key);
      if (!prev || t.retry >= prev.retry) finals.set(t.key, t);
    }
    state.completed = finals.size;
    state.passed = [...finals.values()].filter((t) => t.status === 'passed').length;
    state.failed = [...finals.values()].filter((t) => t.status === 'failed' || t.status === 'timedOut').length;
    state.skipped = [...finals.values()].filter((t) => t.status === 'skipped').length;
    state.flaky = [...finals.values()].filter((t) => t.status === 'passed' && t.retry > 0).length;
  }

  private findOrAdd(state: LiveRunState, e: LiveEvent): LiveTest {
    const key = String(e.key);
    // A retry re-emits the same key; keep one row and let `retry` describe it.
    let t = state.tests.find((x) => x.key === key);
    if (!t) {
      t = {
        key,
        title: String(e.title ?? key),
        titlePath: (e.titlePath as string[]) ?? [],
        file: String(e.file ?? ''),
        line: Number(e.line ?? 0),
        project: String(e.project ?? ''),
        tags: (e.tags as string[]) ?? [],
        status: 'pending',
        duration: 0,
        retry: 0,
        error: null,
      };
      state.tests.push(t);
    }
    return t;
  }

  private async onClose(runId: string, code: number, cancelled: boolean): Promise<void> {
    const entry = this.active.get(runId);
    if (!entry) return;
    const { state, results } = entry;
    const completedAt = Date.now();
    state.completedAt = completedAt;
    state.elapsedMs = completedAt - state.startedAt;

    this.recount(state);

    if (cancelled) state.status = 'cancelled';
    else if (state.status === 'error') { /* keep the launch error */ }
    else if (state.failed > 0) state.status = 'failed';
    else if (code === 0) state.status = 'passed';
    else if (state.completed === 0) {
      state.status = 'error';
      state.errorMessage =
        state.errorMessage ??
        `Playwright exited with code ${code} without reporting any test. Check the execution log below.`;
      state.hint = state.hint ?? hintFromLog(entry.proc.output);
    } else state.status = 'failed';

    try {
      repo.deleteResultsForRun(runId);
      repo.insertResults(results);
      repo.updateRun(runId, {
        status: state.status,
        total: state.total,
        passed: state.passed,
        failed: state.failed,
        skipped: state.skipped,
        flaky: state.flaky,
        durationMs: state.elapsedMs,
        completedAt,
        errorMessage: state.errorMessage,
      });
    } catch (e) {
      state.errorMessage = `Results could not be saved to the database: ${(e as Error).message}`;
    }

    this.publish(runId);

    // Allure generation is best-effort: a failure here must never invalidate
    // the execution that just completed.
    try {
      const report = await generateAllureReport();
      if (report.ok) {
        state.allureReady = true;
        repo.updateRun(runId, { allureReportPath: report.path });
      } else {
        state.hint = state.hint ?? report.error;
      }
    } catch (e) {
      state.hint = state.hint ?? `Allure report generation failed: ${(e as Error).message}`;
    }

    this.publish(runId);
    this.emit('finished', { runId, status: state.status });

    // Keep the finished state briefly so a reconnecting client still sees it.
    setTimeout(() => this.active.delete(runId), 10 * 60 * 1000).unref?.();
  }

  private publish(runId: string): void {
    const state = this.getState(runId);
    if (state) this.emit('state', state);
  }
}

/**
 * The grep expression is the only free-text value that reaches a command line.
 * On Windows the npm shim must run through cmd.exe, so shell metacharacters are
 * rejected outright rather than escaped — a grep containing them is far more
 * likely to be a mistake than a legitimate filter.
 */
function sanitiseGrep(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (value.length > 200) {
    throw Object.assign(new Error('The grep expression is too long (200 characters maximum).'), {
      statusCode: 400,
    });
  }
  const FORBIDDEN = ['&', '|', '<', '>', '^', '"', '`', ';', '%', '\r', '\n'];
  if (FORBIDDEN.some((c) => value.includes(c))) {
    throw Object.assign(
      new Error('The grep expression contains characters that are not allowed: & | < > ^ " ` ; %'),
      { statusCode: 400 },
    );
  }
  return value;
}

function hintFromLog(log: string): string | null {
  const l = log.toLowerCase();
  if (l.includes('missing script')) return 'The npm script the Command Center tried to run does not exist in package.json.';
  if (l.includes('executable doesn\'t exist')) return 'Playwright browsers are not installed. Run: npx playwright install';
  if (l.includes('channel "chrome"') || l.includes("channel: 'chrome'"))
    return 'The "Google Chrome" project needs Google Chrome installed, or run: npx playwright install chrome';
  if (l.includes('no tests found')) return 'The filter matched no tests. Check the suite tag or grep expression.';
  return null;
}

export const executionManager = new ExecutionManager();
