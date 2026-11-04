import { repo, type StoredResult } from '../db/repo.js';
import type { RunRecord } from '../types.js';

/* -------------------------------------------------------------------------- */
/* Trends                                                                      */
/* -------------------------------------------------------------------------- */

export interface TrendPoint {
  runId: string;
  startedAt: number;
  suiteId: string;
  suiteName: string;
  environment: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  passRate: number;
  durationMs: number;
  isDemo: boolean;
}

export function passRate(passed: number, total: number, skipped = 0): number {
  const denom = total - skipped;
  if (denom <= 0) return 0;
  return Number(((passed / denom) * 100).toFixed(2));
}

export function trends(filters: { suiteId?: string; environment?: string; limit?: number } = {}): TrendPoint[] {
  const { rows } = repo.listRuns({
    suiteId: filters.suiteId,
    environment: filters.environment,
    limit: filters.limit ?? 30,
  });
  return rows
    .filter((r) => r.status !== 'error' && r.status !== 'queued')
    .map((r) => ({
      runId: r.id,
      startedAt: r.startedAt,
      suiteId: r.suiteId,
      suiteName: r.suiteName,
      environment: r.environment,
      total: r.total,
      passed: r.passed,
      failed: r.failed,
      skipped: r.skipped,
      passRate: passRate(r.passed, r.total, r.skipped),
      durationMs: r.durationMs,
      isDemo: r.isDemo === 1,
    }))
    .reverse();
}

/* -------------------------------------------------------------------------- */
/* Flaky detection                                                             */
/* -------------------------------------------------------------------------- */

export interface FlakyCandidate {
  testKey: string;
  title: string;
  file: string;
  line: number;
  runs: number;
  passed: number;
  failed: number;
  passedAfterRetry: number;
  flakinessPct: number;
  transitions: number;
  signals: string[];
  confidence: 'low' | 'medium' | 'high';
  recentPattern: ('P' | 'F' | 'S')[];
}

const MIN_RUNS_FOR_SIGNAL = 3;

/**
 * Evidence-based flaky detection. A test is only ever reported as
 * "potentially flaky" — never as definitively flaky — and every candidate
 * carries the specific signals that produced it plus a confidence grade tied to
 * how much history backs it.
 */
export function flakyCandidates(): FlakyCandidate[] {
  const stats = repo.getTestStats();
  const out: FlakyCandidate[] = [];

  for (const s of stats) {
    const history = repo.getTestHistory(String(s.test_key), 40);

    // One outcome per run: the final attempt.
    const byRun = new Map<string, StoredResult>();
    for (const h of history) {
      const prev = byRun.get(h.runId);
      if (!prev || h.retry >= prev.retry) byRun.set(h.runId, h);
    }
    const ordered = [...byRun.values()].sort(
      (a, b) => Number(b.runMeta?.runStartedAt ?? 0) - Number(a.runMeta?.runStartedAt ?? 0),
    );

    const pattern = ordered.map((r) =>
      r.status === 'passed' ? 'P' : r.status === 'skipped' ? 'S' : 'F',
    ) as ('P' | 'F' | 'S')[];

    const graded = pattern.filter((p) => p !== 'S');
    let transitions = 0;
    for (let i = 1; i < graded.length; i++) if (graded[i] !== graded[i - 1]) transitions++;

    const passedAfterRetry = Number(s.passed_after_retry ?? 0);
    const runs = graded.length;
    const passed = graded.filter((p) => p === 'P').length;
    const failed = graded.filter((p) => p === 'F').length;

    const signals: string[] = [];
    if (transitions > 0) signals.push(`${transitions} pass/fail transition(s) across ${runs} run(s)`);
    if (passedAfterRetry > 0) signals.push(`passed after retry ${passedAfterRetry} time(s)`);
    if (passed > 0 && failed > 0) signals.push(`mixed outcomes: ${passed} passed, ${failed} failed`);

    // A single pass -> fail transition is a regression, not flakiness: the test
    // broke and stayed broken. Flakiness needs the outcome to move back and
    // forth (two or more transitions), or a test that only passed on a retry —
    // both are evidence of non-determinism rather than a one-way break.
    const isCandidate = (transitions >= 2 || passedAfterRetry > 0) && passed > 0 && failed + passedAfterRetry > 0;
    if (!isCandidate) continue;

    if (transitions === 1 && passedAfterRetry === 0) continue;

    const confidence: FlakyCandidate['confidence'] =
      runs >= 8 && transitions >= 3 ? 'high' : runs >= MIN_RUNS_FOR_SIGNAL ? 'medium' : 'low';

    if (runs < MIN_RUNS_FOR_SIGNAL) {
      signals.push(`only ${runs} recorded run(s) — not enough history to be confident`);
    }

    out.push({
      testKey: String(s.test_key),
      title: String(s.title),
      file: String(s.file),
      line: Number(s.line ?? 0),
      runs,
      passed,
      failed,
      passedAfterRetry,
      flakinessPct: runs ? Number(((failed / runs) * 100).toFixed(1)) : 0,
      transitions,
      signals,
      confidence,
      recentPattern: pattern.slice(0, 15).reverse(),
    });
  }

  return out.sort(
    (a, b) => b.transitions - a.transitions || b.passedAfterRetry - a.passedAfterRetry || b.runs - a.runs,
  );
}

