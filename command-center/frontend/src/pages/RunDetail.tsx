import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Ban, ExternalLink, RefreshCw, RotateCcw, Sparkles, Terminal, TriangleAlert,
} from 'lucide-react';
import type { LiveContext } from '../App';
import { ALLURE_URL, api } from '../services/api';
import { useAction, useAsync } from '../hooks/useAsync';
import { formatDateTime, formatDuration, formatPct, passRate, shortFile, truncate } from '../services/format';
import type { LiveTest, RunSummary, TestResult } from '../types';
import {
  Badge, Button, Card, CodeBlock, DemoBadge, EmptyState, ErrorState, InfoNote, ProgressBar,
  SectionHeading, SkeletonRows, Stat, StatusBadge, StatusIcon,
} from '../components/ui';
import { GroundingNotice } from '../components/AIPanels';

export default function RunDetail({ live }: { live: LiveContext }) {
  const { id = '' } = useParams();
  const stored = useAsync(() => api.run(id), [id]);
  const liveState = live.runs[id] ?? null;
  const isRunning = liveState?.status === 'running';
  const [showLog, setShowLog] = useState(false);

  // When the live run finishes, pull the persisted record so the page shows
  // stored results, the Allure link and any saved AI summary.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && liveState && liveState.status !== 'running') stored.reload();
    wasRunning.current = liveState?.status === 'running';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.status]);

  if (stored.loading && !liveState) return <SkeletonRows rows={6} />;

  if (stored.error && !liveState) {
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState title="Run not found" message={stored.error} onRetry={stored.reload} />
      </div>
    );
  }

  const run = stored.data?.run ?? null;
  const results = stored.data?.results ?? [];

  const total = liveState?.total ?? run?.total ?? 0;
  const passed = liveState?.passed ?? run?.passed ?? 0;
  const failed = liveState?.failed ?? run?.failed ?? 0;
  const skipped = liveState?.skipped ?? run?.skipped ?? 0;
  const completed = liveState?.completed ?? run?.total ?? 0;
  const duration = liveState?.elapsedMs ?? run?.durationMs ?? 0;
  const status = liveState?.status ?? run?.status ?? 'queued';
  const rate = passRate(passed, total, skipped);

  return (
    <div className="space-y-5">
      <BackLink />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
              {liveState?.suiteName ?? run?.suiteName ?? 'Execution'} Execution
            </h1>
            <StatusBadge status={status} />
            {run?.isDemo === 1 && <DemoBadge />}
            {run?.rerunOfRunId && (
              <Link to={`/runs/${run.rerunOfRunId}`}>
                <Badge tone="info">Rerun of a previous run</Badge>
              </Link>
            )}
          </div>
          <p className="mt-1 text-[13px] text-neutral-500 dark:text-neutral-400">
            {isRunning ? 'Running…' : status === 'error' ? 'Did not complete' : 'Execution complete'}
          </p>
        </div>

        {isRunning && (
          <CancelButton runId={id} />
        )}
      </div>

      {(liveState?.errorMessage || run?.errorMessage) && (
        <ErrorState
          title="Execution problem"
          message={[liveState?.errorMessage ?? run?.errorMessage, liveState?.hint].filter(Boolean).join('\n\n')}
        />
      )}

      <Card>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label="Total" value={total} />
          <Stat label="Passed" value={passed} tone="pass" />
          <Stat label="Failed" value={failed} tone={failed > 0 ? 'fail' : undefined} />
          <Stat label="Skipped" value={skipped} />
          <Stat
            label="Pass rate"
            value={total ? formatPct(rate) : '—'}
            tone={rate >= 95 ? 'pass' : rate >= 80 ? 'warn' : 'fail'}
          />
        </div>

        <div className="mt-5">
          <ProgressBar
            value={completed}
            total={total}
            tone={failed > 0 ? 'fail' : isRunning ? 'info' : 'pass'}
          />
          <p className="tnum mt-2 text-[12px] text-neutral-500 dark:text-neutral-400">
            {completed} / {total} tests completed · elapsed {formatDuration(duration)}
            {liveState && liveState.flaky > 0 && ` · ${liveState.flaky} passed after retry`}
          </p>
        </div>

        <dl className="mt-5 grid gap-x-6 gap-y-2 border-t border-line pt-4 text-[13px] sm:grid-cols-2 lg:grid-cols-4 dark:border-neutral-800">
          <Meta label="Environment">{liveState?.environment ?? run?.environment ?? '—'}</Meta>
          <Meta label="Browser">{liveState?.project ?? run?.project ?? '—'}</Meta>
          <Meta label="Started">{formatDateTime(liveState?.startedAt ?? run?.startedAt)}</Meta>
          <Meta label="Completed">
            {isRunning ? 'in progress' : formatDateTime(liveState?.completedAt ?? run?.completedAt)}
          </Meta>
        </dl>

        <div className="mt-4 rounded-md border border-line bg-neutral-50 p-2.5 dark:border-neutral-800 dark:bg-neutral-950">
          <code className="mono block overflow-x-auto whitespace-pre text-[11.5px] text-neutral-600 dark:text-neutral-400">
            {liveState?.command ?? run?.command ?? ''}
          </code>
        </div>
      </Card>

      <div className="flex flex-wrap gap-2">
        <a
          href={ALLURE_URL}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[13px] font-medium ${
            stored.data?.allure.reportExists
              ? 'bg-brand-600 text-white hover:bg-brand-700'
              : 'pointer-events-none border border-line text-neutral-400 dark:border-neutral-800'
          }`}
        >
          View Allure Report <ExternalLink size={13} />
        </a>
        <Link
          to={`/failures?runId=${id}`}
          className={`inline-flex items-center gap-1.5 rounded-md border border-line px-3.5 py-2 text-[13px] font-medium ${
            failed > 0
              ? 'text-neutral-800 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-800'
              : 'pointer-events-none text-neutral-400'
          } dark:border-neutral-700`}
        >
          <TriangleAlert size={13} /> View Failures ({failed})
        </Link>
        <RerunFailedButton runId={id} failed={failed} disabled={isRunning} live={live} />
        <Button size="md" onClick={() => setShowLog((v) => !v)}>
          <Terminal size={13} /> {showLog ? 'Hide' : 'Show'} execution log
        </Button>
        <Button size="md" onClick={stored.reload}>
          <RefreshCw size={13} /> Refresh
        </Button>
      </div>

      {showLog && (
        <Card>
          <SectionHeading title="Playwright output" description="Raw stdout and stderr from the run." />
          <CodeBlock maxHeight={340}>
            {live.logs[id] ?? 'No output captured for this run in this browser session.'}
          </CodeBlock>
        </Card>
      )}

      <AISummarySection runId={id} finished={!isRunning} existing={stored.data?.aiSummary?.payload ?? null} />

      <Card padded={false}>
        <div className="p-5 pb-0">
          <SectionHeading
            title={isRunning ? 'Live test stream' : 'Test results'}
            description={isRunning ? 'Updates arrive over WebSocket as each test finishes.' : undefined}
          />
        </div>
        <TestStream liveTests={liveState?.tests ?? null} results={results} isRunning={isRunning} />
      </Card>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/runs"
      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
    >
      <ArrowLeft size={14} /> All runs
    </Link>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
        {label}
      </dt>
      <dd className="mt-0.5 font-medium text-neutral-800 dark:text-neutral-200">{children}</dd>
    </div>
  );
}

function CancelButton({ runId }: { runId: string }) {
  const cancel = useAction(() => api.cancelRun(runId));
  return (
    <div className="text-right">
      <Button variant="danger" onClick={() => cancel.invoke()} pending={cancel.pending}>
        <Ban size={14} /> Stop execution
      </Button>
      {cancel.error && <p className="mt-1.5 text-[12px] text-fail">{cancel.error}</p>}
    </div>
  );
}

function RerunFailedButton({
  runId, failed, disabled, live,
}: { runId: string; failed: number; disabled: boolean; live: LiveContext }) {
  const rerun = useAction(() => api.rerunFailed(runId));
  return (
    <div className="flex flex-col">
      <Button
        onClick={async () => {
          const state = await rerun.invoke();
          if (state) {
            live.upsert(state);
            window.location.assign(`/runs/${state.runId}`);
          }
        }}
        pending={rerun.pending}
        disabled={disabled || failed === 0}
        title={failed === 0 ? 'This run has no failed tests' : 'Rerun only the failed tests'}
      >
        <RotateCcw size={13} /> Rerun Failed ({failed})
      </Button>
      {rerun.error && <p className="mt-1.5 text-[12px] text-fail">{rerun.error}</p>}
    </div>
  );
}

function AISummarySection({
  runId, finished, existing,
}: { runId: string; finished: boolean; existing: RunSummary | null }) {
  const [summary, setSummary] = useState<RunSummary | null>(existing);
  useEffect(() => setSummary(existing), [existing]);

  const generate = useAction(async (force: boolean) => {
    const s = await api.summariseRun(runId, force);
    setSummary(s);
    return s;
  });

  const tone = summary?.riskLevel === 'high' ? 'fail' : summary?.riskLevel === 'medium' ? 'warn' : 'pass';

  return (
    <Card>
      <SectionHeading
        title="AI Execution Summary"
        description="Generated only from this run's recorded counters and failures."
        action={
          <Button
            variant={summary ? 'secondary' : 'primary'}
            size="sm"
            onClick={() => generate.invoke(Boolean(summary))}
            pending={generate.pending}
            disabled={!finished}
            title={!finished ? 'Available once the run completes' : undefined}
          >
            <Sparkles size={13} /> {summary ? 'Regenerate' : 'Generate AI Summary'}
          </Button>
        }
      />

      {generate.error && <ErrorState title="AI summary unavailable" message={generate.error} />}

      {!summary && !generate.error && (
        <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
          {finished
            ? 'No summary generated for this run yet.'
            : 'The summary can be generated once the execution finishes.'}
        </p>
      )}

      {summary && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tone}>Risk: {summary.riskLevel}</Badge>
            <span className="text-[12px] text-neutral-500 dark:text-neutral-400">{summary.riskRationale}</span>
          </div>

          <p className="text-[14px] font-medium text-neutral-900 dark:text-neutral-100">{summary.headline}</p>

          {summary.observations.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Key observations
              </p>
              <ul className="space-y-1.5">
                {summary.observations.map((o, i) => (
                  <li key={i} className="flex gap-2 text-[13px] text-neutral-700 dark:text-neutral-300">
                    <span className="text-neutral-400">•</span>
                    <span>{o}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-md border border-line bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-950">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Recommended investigation
            </p>
            <p className="text-[13px] text-neutral-700 dark:text-neutral-300">
              {summary.recommendedInvestigation}
            </p>
          </div>

          <GroundingNotice grounding={summary.grounding} />
        </div>
      )}
    </Card>
  );
}

/** Live stream while running; the stored result table once finished. */
function TestStream({
  liveTests, results, isRunning,
}: { liveTests: LiveTest[] | null; results: TestResult[]; isRunning: boolean }) {
  const rows = useMemo(() => {
    if (isRunning && liveTests) {
      const order = { running: 0, failed: 1, timedOut: 1, passed: 2, skipped: 3, pending: 4 } as Record<string, number>;
      return [...liveTests].sort(
        (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.title.localeCompare(b.title),
      );
    }
    if (results.length) return results;
    return liveTests ?? [];
  }, [isRunning, liveTests, results]);

  if (!rows.length) {
    return (
      <div className="p-5">
        <EmptyState title="No test results recorded" description="The run produced no per-test results." />
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line dark:divide-neutral-800">
      {rows.map((t, i) => {
        const isStored = 'id' in t;
        const stored = isStored ? (t as TestResult) : null;
        const title = 'titlePath' in t && Array.isArray(t.titlePath) ? t.titlePath.join(' > ') : t.title;
        const error = stored?.errorMessage ?? (t as LiveTest).error;
        return (
          <li key={`${t.file}-${t.line}-${i}`} className="flex items-start gap-3 px-5 py-2.5">
            <span className="mt-0.5 shrink-0">
              <StatusIcon status={t.status} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] text-neutral-800 dark:text-neutral-200">
                <span className="text-neutral-500 dark:text-neutral-500">{shortFile(t.file)} › </span>
                {title}
              </p>
              {error && (
                <p className="mono mt-1 truncate text-[11.5px] text-fail">{truncate(error, 180)}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {t.retry > 0 && <Badge tone="warn">retry {t.retry}</Badge>}
              {stored && <Link
                to={`/failures/${stored.id}`}
                className={`text-[12px] font-medium ${
                  stored.status === 'failed' || stored.status === 'timedOut'
                    ? 'text-brand-600 hover:underline'
                    : 'hidden'
                }`}
              >
                Details
              </Link>}
              <span className="tnum w-16 text-right text-[12px] text-neutral-500 dark:text-neutral-400">
                {t.status === 'pending' ? '—' : formatDuration(t.duration)}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
