import { repo, type StoredResult } from '../db/repo.js';
import {
  applicationArea,
  classifyError,
  flakyCandidates,
  groupFailures,
  historicalContext,
  normalizeError,
  passRate,
  trends,
} from '../analytics/index.js';
import { getProvider, AIUnavailableError } from './provider.js';
import {
  FAILURE_ANALYSIS_SYSTEM,
  INSIGHTS_SYSTEM,
  RUN_SUMMARY_SYSTEM,
  normalizeStringArray,
  parseJsonResponse,
  renderEvidence,
} from './prompts.js';

export interface FailureAnalysis {
  category: string;
  evidence: string[];
  likelyRootCause: string;
  confidence: number;
  recommendedNextStep: string;
  historicalPattern: string;
  reasoning: string;
  /** Deterministic classification, shown alongside the model's. */
  ruleBasedCategory: string;
  grounding: GroundingReport;
}

export interface GroundingReport {
  /** Evidence items whose substance could not be found in the supplied data. */
  unverifiedEvidence: string[];
  evidenceChecked: number;
  confidenceAdjusted: boolean;
  note: string | null;
}

/**
 * Post-hoc grounding check. The prompt forbids invention; this verifies it.
 * Each evidence item is scored against the supplied corpus by distinctive-token
 * overlap. Items that share almost nothing with the real data are surfaced to
 * the user rather than silently trusted, and confidence is capped when the
 * check finds problems.
 */
function checkGrounding(evidence: string[], corpus: string): GroundingReport {
  const haystack = corpus.toLowerCase();
  const unverified: string[] = [];

  for (const item of evidence) {
    const tokens = item
      .toLowerCase()
      .split(/[^a-z0-9._:/@-]+/)
      .filter((t) => t.length > 4 && !STOPWORDS.has(t));
    if (tokens.length === 0) continue;
    const hits = tokens.filter((t) => haystack.includes(t)).length;
    if (hits / tokens.length < 0.5) unverified.push(item);
  }

  return {
    unverifiedEvidence: unverified,
    evidenceChecked: evidence.length,
    confidenceAdjusted: unverified.length > 0,
    note: unverified.length
      ? `${unverified.length} of ${evidence.length} evidence statements could not be matched against the captured execution data. Treat them with caution; confidence has been capped.`
      : null,
  };
}

const STOPWORDS = new Set([
  'test', 'tests', 'failed', 'failure', 'error', 'because', 'which', 'there', 'their', 'while',
  'after', 'before', 'during', 'about', 'above', 'below', 'these', 'those', 'should', 'would',
  'could', 'result', 'results', 'value', 'values', 'expected', 'received', 'message', 'within',
]);

function attachmentSummary(r: StoredResult): string[] {
  return (r.attachments ?? []).map((a) => `${a.name} (${a.contentType}) -> ${a.path}`);
}

function stepSummary(r: StoredResult): string[] {
  const steps = Array.isArray(r.steps) ? (r.steps as any[]) : [];
  return steps
    .filter((s) => s && (s.category === 'test.step' || s.error || s.category === 'expect'))
    .slice(0, 40)
    .map((s) => `${'  '.repeat(Math.min(s.level ?? 0, 4))}${s.title} [${s.duration}ms]${s.error ? ` — ERROR: ${s.error}` : ''}`);
}