/* -------------------------------------------------------------------------- */
/* Failure intelligence                                                        */
/* -------------------------------------------------------------------------- */

export type FailureCategory =
  | 'Application Bug'
  | 'API Failure'
  | 'Test Automation Issue'
  | 'Environment Issue'
  | 'Test Data Issue'
  | 'Timeout'
  | 'Authentication'
  | 'Network'
  | 'Unknown';

/**
 * Deterministic, rule-based pre-classification of an error message. This runs
 * with no AI involved, so the Failures and Failure Intelligence pages are fully
 * functional when AI is disabled or unavailable. The AI layer may refine it.
 */
export function classifyError(message: string | null, status?: string): FailureCategory {
  const m = (message ?? '').toLowerCase();
  if (!m) return status === 'timedOut' ? 'Timeout' : 'Unknown';
  if (status === 'timedOut' || m.includes('timeout') || m.includes('exceeded') || m.includes('timed out'))
    return 'Timeout';
  if (m.includes('net::err') || m.includes('econnrefused') || m.includes('enotfound') || m.includes('socket hang up'))
    return 'Network';
  if (m.includes('401') || m.includes('403') || m.includes('unauthor') || m.includes('forbidden') || m.includes('login'))
    return 'Authentication';
  if (m.includes('500') || m.includes('502') || m.includes('503') || m.includes('api') || m.includes('request failed'))
    return 'API Failure';
  if (m.includes('strict mode violation') || m.includes('resolved to') || m.includes('locator') || m.includes('selector'))
    return 'Test Automation Issue';
  if (m.includes('expected') && m.includes('received')) return 'Application Bug';
  if (m.includes('undefined') || m.includes('null') || m.includes('no such file') || m.includes('cannot read'))
    return 'Test Data Issue';
  if (m.includes('base url') || m.includes('env') || m.includes('config')) return 'Environment Issue';
  return 'Unknown';
}

