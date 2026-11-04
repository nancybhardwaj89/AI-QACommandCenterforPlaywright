import { getDb } from './index.js';
import type { RunRecord, TestResultRecord, ExecutionOptions } from '../types.js';

type Row = Record<string, any>;

function safeJson<T>(v: unknown, fallback: T): T {
  if (typeof v !== 'string') return (v as T) ?? fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

function toRun(r: Row): RunRecord {
  return {
    id: r.id,
    suiteId: r.suite_id,
    suiteName: r.suite_name,
    environment: r.environment,
    baseURL: r.base_url,
    project: r.project,
    status: r.status,
    command: r.command,
    total: r.total,
    passed: r.passed,
    failed: r.failed,
    skipped: r.skipped,
    flaky: r.flaky,
    durationMs: r.duration_ms,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    options: safeJson<ExecutionOptions>(r.options, {} as ExecutionOptions),
    allureReportPath: r.allure_report_path,
    rerunOfRunId: r.rerun_of_run_id,
    isDemo: r.is_demo,
    errorMessage: r.error_message,
  };
}

export type StoredResult = TestResultRecord & { id: number; runMeta?: Row };

function toResult(r: Row): StoredResult {
  const base: StoredResult = {
    id: r.id,
    runId: r.run_id,
    testKey: r.test_key,
    title: r.title,
    titlePath: r.title_path,
    file: r.file,
    line: r.line,
    project: r.project,
    tags: safeJson<string[]>(r.tags, []),
    suite: r.suite,
    status: r.status,
    expectedStatus: r.expected_status,
    outcome: r.outcome,
    duration: r.duration,
    retry: r.retry,
    errorMessage: r.error_message,
    errorStack: r.error_stack,
    steps: safeJson<unknown[]>(r.steps, []),
    attachments: safeJson<any[]>(r.attachments, []),
    stdout: r.stdout,
    stderr: r.stderr,
    startedAt: r.started_at,
  };
  if (r.environment !== undefined) {
    base.runMeta = {
      environment: r.environment,
      suiteName: r.suite_name,
      runStartedAt: r.run_started_at,
      isDemo: r.is_demo,
    };
  }
  return base;
}

export const repo = {
  createRun(run: RunRecord): void {
    getDb().run(
      `INSERT INTO runs (id, suite_id, suite_name, environment, base_url, project, status, command,
        total, passed, failed, skipped, flaky, duration_ms, started_at, completed_at, options,
        allure_report_path, rerun_of_run_id, is_demo, error_message)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      run.id, run.suiteId, run.suiteName, run.environment, run.baseURL, run.project, run.status,
      run.command, run.total, run.passed, run.failed, run.skipped, run.flaky, run.durationMs,
      run.startedAt, run.completedAt, JSON.stringify(run.options), run.allureReportPath,
      run.rerunOfRunId, run.isDemo, run.errorMessage,
    );
  },

  updateRun(id: string, patch: Partial<RunRecord>): void {
    const map: Record<string, string> = {
      status: 'status', total: 'total', passed: 'passed', failed: 'failed', skipped: 'skipped',
      flaky: 'flaky', durationMs: 'duration_ms', completedAt: 'completed_at',
      allureReportPath: 'allure_report_path', errorMessage: 'error_message', command: 'command',
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, col] of Object.entries(map)) {
      if (k in patch) {
        sets.push(col + ' = ?');
        vals.push((patch as Row)[k]);
      }
    }
    if (!sets.length) return;
    vals.push(id);
    getDb().run(`UPDATE runs SET ${sets.join(', ')} WHERE id = ?`, ...vals);
  },

  insertResults(results: TestResultRecord[]): void {
    if (!results.length) return;
    const db = getDb();
    db.tx(() => {
      for (const r of results) {
        db.run(
          `INSERT INTO test_results (run_id, test_key, title, title_path, file, line, project, tags,
            suite, status, expected_status, outcome, duration, retry, error_message, error_stack,
            steps, attachments, stdout, stderr, started_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          r.runId, r.testKey, r.title, r.titlePath, r.file, r.line, r.project,
          JSON.stringify(r.tags), r.suite, r.status, r.expectedStatus, r.outcome, r.duration,
          r.retry, r.errorMessage, r.errorStack, JSON.stringify(r.steps),
          JSON.stringify(r.attachments), r.stdout, r.stderr, r.startedAt,
        );
      }
    });
  },

  deleteResultsForRun(runId: string): void {
    getDb().run(`DELETE FROM test_results WHERE run_id = ?`, runId);
  },

  getRun(id: string): RunRecord | null {
    const r = getDb().get<Row>(`SELECT * FROM runs WHERE id = ?`, id);
    return r ? toRun(r) : null;
  },

  listRuns(
    filters: {
      suiteId?: string; environment?: string; project?: string; status?: string;
      from?: number; to?: number; limit?: number; offset?: number;
    } = {},
  ): { rows: RunRecord[]; total: number } {
    const where: string[] = [];
    const vals: unknown[] = [];
    if (filters.suiteId) { where.push('suite_id = ?'); vals.push(filters.suiteId); }
    if (filters.environment) { where.push('environment = ?'); vals.push(filters.environment); }
    if (filters.project) { where.push('project = ?'); vals.push(filters.project); }
    if (filters.status) { where.push('status = ?'); vals.push(filters.status); }
    if (filters.from) { where.push('started_at >= ?'); vals.push(filters.from); }
    if (filters.to) { where.push('started_at <= ?'); vals.push(filters.to); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = getDb().get<Row>(`SELECT COUNT(*) AS c FROM runs ${clause}`, ...vals)?.c ?? 0;
    const rows = getDb().all<Row>(
      `SELECT * FROM runs ${clause} ORDER BY started_at DESC LIMIT ? OFFSET ?`,
      ...vals, filters.limit ?? 50, filters.offset ?? 0,
    );
    return { rows: rows.map(toRun), total };
  },

  getResultsForRun(runId: string, status?: string): StoredResult[] {
    const clause = status ? 'AND status = ?' : '';
    const vals: unknown[] = status ? [runId, status] : [runId];
    return getDb()
      .all<Row>(
        `SELECT * FROM test_results WHERE run_id = ? ${clause} ORDER BY file, line, retry`,
        ...vals,
      )
      .map(toResult);
  },

  getResult(id: number): StoredResult | null {
    const r = getDb().get<Row>(
      `SELECT tr.*, r.environment, r.suite_name, r.started_at AS run_started_at, r.is_demo
       FROM test_results tr JOIN runs r ON r.id = tr.run_id WHERE tr.id = ?`,
      id,
    );
    return r ? toResult(r) : null;
  },

  /** Most recent failures across all runs, newest first. Powers the Failures page. */
  listFailures(
    filters: { limit?: number; runId?: string; environment?: string; suiteId?: string } = {},
  ): StoredResult[] {
    const where = [`tr.status IN ('failed','timedOut')`];
    const vals: unknown[] = [];
    if (filters.runId) { where.push('tr.run_id = ?'); vals.push(filters.runId); }
    if (filters.environment) { where.push('r.environment = ?'); vals.push(filters.environment); }
    if (filters.suiteId) { where.push('r.suite_id = ?'); vals.push(filters.suiteId); }
    return getDb()
      .all<Row>(
        `SELECT tr.*, r.environment, r.suite_name, r.started_at AS run_started_at, r.is_demo
         FROM test_results tr JOIN runs r ON r.id = tr.run_id
         WHERE ${where.join(' AND ')}
         ORDER BY r.started_at DESC, tr.file, tr.line
         LIMIT ?`,
        ...vals, filters.limit ?? 200,
      )
      .map(toResult);
  },

  /** Every recorded outcome for one test, newest run first. Powers historical context. */
  getTestHistory(testKey: string, limit = 40): StoredResult[] {
    return getDb()
      .all<Row>(
        `SELECT tr.*, r.environment, r.suite_name, r.started_at AS run_started_at, r.is_demo
         FROM test_results tr JOIN runs r ON r.id = tr.run_id
         WHERE tr.test_key = ?
         ORDER BY r.started_at DESC, tr.retry ASC
         LIMIT ?`,
        testKey, limit,
      )
      .map(toResult);
  },

  /** Per-test aggregate across all history — the input to flaky detection. */
  getTestStats(): Row[] {
    return getDb().all<Row>(
      `SELECT test_key, title, file, MAX(line) AS line,
              COUNT(DISTINCT run_id) AS runs,
              SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END) AS passed,
              SUM(CASE WHEN status IN ('failed','timedOut') THEN 1 ELSE 0 END) AS failed,
              SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped,
              SUM(CASE WHEN status = 'passed' AND retry > 0 THEN 1 ELSE 0 END) AS passed_after_retry,
              AVG(duration) AS avg_duration
       FROM test_results GROUP BY test_key`,
    );
  },

  saveAnalysis(a: {
    kind: string; runId?: string | null; testResultId?: number | null; testKey?: string | null;
    provider: string; model: string; payload: unknown; grounding?: unknown;
  }): number {
    const db = getDb();
    db.run(
      `INSERT INTO ai_analyses (kind, run_id, test_result_id, test_key, provider, model, payload, grounding, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      a.kind, a.runId ?? null, a.testResultId ?? null, a.testKey ?? null, a.provider, a.model,
      JSON.stringify(a.payload), JSON.stringify(a.grounding ?? {}), Date.now(),
    );
    return db.get<Row>(`SELECT last_insert_rowid() AS id`)?.id ?? 0;
  },

  getAnalysis(kind: string, key: { runId?: string; testResultId?: number }) {
    const r =
      key.testResultId !== undefined
        ? getDb().get<Row>(
            `SELECT * FROM ai_analyses WHERE kind = ? AND test_result_id = ? ORDER BY created_at DESC LIMIT 1`,
            kind, key.testResultId,
          )
        : getDb().get<Row>(
            `SELECT * FROM ai_analyses WHERE kind = ? AND run_id = ? ORDER BY created_at DESC LIMIT 1`,
            kind, key.runId,
          );
    if (!r) return null;
    return {
      id: r.id, kind: r.kind, runId: r.run_id, testResultId: r.test_result_id,
      provider: r.provider, model: r.model, createdAt: r.created_at,
      payload: safeJson<any>(r.payload, null), grounding: safeJson<any>(r.grounding, {}),
    };
  },

  hasAnyRuns(): boolean {
    return (getDb().get<Row>(`SELECT COUNT(*) AS c FROM runs`)?.c ?? 0) > 0;
  },

  hasDemoData(): boolean {
    return (getDb().get<Row>(`SELECT COUNT(*) AS c FROM runs WHERE is_demo = 1`)?.c ?? 0) > 0;
  },

  clearDemoData(): void {
    const db = getDb();
    db.tx(() => {
      db.run(`DELETE FROM ai_analyses WHERE run_id IN (SELECT id FROM runs WHERE is_demo = 1)`);
      db.run(`DELETE FROM test_results WHERE run_id IN (SELECT id FROM runs WHERE is_demo = 1)`);
      db.run(`DELETE FROM runs WHERE is_demo = 1`);
    });
  },
};