export async function analyseFailure(resultId: number, force = false): Promise<FailureAnalysis> {
  const result = repo.getResult(resultId);
  if (!result) throw Object.assign(new Error(`No test result with id ${resultId}.`), { statusCode: 404 });

  if (!force) {
    const cached = repo.getAnalysis('failure', { testResultId: resultId });
    if (cached) return { ...cached.payload, grounding: cached.grounding } as FailureAnalysis;
  }

  const run = repo.getRun(result.runId);
  const history = historicalContext(result.testKey, result.runId);
  const ruleBasedCategory = classifyError(result.errorMessage, result.status);

  const evidenceSections: Record<string, unknown> = {
    'Test identity': {
      title: result.title,
      fullTitlePath: result.titlePath,
      file: result.file,
      line: result.line,
      tags: result.tags,
      suite: result.suite,
      applicationArea: applicationArea(result.file, result.tags),
    },
    'Execution context': {
      status: result.status,
      expectedStatus: result.expectedStatus,
      durationMs: result.duration,
      retryAttempt: result.retry,
      browserProject: result.project,
      environment: run?.environment ?? result.runMeta?.environment ?? 'unknown',
      baseURL: run?.baseURL ?? 'unknown',
      executedAt: new Date(Number(result.runMeta?.runStartedAt ?? result.startedAt)).toISOString(),
      suiteRunCounters: run
        ? { total: run.total, passed: run.passed, failed: run.failed, skipped: run.skipped }
        : null,
    },
    'Error message': result.errorMessage ?? '(no error message was captured)',
    'Stack trace and code snippet': result.errorStack ?? '(none captured)',
    'Test steps executed': stepSummary(result),
    'Artifacts captured by Playwright': attachmentSummary(result),
    'Test stdout (truncated)': result.stdout ?? null,
    'Test stderr (truncated)': result.stderr ?? null,
    'Historical record for this test': {
      summary: history.summary,
      previousExecutionsRecorded: history.totalRunsRecorded,
      previousFailures: history.failures,
      previousPasses: history.passes,
      failureRatePct: history.failureRatePct,
      isFirstRecordedFailure: history.isNewFailure,
      consecutiveFailuresIncludingThisOne: history.consecutiveFailures,
      outcomePatternOldestToNewest: history.pattern.join(''),
      lastPassedAt: history.lastPassedAt ? new Date(history.lastPassedAt).toISOString() : null,
    },
    'Previous failures of this same test': history.similarFailures.map((f) => ({
      at: new Date(f.at).toISOString(),
      environment: f.environment,
      error: f.error?.slice(0, 400) ?? null,
    })),
    'Rule-based pre-classification (deterministic, not from a model)': ruleBasedCategory,
  };

  const evidence = renderEvidence(evidenceSections);
  const provider = getProvider();

  const response = await provider.complete({
    system: FAILURE_ANALYSIS_SYSTEM,
    messages: [{ role: 'user', content: `${evidence}\n\nAnalyse this failure.` }],
    maxTokens: 2000,
    json: true,
  });

  const parsed = parseJsonResponse<Omit<FailureAnalysis, 'ruleBasedCategory' | 'grounding'>>(response.text);
  const evidenceItems = normalizeStringArray(parsed.evidence);
  const grounding = checkGrounding(evidenceItems, evidence);

  let confidence = Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0)));
  if (grounding.confidenceAdjusted) confidence = Math.min(confidence, 45);
  if (/insufficient evidence/i.test(parsed.likelyRootCause ?? '')) confidence = Math.min(confidence, 20);

  const analysis: FailureAnalysis = {
    category: parsed.category ?? 'Unknown',
    evidence: evidenceItems,
    likelyRootCause: parsed.likelyRootCause ?? 'Insufficient evidence to determine the root cause.',
    confidence,
    recommendedNextStep: parsed.recommendedNextStep ?? '',
    historicalPattern: parsed.historicalPattern ?? history.summary,
    reasoning: parsed.reasoning ?? '',
    ruleBasedCategory,
    grounding,
  };

  repo.saveAnalysis({
    kind: 'failure',
    runId: result.runId,
    testResultId: resultId,
    testKey: result.testKey,
    provider: response.provider,
    model: response.model,
    payload: { ...analysis, grounding: undefined },
    grounding,
  });

  return analysis;
}

export interface RunSummary {
  headline: string;
  observations: string[];
  recommendedInvestigation: string;
  riskLevel: 'low' | 'medium' | 'high';
  riskRationale: string;
  grounding: GroundingReport;
}