/** Collapses volatile parts of an error so equivalent failures group together. */
export function normalizeError(message: string | null): string {
  return (message ?? '')
    .split('\n')[0]
    .replace(/\b\d{4}-\d{2}-\d{2}T[\d:.]+Z?\b/g, '<ts>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/\b\d+(\.\d+)?m?s\b/g, '<dur>')
    .replace(/\b\d{3,}\b/g, '<n>')
    .replace(/https?:\/\/[^\s)'"]+/g, '<url>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

/** Maps a spec file onto the application area it exercises. */
export function applicationArea(file: string, tags: string[]): string {
  const featureTags = tags.filter(
    (t) => !['@smoke', '@sanity', '@regression', '@critical'].includes(t),
  );
  if (featureTags.length) return featureTags[0].replace('@', '').replace(/^\w/, (c) => c.toUpperCase());
  const base = file.split('/').pop() ?? file;
  return base.replace(/\.Spec\.ts$|\.spec\.ts$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}

export interface FailureGroup {
  key: string;
  label: string;
  count: number;
  category: FailureCategory;
  sampleError: string | null;
  resultIds: number[];
  environments: string[];
  lastSeen: number;
}

export function groupFailures(
  failures: StoredResult[],
  by: 'test' | 'error' | 'area' | 'category' | 'file',
): FailureGroup[] {
  const groups = new Map<string, FailureGroup>();

  for (const f of failures) {
    const category = classifyError(f.errorMessage, f.status);
    const area = applicationArea(f.file, f.tags);
    const normalized = normalizeError(f.errorMessage);

    const [key, label] =
      by === 'test' ? [f.testKey, f.title]
      : by === 'error' ? [normalized || 'no-error-message', normalized || 'No error message recorded']
      : by === 'area' ? [area, area]
      : by === 'file' ? [f.file, f.file]
      : [category, category];

    const existing = groups.get(key);
    const ts = Number(f.runMeta?.runStartedAt ?? f.startedAt);
    if (existing) {
      existing.count++;
      existing.resultIds.push(f.id);
      if (!existing.environments.includes(String(f.runMeta?.environment ?? ''))) {
        existing.environments.push(String(f.runMeta?.environment ?? ''));
      }
      existing.lastSeen = Math.max(existing.lastSeen, ts);
    } else {
      groups.set(key, {
        key,
        label,
        count: 1,
        category,
        sampleError: f.errorMessage,
        resultIds: [f.id],
        environments: [String(f.runMeta?.environment ?? '')],
        lastSeen: ts,
      });
    }
  }

  return [...groups.values()].sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen);
}

/* -------------------------------------------------------------------------- */
/* Historical context for one test                                             */
/* -------------------------------------------------------------------------- */

export interface HistoricalContext {
  totalRunsRecorded: number;
  failures: number;
  passes: number;
  failureRatePct: number;
  isNewFailure: boolean;
  lastPassedAt: number | null;
  consecutiveFailures: number;
  pattern: ('P' | 'F' | 'S')[];
  summary: string;
  similarFailures: { resultId: number; runId: string; at: number; environment: string; error: string | null }[];
}

export function historicalContext(testKey: string, excludeRunId?: string): HistoricalContext {
  const history = repo.getTestHistory(testKey, 40);

  const byRun = new Map<string, StoredResult>();
  for (const h of history) {
    const prev = byRun.get(h.runId);
    if (!prev || h.retry >= prev.retry) byRun.set(h.runId, h);
  }
  const ordered = [...byRun.values()].sort(
    (a, b) => Number(b.runMeta?.runStartedAt ?? 0) - Number(a.runMeta?.runStartedAt ?? 0),
  );

  const prior = excludeRunId ? ordered.filter((r) => r.runId !== excludeRunId) : ordered;
  const failed = prior.filter((r) => r.status === 'failed' || r.status === 'timedOut');
  const passed = prior.filter((r) => r.status === 'passed');

  let consecutive = 0;
  for (const r of ordered) {
    if (r.status === 'failed' || r.status === 'timedOut') consecutive++;
    else break;
  }

  const lastPass = ordered.find((r) => r.status === 'passed');
  const total = prior.length;

  const summary =
    total === 0
      ? 'No prior executions recorded for this test.'
      : failed.length === 0
        ? `This test passed in all ${total} previous recorded execution(s); this is its first recorded failure.`
        : `This failure occurred ${failed.length} time(s) in the last ${total} recorded execution(s).`;

  return {
    totalRunsRecorded: total,
    failures: failed.length,
    passes: passed.length,
    failureRatePct: total ? Number(((failed.length / total) * 100).toFixed(1)) : 0,
    isNewFailure: failed.length === 0,
    lastPassedAt: lastPass ? Number(lastPass.runMeta?.runStartedAt ?? lastPass.startedAt) : null,
    consecutiveFailures: consecutive,
    pattern: ordered.slice(0, 15).map((r) => (r.status === 'passed' ? 'P' : r.status === 'skipped' ? 'S' : 'F')).reverse(),
    summary,
    similarFailures: failed.slice(0, 5).map((f) => ({
      resultId: f.id,
      runId: f.runId,
      at: Number(f.runMeta?.runStartedAt ?? f.startedAt),
      environment: String(f.runMeta?.environment ?? ''),
      error: f.errorMessage,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* Dashboard KPIs                                                              */
/* -------------------------------------------------------------------------- */

export interface SuiteHealth {
  suiteId: string;
  lastRun: RunRecord | null;
  passRate: number | null;
  avgDurationMs: number | null;
  runsRecorded: number;
  trend: number[];
}

export function suiteHealth(suiteId: string): SuiteHealth {
  const { rows } = repo.listRuns({ suiteId, limit: 20 });
  const graded = rows.filter((r) => r.status === 'passed' || r.status === 'failed');
  return {
    suiteId,
    lastRun: rows[0] ?? null,
    passRate: graded.length ? passRate(graded[0].passed, graded[0].total, graded[0].skipped) : null,
    avgDurationMs: graded.length
      ? Math.round(graded.reduce((a, r) => a + r.durationMs, 0) / graded.length)
      : null,
    runsRecorded: rows.length,
    trend: graded
      .slice(0, 10)
      .map((r) => passRate(r.passed, r.total, r.skipped))
      .reverse(),
  };
}
