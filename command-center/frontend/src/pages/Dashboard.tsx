import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity, Database, ExternalLink, FlaskConical, Play, RefreshCw, ServerCrash, Sparkles,
} from 'lucide-react';
import type { LiveContext } from '../App';
import { ALLURE_URL, api } from '../services/api';
import { useAction, useAsync } from '../hooks/useAsync';
import { formatDuration, formatPct, formatRelative } from '../services/format';
import type { Suite } from '../types';
import {
  Badge, Button, Card, DemoBadge, EmptyState, ErrorState, InfoNote, ProgressBar, SectionHeading,
  SkeletonRows, Stat, StatusBadge,
} from '../components/ui';
import { ExecutionPanel } from '../components/ExecutionPanel';

export default function Dashboard({ live }: { live: LiveContext }) {
  const framework = useAsync(() => api.framework(), []);
  const runs = useAsync(() => api.runs({ limit: '5' }), []);
  const navigate = useNavigate();
  const [configOpen, setConfigOpen] = useState(false);

  const seed = useAction(async () => {
    const r = await api.seedDemoData();
    framework.reload();
    runs.reload();
    return r;
  });

  if (framework.loading) {
    return (
      <div className="space-y-5">
        <SkeletonRows rows={3} />
        <SkeletonRows rows={5} />
      </div>
    );
  }

  if (framework.error || !framework.data) {
    return (
      <ErrorState
        title="Cannot load the Command Center"
        message={framework.error ?? 'No data returned from the backend.'}
        onRetry={framework.reload}
      />
    );
  }

  const fw = framework.data;
  const runnableSuites = fw.suites.filter((s) => !s.custom);
  const recent = runs.data?.runs ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">Dashboard</h1>
          <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">
            Automation health for{' '}
            <span className="mono">{fw.frameworkRoot.split(/[\\/]/).pop()}</span>
            {fw.playwrightVersion && ` · Playwright ${fw.playwrightVersion}`}
            {` · ${fw.tests.length} tests discovered`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => framework.reload()}>
            <RefreshCw size={13} /> Refresh
          </Button>
          <Button size="sm" variant="primary" onClick={() => setConfigOpen((v) => !v)}>
            <Play size={13} /> {configOpen ? 'Hide configuration' : 'Configure a run'}
          </Button>
        </div>
      </div>

      {!fw.ok && (
        <ErrorState
          title="Playwright discovery failed"
          message={fw.error ?? 'The existing framework could not be inspected.'}
          onRetry={() => framework.reload()}
        />
      )}

      {fw.ok && fw.tags.length === 0 && (
        <InfoNote tone="warn">
          No Playwright tags were found in this framework, so the Smoke, Sanity and Regression suites
          cannot resolve to tests. Tag tests with <code className="mono">{'{ tag: [\'@smoke\'] }'}</code>{' '}
          to populate them.
        </InfoNote>
      )}

      {live.activeRun && (
        <Card className="border-brand-500/30 bg-brand-50 dark:border-blue-900 dark:bg-blue-950/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[13px] font-medium text-brand-700 dark:text-blue-200">
                <span className="size-2 rounded-full bg-brand-600 cc-pulse" />
                {live.activeRun.suiteName} executing on {live.activeRun.environment}
              </p>
              <div className="mt-2.5 max-w-lg">
                <ProgressBar value={live.activeRun.completed} total={live.activeRun.total} />
              </div>
              <p className="tnum mt-1.5 text-[12px] text-neutral-600 dark:text-neutral-400">
                {live.activeRun.completed} / {live.activeRun.total} tests · {live.activeRun.passed} passed ·{' '}
                {live.activeRun.failed} failed · {formatDuration(live.activeRun.elapsedMs)}
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={() => navigate(`/runs/${live.activeRun!.runId}`)}>
              View live execution
            </Button>
          </div>
        </Card>
      )}

      {configOpen && (
        <ExecutionPanel
          framework={fw}
          activeRun={live.activeRun}
          onStarted={live.upsert}
        />
      )}

      <section>
        <SectionHeading
          title="Test suites"
          description="Counts are discovered live from the framework's own tags."
        />
        {runnableSuites.length === 0 ? (
          <EmptyState icon={<FlaskConical size={26} />} title="No suites configured" />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {runnableSuites.map((s) => (
              <SuiteCard
                key={s.id}
                suite={s}
                framework={fw}
                live={live}
                disabled={Boolean(live.activeRun)}
              />
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <SectionHeading
              title="Recent executions"
              action={
                <Link to="/runs" className="text-[12px] font-medium text-brand-600 hover:underline">
                  View all
                </Link>
              }
            />
            {runs.loading ? (
              <SkeletonRows rows={4} />
            ) : recent.length === 0 ? (
              <EmptyState
                icon={<Activity size={26} />}
                title="No executions recorded yet"
                description="Run a suite above, or seed labelled demo history to explore trends and AI insights first."
                action={
                  <Button size="sm" onClick={() => seed.invoke()} pending={seed.pending}>
                    <Database size={13} /> Load demo data
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-line dark:divide-neutral-800">
                {recent.map((r) => (
                  <li key={r.id}>
                    <Link
                      to={`/runs/${r.id}`}
                      className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded px-2 py-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/60"
                    >
                      <StatusBadge status={r.status} />
                      <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-200">
                        {r.suiteName}
                      </span>
                      <Badge tone="skip">{r.environment}</Badge>
                      {r.isDemo === 1 && <DemoBadge />}
                      <span className="tnum ml-auto text-[12px] text-neutral-500 dark:text-neutral-400">
                        {formatPct(r.passRate)} · {formatDuration(r.durationMs)} · {formatRelative(r.startedAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {runs.error && (
              <div className="mt-3">
                <ErrorState message={runs.error} onRetry={runs.reload} />
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <SectionHeading title="Allure" description="Detailed reporting lives in Allure." />
            <dl className="space-y-2 text-[13px]">
              <Row label="Results">
                {fw.allure.resultCount > 0
                  ? `${fw.allure.resultCount} result file${fw.allure.resultCount === 1 ? '' : 's'}`
                  : 'none yet'}
              </Row>
              <Row label="Report">
                {fw.allure.reportExists ? `generated ${formatRelative(fw.allure.reportGeneratedAt)}` : 'not generated'}
              </Row>
            </dl>
            <div className="mt-4">
              <a
                href={ALLURE_URL}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[13px] font-medium ${
                  fw.allure.reportExists
                    ? 'bg-brand-600 text-white hover:bg-brand-700'
                    : 'pointer-events-none border border-line text-neutral-400 dark:border-neutral-800'
                }`}
              >
                View Allure Report <ExternalLink size={13} />
              </a>
            </div>
          </Card>

          <Card>
            <SectionHeading title="AI layer" />
            <dl className="space-y-2 text-[13px]">
              <Row label="Provider">{fw.ai.provider}</Row>
              <Row label="Model">{fw.ai.model}</Row>
              <Row label="Status">
                {fw.ai.configured ? <Badge tone="pass">Ready</Badge> : <Badge tone="skip">Disabled</Badge>}
              </Row>
            </dl>
            {!fw.ai.configured && (
              <p className="mt-3 text-[12px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                {fw.ai.unavailableReason}
              </p>
            )}
            <div className="mt-4">
              <Link
                to="/insights"
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-brand-600 hover:underline"
              >
                <Sparkles size={13} /> Open AI Insights
              </Link>
            </div>
          </Card>

          {fw.demoDataPresent && (
            <InfoNote tone="warn">
              Demo history is loaded. Rows sourced from it are marked <strong>Demo Data</strong>. Clear it
              from <Link to="/settings" className="underline">Settings</Link>.
            </InfoNote>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-neutral-500 dark:text-neutral-400">{label}</dt>
      <dd className="truncate text-right font-medium text-neutral-800 dark:text-neutral-200">{children}</dd>
    </div>
  );
}

function SuiteCard({
  suite, framework, live, disabled,
}: {
  suite: Suite;
  framework: import('../types').FrameworkSnapshot;
  live: LiveContext;
  disabled: boolean;
}) {
  const navigate = useNavigate();
  const start = useAction(api.startRun);
  const health = suite.health;
  const last = health.lastRun;
  const running = live.activeRun?.suiteId === suite.id;

  async function run() {
    const state = await start.invoke({
      suiteId: suite.id,
      environmentId: framework.defaultEnvironment,
      project: framework.projects[0] ?? '',
      options: framework.defaultOptions,
    });
    if (state) {
      live.upsert(state);
      navigate(`/runs/${state.runId}`);
    }
  }

  const noTests = suite.testCount === 0;

  return (
    <Card className="flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">{suite.name}</h3>
          <p className="tnum mt-0.5 text-[12px] text-neutral-500 dark:text-neutral-400">
            {suite.testCount ?? '—'} test{suite.testCount === 1 ? '' : 's'} · {suite.files} file
            {suite.files === 1 ? '' : 's'}
            {suite.grep && (
              <>
                {' · '}
                <code className="mono">{suite.grep}</code>
              </>
            )}
          </p>
        </div>
        {running ? (
          <Badge tone="running">
            <span className="size-1.5 rounded-full bg-current cc-pulse" /> Running
          </Badge>
        ) : last ? (
          <StatusBadge status={last.status} />
        ) : (
          <Badge tone="skip">Never run</Badge>
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <Stat
          label="Pass rate"
          value={health.passRate === null ? '—' : formatPct(health.passRate)}
          tone={health.passRate === null ? undefined : health.passRate >= 95 ? 'pass' : health.passRate >= 80 ? 'warn' : 'fail'}
        />
        <Stat label="Duration" value={health.avgDurationMs === null ? '—' : formatDuration(health.avgDurationMs)} />
        <Stat label="Runs" value={health.runsRecorded} />
      </div>

      <p className="mt-3 text-[12px] text-neutral-500 dark:text-neutral-400">
        Last execution: {last ? formatRelative(last.startedAt) : 'never'}
        {last?.isDemo === 1 && (
          <>
            {' '}
            <DemoBadge />
          </>
        )}
      </p>

      {health.trend.length > 1 && (
        <div className="mt-3 flex h-8 items-end gap-0.5" aria-hidden>
          {health.trend.map((v, i) => (
            <div
              key={i}
              title={`${v.toFixed(1)}%`}
              className={`flex-1 rounded-t-[2px] ${v >= 95 ? 'bg-pass' : v >= 80 ? 'bg-warn' : 'bg-fail'}`}
              style={{ height: `${Math.max(8, v)}%` }}
            />
          ))}
        </div>
      )}

      {start.error && <p className="mt-3 text-[12px] text-fail">{start.error}</p>}

      <div className="mt-4 flex items-center gap-2 pt-1">
        <Button
          variant="primary"
          size="sm"
          onClick={run}
          pending={start.pending}
          disabled={disabled || noTests || !framework.ok}
          title={noTests ? `No test carries the ${suite.grep} tag` : undefined}
        >
          <Play size={13} /> Run {suite.name}
        </Button>
        {last && (
          <Link
            to={`/runs/${last.id}`}
            className="text-[12px] font-medium text-brand-600 hover:underline"
          >
            Last result
          </Link>
        )}
      </div>

      {noTests && framework.ok && (
        <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-warn">
          <ServerCrash size={12} className="mt-0.5 shrink-0" />
          No test carries {suite.grep}.
        </p>
      )}
    </Card>
  );
}
