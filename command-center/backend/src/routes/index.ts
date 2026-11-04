import { Router, type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config, paths } from '../config.js';
import { repo } from '../db/repo.js';
import {
  discoverFramework,
  loadEnvironments,
  loadSuites,
  testsForSuite,
} from '../framework/discovery.js';
import { executionManager } from '../execution/manager.js';
import { DEFAULT_OPTIONS } from '../execution/runner.js';
import { allureStatus, generateAllureReport } from '../allure/report.js';
import {
  classifyError,
  flakyCandidates,
  groupFailures,
  historicalContext,
  passRate,
  suiteHealth,
  trends,
} from '../analytics/index.js';
import { aiInsights, analyseFailure, computedInsights, summariseRun } from '../ai/service.js';
import { getProvider } from '../ai/provider.js';
import { seedDemoData } from '../demo/seed.js';

/** Wraps an async handler so a rejection becomes a normal Express error. */
const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

export const api = Router();

/* -------------------------------------------------------------------------- */
/* Framework discovery                                                         */
/* -------------------------------------------------------------------------- */

api.get(
  '/framework',
  wrap(async (req, res) => {
    const snapshot = await discoverFramework(req.query.refresh === 'true');
    const { environments, default: defaultEnv } = loadEnvironments();
    const suites = loadSuites();

    res.json({
      ...snapshot,
      environments,
      defaultEnvironment: defaultEnv,
      defaultOptions: DEFAULT_OPTIONS,
      suites: suites.map((s) => {
        const tests = snapshot.ok ? testsForSuite(snapshot, s) : [];
        return {
          ...s,
          testCount: s.custom ? null : tests.length,
          files: [...new Set(tests.map((t) => t.file))].length,
          health: suiteHealth(s.id),
        };
      }),
      allure: allureStatus(),
      ai: {
        provider: getProvider().name,
        model: getProvider().model,
        configured: getProvider().configured,
        unavailableReason: getProvider().unavailableReason,
      },
      demoDataPresent: repo.hasDemoData(),
      hasHistory: repo.hasAnyRuns(),
    });
  }),
);

api.get(
  '/framework/tests',
  wrap(async (req, res) => {
    const snapshot = await discoverFramework();
    const suiteId = req.query.suite as string | undefined;
    const suites = loadSuites();
    const suite = suiteId ? suites.find((s) => s.id === suiteId) : undefined;
    res.json({
      ok: snapshot.ok,
      error: snapshot.error,
      tests: suite && !suite.custom ? testsForSuite(snapshot, suite) : snapshot.tests,
    });
  }),
);

/* -------------------------------------------------------------------------- */
/* Execution                                                                   */
/* -------------------------------------------------------------------------- */

api.post(
  '/runs',
  wrap(async (req, res) => {
    const state = await executionManager.start({
      suiteId: req.body?.suiteId ?? 'smoke',
      environmentId: req.body?.environmentId ?? loadEnvironments().default,
      project: req.body?.project ?? '',
      options: req.body?.options ?? {},
      grep: req.body?.grep ?? null,
      locations: req.body?.locations ?? [],
      rerunOfRunId: req.body?.rerunOfRunId ?? null,
    });
    res.status(201).json(state);
  }),
);

/** Reruns only the tests that failed in a previous run, by location. */
api.post(
  '/runs/:id/rerun-failed',
  wrap(async (req, res) => {
    const previous = repo.getRun(req.params.id);
    if (!previous) return res.status(404).json({ error: `No run with id ${req.params.id}.` });

    const failed = repo
      .getResultsForRun(req.params.id)
      .filter((r) => r.status === 'failed' || r.status === 'timedOut');

    if (!failed.length) {
      return res.status(400).json({ error: 'That run has no failed tests to rerun.' });
    }

    const locations = [...new Set(failed.map((f) => `${f.file}:${f.line}`))];
    const state = await executionManager.start({
      suiteId: previous.suiteId,
      environmentId: previous.environment,
      project: previous.project,
      options: previous.options ?? {},
      locations,
      rerunOfRunId: previous.id,
    });
    res.status(201).json(state);
  }),
);

