import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Clapperboard, Download, ExternalLink, FileText, Image as ImageIcon, Route, Sparkles,
} from 'lucide-react';
import { ALLURE_URL, api, artifactUrl } from '../services/api';
import { useAction, useAsync } from '../hooks/useAsync';
import { formatDateTime, formatDuration, shortFile } from '../services/format';
import type { Attachment, FailureAnalysis } from '../types';
import {
  Badge, Button, Card, CodeBlock, DemoBadge, EmptyState, ErrorState, InfoNote, PatternStrip,
  SectionHeading, SkeletonRows, Stat, StatusBadge,
} from '../components/ui';
import { FailureAnalysisPanel } from '../components/AIPanels';

export default function FailureDetail() {
  const { resultId = '' } = useParams();
  const id = Number(resultId);
  const data = useAsync(() => api.failure(id), [id]);
  const [analysis, setAnalysis] = useState<FailureAnalysis | null>(null);

  useEffect(() => {
    setAnalysis(data.data?.analysis?.payload ?? null);
  }, [data.data]);

  const analyse = useAction(async (force: boolean) => {
    const a = await api.analyseFailure(id, force);
    setAnalysis(a);
    return a;
  });

  if (data.loading) return <SkeletonRows rows={7} />;
  if (data.error || !data.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState title="Failure not found" message={data.error ?? 'No data.'} onRetry={data.reload} />
      </div>
    );
  }

  const { result, run, history } = data.data;
  const isDemo = result.runMeta?.isDemo === 1;

  const screenshots = result.attachments.filter((a) => a.contentType.startsWith('image/'));
  const videos = result.attachments.filter((a) => a.contentType.startsWith('video/'));
  const traces = result.attachments.filter((a) => a.name === 'trace' || a.path.endsWith('.zip'));
  const others = result.attachments.filter(
    (a) => !screenshots.includes(a) && !videos.includes(a) && !traces.includes(a),
  );

  return (
    <div className="space-y-5">
      <BackLink />

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">{result.title}</h1>
          <StatusBadge status={result.status} />
          <Badge tone="skip">{result.category}</Badge>
          {isDemo && <DemoBadge />}
        </div>
        <p className="mono mt-1 text-[12px] text-neutral-500 dark:text-neutral-400">
          {result.file}:{result.line}
        </p>
      </div>

      {isDemo && (
        <InfoNote tone="warn">
          This failure comes from seeded demo history, not from a real Playwright execution. Its error
          message and artifacts are illustrative only.
        </InfoNote>
      )}

      <Card>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Duration" value={formatDuration(result.duration)} />
          <Stat label="Retries" value={result.retry} tone={result.retry > 0 ? 'warn' : undefined} />
          <Stat label="Browser" value={result.project || '—'} />
          <Stat label="Environment" value={String(result.runMeta?.environment ?? run?.environment ?? '—')} />
        </div>

        <dl className="mt-5 grid gap-x-6 gap-y-2 border-t border-line pt-4 text-[13px] sm:grid-cols-2 lg:grid-cols-4 dark:border-neutral-800">
          <Meta label="Suite">{result.suite || run?.suiteName || '—'}</Meta>
          <Meta label="Test file">{shortFile(result.file)}</Meta>
          <Meta label="Executed">{formatDateTime(Number(result.runMeta?.runStartedAt ?? result.startedAt))}</Meta>
          <Meta label="Tags">
            <span className="flex flex-wrap gap-1">
              {result.tags.length ? result.tags.map((t) => <Badge key={t} tone="skip">{t}</Badge>) : '—'}
            </span>
          </Meta>
        </dl>

        <div className="mt-5 flex flex-wrap gap-2">
          {run && (
            <Link
              to={`/runs/${run.id}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-[12px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              View execution
            </Link>
          )}
          <a
            href={ALLURE_URL}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-[12px] font-medium dark:border-neutral-700 ${
              data.data.allure.reportExists
                ? 'text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-800'
                : 'pointer-events-none text-neutral-400'
            }`}
          >
            View in Allure <ExternalLink size={12} />
          </a>
          <Button
            size="sm"
            variant={analysis ? 'secondary' : 'primary'}
            onClick={() => analyse.invoke(Boolean(analysis))}
            pending={analyse.pending}
          >
            <Sparkles size={13} /> {analysis ? 'Re-analyse' : 'AI Analyze Failure'}
          </Button>
        </div>
      </Card>

      {analyse.error && (
        <ErrorState
          title="AI analysis unavailable"
          message={`${analyse.error}\n\nEverything else on this page — the error, artifacts and history — is unaffected.`}
        />
      )}

      {analysis && <FailureAnalysisPanel analysis={analysis} />}

      <Card>
        <SectionHeading title="Error" description="Exactly as Playwright reported it." />
        {result.errorMessage ? (
          <CodeBlock>{result.errorMessage}</CodeBlock>
        ) : (
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400">No error message was captured.</p>
        )}
        {result.errorStack && (
          <details className="mt-3">
            <summary className="cursor-pointer text-[12px] font-medium text-neutral-600 dark:text-neutral-400">
              Stack trace and code snippet
            </summary>
            <div className="mt-2">
              <CodeBlock maxHeight={320}>{result.errorStack}</CodeBlock>
            </div>
          </details>
        )}
      </Card>

      <Card>
        <SectionHeading
          title="Historical pattern"
          description="Computed from runs recorded in this Command Center — no AI involved."
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Prior executions" value={history.totalRunsRecorded} />
          <Stat
            label="Prior failures"
            value={history.failures}
            tone={history.failures > 0 ? 'fail' : undefined}
          />
          <Stat label="Failure rate" value={`${history.failureRatePct}%`} />
          <Stat
            label="Consecutive failures"
            value={history.consecutiveFailures}
            tone={history.consecutiveFailures >= 3 ? 'fail' : undefined}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PatternStrip pattern={history.pattern} />
          <span className="text-[12px] text-neutral-500 dark:text-neutral-400">
            oldest → newest · last passed {history.lastPassedAt ? formatDateTime(history.lastPassedAt) : 'never recorded'}
          </span>
        </div>

        <p className="mt-3 text-[13px] text-neutral-700 dark:text-neutral-300">{history.summary}</p>

        {history.similarFailures.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Previous failures of this test
            </p>
            <ul className="divide-y divide-line dark:divide-neutral-800">
              {history.similarFailures.map((f) => (
                <li key={f.resultId} className="py-2">
                  <Link to={`/failures/${f.resultId}`} className="block hover:opacity-80">
                    <span className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="text-neutral-600 dark:text-neutral-400">{formatDateTime(f.at)}</span>
                      <Badge tone="skip">{f.environment}</Badge>
                    </span>
                    <span className="mono mt-0.5 block truncate text-[11.5px] text-fail">
                      {f.error?.split('\n')[0] ?? 'no error message'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card>
        <SectionHeading
          title="Artifacts"
          description="Files produced by Playwright during this run. The Command Center serves them; it does not duplicate them."
        />
        {result.attachments.length === 0 ? (
          <EmptyState
            icon={<FileText size={24} />}
            title="No artifacts recorded"
            description="Enable Capture Screenshots, Record Video or Collect Trace before running to produce them."
          />
        ) : (
          <div className="space-y-5">
            {screenshots.length > 0 && (
              <ArtifactSection title="Screenshots" icon={<ImageIcon size={13} />}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {screenshots.map((a) => (
                    <figure key={a.path} className="overflow-hidden rounded-md border border-line dark:border-neutral-800">
                      <a href={artifactUrl(a.path)} target="_blank" rel="noreferrer">
                        <img
                          src={artifactUrl(a.path)}
                          alt={a.name}
                          loading="lazy"
                          className="block w-full bg-neutral-100 object-cover dark:bg-neutral-950"
                        />
                      </a>
                      <figcaption className="border-t border-line px-2.5 py-1.5 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                        {a.name}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </ArtifactSection>
            )}

            {videos.length > 0 && (
              <ArtifactSection title="Videos" icon={<Clapperboard size={13} />}>
                <div className="grid gap-3 lg:grid-cols-2">
                  {videos.map((a) => (
                    <video
                      key={a.path}
                      controls
                      preload="metadata"
                      src={artifactUrl(a.path)}
                      className="w-full rounded-md border border-line dark:border-neutral-800"
                    />
                  ))}
                </div>
              </ArtifactSection>
            )}

            {traces.length > 0 && (
              <ArtifactSection title="Traces" icon={<Route size={13} />}>
                <InfoNote tone="info">
                  Download the trace, then open it with{' '}
                  <code className="mono">npx playwright show-trace &lt;file&gt;</code>, or view it inside the
                  Allure report.
                </InfoNote>
                <ul className="mt-2 space-y-1.5">
                  {traces.map((a) => (
                    <ArtifactLink key={a.path} attachment={a} />
                  ))}
                </ul>
              </ArtifactSection>
            )}

            {others.length > 0 && (
              <ArtifactSection title="Other attachments" icon={<FileText size={13} />}>
                <ul className="space-y-1.5">
                  {others.map((a) => (
                    <ArtifactLink key={a.path} attachment={a} />
                  ))}
                </ul>
              </ArtifactSection>
            )}
          </div>
        )}
      </Card>

      {(result.stdout || result.stderr) && (
        <Card>
          <SectionHeading title="Console output" description="stdout and stderr captured for this test." />
          {result.stdout && (
            <div className="mb-3">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">stdout</p>
              <CodeBlock maxHeight={200}>{result.stdout}</CodeBlock>
            </div>
          )}
          {result.stderr && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">stderr</p>
              <CodeBlock maxHeight={200}>{result.stderr}</CodeBlock>
            </div>
          )}
        </Card>
      )}

      {result.steps.length > 0 && (
        <Card>
          <SectionHeading title="Test steps" description="The step tree Playwright recorded for this attempt." />
          <ul className="space-y-1">
            {result.steps.map((s, i) => (
              <li
                key={i}
                className="flex items-start gap-2 text-[12.5px]"
                style={{ paddingLeft: `${Math.min(s.level, 5) * 14}px` }}
              >
                <span className={s.error ? 'text-fail' : 'text-neutral-400'}>
                  {s.error ? '✕' : '›'}
                </span>
                <span className={`min-w-0 flex-1 ${s.error ? 'text-fail' : 'text-neutral-700 dark:text-neutral-300'}`}>
                  {s.title}
                  {s.error && <span className="mono block text-[11px] opacity-80">{s.error}</span>}
                </span>
                <span className="tnum shrink-0 text-[11px] text-neutral-400">{formatDuration(s.duration)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/failures"
      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
    >
      <ArrowLeft size={14} /> All failures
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

function ArtifactSection({
  title, icon, children,
}: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
        {icon} {title}
      </p>
      {children}
    </section>
  );
}

function ArtifactLink({ attachment }: { attachment: Attachment }) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2 dark:border-neutral-800">
      <span className="mono min-w-0 truncate text-[12px] text-neutral-700 dark:text-neutral-300">
        {attachment.path}
      </span>
      <a
        href={artifactUrl(attachment.path, true)}
        className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-brand-600 hover:underline"
      >
        <Download size={12} /> Download
      </a>
    </li>
  );
}