export async function summariseRun(runId: string, force = false): Promise<RunSummary> {
  const run = repo.getRun(runId);
  if (!run) throw Object.assign(new Error(`No run with id ${runId}.`), { statusCode: 404 });

  if (!force) {
    const cached = repo.getAnalysis('run-summary', { runId });
    if (cached) return { ...cached.payload, grounding: cached.grounding } as RunSummary;
  }

  const failures = repo.getResultsForRun(runId).filter((r) => r.status === 'failed' || r.status === 'timedOut');
  const { rows: previousRuns } = repo.listRuns({ suiteId: run.suiteId, limit: 6 });
  const previous = previousRuns.find((r) => r.id !== runId && r.status !== 'error') ?? null;

  const previousFailureKeys = previous
    ? new Set(
        repo
          .getResultsForRun(previous.id)
          .filter((r) => r.status === 'failed' || r.status === 'timedOut')
          .map((r) => r.testKey),
      )
    : new Set<string>();

  const newFailures = failures.filter((f) => !previousFailureKeys.has(f.testKey));
  const areaCounts = new Map<string, number>();
  for (const f of failures) {
    const area = applicationArea(f.file, f.tags);
    areaCounts.set(area, (areaCounts.get(area) ?? 0) + 1);
  }

  const repeatOffenders = failures
    .map((f) => ({ f, h: historicalContext(f.testKey, runId) }))
    .filter((x) => x.h.failures >= 2)
    .map((x) => `${x.f.title} — failed ${x.h.failures} of the last ${x.h.totalRunsRecorded} recorded executions`);

  const evidenceSections: Record<string, unknown> = {
    'Run identity': {
      suite: run.suiteName,
      environment: run.environment,
      browserProject: run.project,
      command: run.command,
      startedAt: new Date(run.startedAt).toISOString(),
      completedAt: run.completedAt ? new Date(run.completedAt).toISOString() : null,
      durationMs: run.durationMs,
    },
    'Run counters': {
      total: run.total,
      passed: run.passed,
      failed: run.failed,
      skipped: run.skipped,
      passedAfterRetry: run.flaky,
      passRatePct: passRate(run.passed, run.total, run.skipped),
    },
    'Comparison with the previous recorded run of this suite': previous
      ? {
          previousRunAt: new Date(previous.startedAt).toISOString(),
          previousPassRatePct: passRate(previous.passed, previous.total, previous.skipped),
          previousFailed: previous.failed,
          failureCountDelta: run.failed - previous.failed,
          newFailuresNotPresentPreviously: newFailures.length,
        }
      : 'No previous recorded run of this suite is available for comparison.',
    'Failed tests in this run': failures.map((f) => ({
      title: f.title,
      file: f.file,
      applicationArea: applicationArea(f.file, f.tags),
      category: classifyError(f.errorMessage, f.status),
      error: normalizeError(f.errorMessage),
      durationMs: f.duration,
      retries: f.retry,
      isNewComparedToPreviousRun: !previousFailureKeys.has(f.testKey),
    })),
    'Failures grouped by application area': Object.fromEntries(areaCounts),
    'Tests failing repeatedly across recent executions': repeatOffenders,
  };

  const evidence = renderEvidence(evidenceSections);
  const provider = getProvider();
  const response = await provider.complete({
    system: RUN_SUMMARY_SYSTEM,
    messages: [{ role: 'user', content: `${evidence}\n\nWrite the execution summary.` }],
    maxTokens: 1500,
    json: true,
  });

  const parsed = parseJsonResponse<Omit<RunSummary, 'grounding'>>(response.text);
  const observations = normalizeStringArray(parsed.observations);
  const grounding = checkGrounding(observations, evidence);
  const summary: RunSummary = {
    headline: parsed.headline ?? '',
    observations,
    recommendedInvestigation: parsed.recommendedInvestigation ?? '',
    riskLevel: parsed.riskLevel ?? 'low',
    riskRationale: parsed.riskRationale ?? '',
    grounding,
  };

  repo.saveAnalysis({
    kind: 'run-summary',
    runId,
    provider: response.provider,
    model: response.model,
    payload: { ...summary, grounding: undefined },
    grounding,
  });

  return summary;
}

export interface InsightCard {
  title: string;
  severity: 'info' | 'warning' | 'critical';
  detail: string;
  evidence: string[];
  source: 'computed' | 'ai';
}

/**
 * Computed insights. These run with no AI at all and are always available —
 * they are derived arithmetic over the recorded history, so they cannot
 * hallucinate. The AI layer adds narrative cards on top when it is configured.
 */
export function computedInsights(): InsightCard[] {
  const cards: InsightCard[] = [];
  const points = trends({ limit: 20 });

  if (points.length >= 2) {
    const latest = points[points.length - 1];
    const prior = points[points.length - 2];
    const delta = Number((latest.passRate - prior.passRate).toFixed(2));
    if (Math.abs(delta) >= 0.01) {
      cards.push({
        title: delta < 0 ? 'Pass rate declined' : 'Pass rate improved',
        severity: delta <= -5 ? 'critical' : delta < 0 ? 'warning' : 'info',
        detail: `Pass rate moved from ${prior.passRate}% to ${latest.passRate}% between the last two recorded runs (${Math.abs(delta)} point ${delta < 0 ? 'drop' : 'rise'}).`,
        evidence: [
          `Previous run ${new Date(prior.startedAt).toISOString()}: ${prior.passed}/${prior.total} passed.`,
          `Latest run ${new Date(latest.startedAt).toISOString()}: ${latest.passed}/${latest.total} passed.`,
        ],
        source: 'computed',
      });
    }
  }

  const flaky = flakyCandidates();
  if (flaky.length) {
    cards.push({
      title: 'Potentially flaky tests',
      severity: flaky.length >= 3 ? 'warning' : 'info',
      detail: `${flaky.length} test(s) show intermittent results across recorded runs. These are candidates, not confirmed flaky tests.`,
      evidence: flaky.slice(0, 5).map((f) => `${f.title}: ${f.signals.join('; ')} (confidence: ${f.confidence}).`),
      source: 'computed',
    });
  }

  const failures = repo.listFailures({ limit: 300 });
  if (failures.length) {
    const byArea = groupFailures(failures, 'area');
    const top = byArea[0];
    if (top && top.count >= 2) {
      cards.push({
        title: `Failures concentrated in ${top.label}`,
        severity: top.count >= 5 ? 'critical' : 'warning',
        detail: `${top.count} of ${failures.length} recorded failures are in the ${top.label} area.`,
        evidence: byArea.slice(0, 4).map((g) => `${g.label}: ${g.count} failure(s), most recent ${new Date(g.lastSeen).toISOString()}.`),
        source: 'computed',
      });
    }

    const byCategory = groupFailures(failures, 'category');
    cards.push({
      title: 'Failure categories',
      severity: 'info',
      detail: byCategory.map((g) => `${g.category}: ${g.count}`).join(' · '),
      evidence: byCategory.map((g) => `${g.category} — ${g.count} failure(s). Example: ${normalizeError(g.sampleError)}`),
      source: 'computed',
    });
  }

  return cards;
}