api.get('/runs/active', (_req, res) => {
  res.json({ runs: executionManager.listActive() });
});

api.get('/runs/live/:id', (req, res) => {
  const state = executionManager.getState(req.params.id);
  if (!state) return res.status(404).json({ error: 'That run is not currently in memory. Open its detail page for stored results.' });
  res.json(state);
});

api.get('/runs/live/:id/logs', (req, res) => {
  res.type('text/plain').send(executionManager.getLogs(req.params.id) || 'No output captured yet.');
});

api.post('/runs/:id/cancel', (req, res) => {
  const ok = executionManager.cancel(req.params.id);
  if (!ok) return res.status(409).json({ error: 'That run is not currently executing.' });
  res.json({ cancelled: true });
});

/* -------------------------------------------------------------------------- */
/* History                                                                     */
/* -------------------------------------------------------------------------- */

api.get('/runs', (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  const { rows, total } = repo.listRuns({
    suiteId: q.suite,
    environment: q.environment,
    project: q.project,
    status: q.status,
    from: q.from ? Number(q.from) : undefined,
    to: q.to ? Number(q.to) : undefined,
    limit: q.limit ? Number(q.limit) : 100,
    offset: q.offset ? Number(q.offset) : 0,
  });
  res.json({
    total,
    runs: rows.map((r) => ({ ...r, passRate: passRate(r.passed, r.total, r.skipped) })),
  });
});

api.get('/runs/:id', (req, res) => {
  const run = repo.getRun(req.params.id);
  if (!run) return res.status(404).json({ error: `No run with id ${req.params.id}.` });

  const results = repo.getResultsForRun(req.params.id);
  const live = executionManager.getState(req.params.id);

  res.json({
    run: { ...run, passRate: passRate(run.passed, run.total, run.skipped) },
    results: results.map((r) => ({ ...r, category: classifyError(r.errorMessage, r.status) })),
    live,
    allure: allureStatus(),
    aiSummary: repo.getAnalysis('run-summary', { runId: req.params.id }),
  });
});

/* -------------------------------------------------------------------------- */
/* Failures                                                                    */
/* -------------------------------------------------------------------------- */

api.get('/failures', (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  const failures = repo.listFailures({
    runId: q.runId,
    environment: q.environment,
    suiteId: q.suite,
    limit: q.limit ? Number(q.limit) : 200,
  });

  res.json({
    failures: failures.map((f) => ({
      ...f,
      category: classifyError(f.errorMessage, f.status),
      environment: f.runMeta?.environment ?? null,
      suiteName: f.runMeta?.suiteName ?? null,
      executedAt: f.runMeta?.runStartedAt ?? f.startedAt,
      isDemo: f.runMeta?.isDemo === 1,
      hasAnalysis: Boolean(repo.getAnalysis('failure', { testResultId: f.id })),
    })),
    groups: {
      byCategory: groupFailures(failures, 'category'),
      byArea: groupFailures(failures, 'area'),
      byError: groupFailures(failures, 'error'),
      byTest: groupFailures(failures, 'test'),
      byFile: groupFailures(failures, 'file'),
    },
  });
});

api.get('/failures/:resultId', (req, res) => {
  const id = Number(req.params.resultId);
  const result = repo.getResult(id);
  if (!result) return res.status(404).json({ error: `No test result with id ${id}.` });
  const run = repo.getRun(result.runId);

  res.json({
    result: { ...result, category: classifyError(result.errorMessage, result.status) },
    run,
    history: historicalContext(result.testKey, result.runId),
    analysis: repo.getAnalysis('failure', { testResultId: id }),
    allure: allureStatus(),
  });
});

/* -------------------------------------------------------------------------- */
/* Analytics                                                                   */
/* -------------------------------------------------------------------------- */

api.get('/trends', (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  const points = trends({ suiteId: q.suite, environment: q.environment, limit: q.limit ? Number(q.limit) : 30 });
  res.json({
    points,
    flaky: flakyCandidates(),
    summary: {
      runs: points.length,
      avgPassRate: points.length
        ? Number((points.reduce((a, p) => a + p.passRate, 0) / points.length).toFixed(2))
        : null,
      avgDurationMs: points.length
        ? Math.round(points.reduce((a, p) => a + p.durationMs, 0) / points.length)
        : null,
      totalFailures: points.reduce((a, p) => a + p.failed, 0),
    },
  });
});

api.get('/flaky', (_req, res) => {
  res.json({ candidates: flakyCandidates() });
});

/* -------------------------------------------------------------------------- */
/* AI                                                                          */
/* -------------------------------------------------------------------------- */

api.get('/ai/status', (_req, res) => {
  const p = getProvider();
  res.json({
    provider: p.name,
    model: p.model,
    configured: p.configured,
    unavailableReason: p.unavailableReason,
    supportedProviders: ['anthropic', 'openai', 'azure-openai', 'groq', 'local', 'none'],
  });
});

api.post(
  '/ai/failures/:resultId',
  wrap(async (req, res) => {
    const analysis = await analyseFailure(Number(req.params.resultId), req.query.force === 'true');
    res.json(analysis);
  }),
);

api.post(
  '/ai/runs/:id/summary',
  wrap(async (req, res) => {
    const summary = await summariseRun(req.params.id, req.query.force === 'true');
    res.json(summary);
  }),
);

api.get(
  '/ai/insights',
  wrap(async (_req, res) => {
    res.json(await aiInsights());
  }),
);

api.get('/ai/insights/computed', (_req, res) => {
  res.json({ cards: computedInsights(), aiError: null });
});

/* -------------------------------------------------------------------------- */
/* Allure + artifacts                                                          */
/* -------------------------------------------------------------------------- */

api.get('/allure/status', (_req, res) => {
  res.json({ ...allureStatus(), reportUrl: '/allure/index.html' });
});

api.post(
  '/allure/generate',
  wrap(async (_req, res) => {
    const result = await generateAllureReport();
    res.status(result.ok ? 200 : 422).json({ ...result, ...allureStatus(), reportUrl: '/allure/index.html' });
  }),
);

/**
 * Serves an artifact produced by Playwright (screenshot, video, trace, log).
 * The path is confined to the framework root so a crafted path cannot escape.
 */
api.get('/artifacts', (req, res) => {
  const rel = String(req.query.path ?? '');
  if (!rel) return res.status(400).json({ error: 'A "path" query parameter is required.' });

  const resolved = path.resolve(paths.frameworkRoot, rel);
  const root = path.resolve(paths.frameworkRoot);
  if (!resolved.startsWith(root + path.sep)) {
    return res.status(403).json({ error: 'Artifact path is outside the framework directory.' });
  }
  if (!fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'That artifact no longer exists on disk. Playwright clears test-results/ at the start of each run.' });
  }
  if (req.query.download === 'true') return res.download(resolved);
  res.sendFile(resolved);
});

/* -------------------------------------------------------------------------- */
/* Settings + demo data                                                        */
/* -------------------------------------------------------------------------- */

api.get(
  '/settings',
  wrap(async (_req, res) => {
    const snapshot = await discoverFramework();
    const p = getProvider();
    res.json({
      framework: {
        root: paths.frameworkRoot,
        configPath: paths.playwrightConfig,
        playwrightVersion: snapshot.playwrightVersion,
        projects: snapshot.projects,
        reporters: snapshot.reporters,
        npmScripts: snapshot.npmScripts,
        testCount: snapshot.tests.length,
        discoveryError: snapshot.error,
      },
      environments: loadEnvironments(),
      suites: loadSuites(),
      allure: allureStatus(),
      ai: { provider: p.name, model: p.model, configured: p.configured, unavailableReason: p.unavailableReason },
      database: { path: config.databaseUrl, hasHistory: repo.hasAnyRuns(), demoDataPresent: repo.hasDemoData() },
      server: { port: config.port, maxConcurrentRuns: config.maxConcurrentRuns },
    });
  }),
);

api.post(
  '/demo-data',
  wrap(async (_req, res) => {
    const created = await seedDemoData();
    res.json({ created, demoDataPresent: repo.hasDemoData() });
  }),
);

api.delete('/demo-data', (_req, res) => {
  repo.clearDemoData();
  res.json({ cleared: true, demoDataPresent: repo.hasDemoData() });
});