export async function aiInsights(): Promise<{ cards: InsightCard[]; aiError: string | null }> {
  const computed = computedInsights();
  const provider = getProvider();

  if (!provider.configured) {
    return { cards: computed, aiError: provider.unavailableReason };
  }

  // Kept deliberately modest: this is the largest prompt the product sends,
  // and input tokens count against the provider per-minute quota.
  const points = trends({ limit: 15 });
  const failures = repo.listFailures({ limit: 120 });

  // Seeded demo history and real executions are kept apart in the evidence
  // rather than pooled, so the model cannot present a demo-derived trend as a
  // real one simply because the two were indistinguishable in its input.
  const realFailures = failures.filter((f) => f.runMeta?.isDemo !== 1);
  const demoFailures = failures.filter((f) => f.runMeta?.isDemo === 1);
  const demoRuns = points.filter((p) => p.isDemo).length;

  const evidence = renderEvidence({
    'Composition of this history — READ FIRST': {
      totalRunsAnalysed: points.length,
      realRuns: points.length - demoRuns,
      seededDemoRuns: demoRuns,
      realFailures: realFailures.length,
      seededDemoFailures: demoFailures.length,
      note:
        demoRuns > 0
          ? 'Part of this history is seeded demo data, not real executions. Any card whose figures include demo runs must say so in its detail.'
          : 'All runs in this history are real executions.',
    },
    'Recent runs (oldest to newest)': points.map((p) => ({
      at: new Date(p.startedAt).toISOString(),
      suite: p.suiteName,
      environment: p.environment,
      passRatePct: p.passRate,
      failed: p.failed,
      total: p.total,
      durationMs: p.durationMs,
      // Seeded sample history, not a real execution. The prompt requires any
      // conclusion resting on these to say so.
      isDemoData: p.isDemo,
    })),
    'Failures by application area — REAL runs only': groupFailures(realFailures, 'area').map((g) => ({
      area: g.label, count: g.count, lastSeen: new Date(g.lastSeen).toISOString(),
    })),
    'Failures by application area — SEEDED DEMO runs only': groupFailures(demoFailures, 'area').map((g) => ({
      area: g.label, count: g.count, lastSeen: new Date(g.lastSeen).toISOString(),
    })),
    'Failures by error signature — REAL runs only': groupFailures(realFailures, 'error').slice(0, 8).map((g) => ({
      error: g.label, count: g.count, category: g.category,
    })),
    'Failures by error signature — SEEDED DEMO runs only': groupFailures(demoFailures, 'error').slice(0, 5).map((g) => ({
      error: g.label, count: g.count, category: g.category,
    })),
    'Potentially flaky tests (computed across BOTH real and seeded demo runs)': flakyCandidates().slice(0, 8).map((f) => ({
      title: f.title, runs: f.runs, passed: f.passed, failed: f.failed,
      passedAfterRetry: f.passedAfterRetry, signals: f.signals, confidence: f.confidence,
    })),
  });

  try {
    const response = await provider.complete({
      system: INSIGHTS_SYSTEM,
      messages: [{ role: 'user', content: `${evidence}\n\nProduce insight cards.` }],
      maxTokens: 1800,
      json: true,
    });
    const parsed = parseJsonResponse<{ cards: Omit<InsightCard, 'source'>[] }>(response.text);
    const aiCards: InsightCard[] = (parsed.cards ?? []).map((c) => ({
      ...c,
      evidence: normalizeStringArray(c.evidence),
      source: 'ai' as const,
    }));
    return { cards: [...computed, ...aiCards], aiError: null };
  } catch (e) {
    // Computed insights still render; the AI layer degrades on its own.
    const msg =
      e instanceof AIUnavailableError ? e.message : `AI insight generation failed: ${(e as Error).message}`;
    return { cards: computed, aiError: msg };
  }
}
