import { useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip,
  XAxis, YAxis,
} from 'recharts';
import { BarChart3, Database, Repeat } from 'lucide-react';
import { api } from '../services/api';
import { useAction, useAsync } from '../hooks/useAsync';
import { formatDateTime, formatDuration, formatPct, shortFile } from '../services/format';
import type { FlakyCandidate, TrendPoint } from '../types';
import {
  Badge, Button, Card, EmptyState, ErrorState, InfoNote, PatternStrip, SectionHeading, SkeletonRows,
  Stat, Table, Td, Th, inputClass,
} from '../components/ui';

/*
 * Chart colours are read from the same design tokens the rest of the UI uses,
 * so light and dark mode stay consistent and the palette is defined once.
 */
const COLORS = {
  pass: '#1a7f4b',
  fail: '#c0392f',
  brand: '#3b6fd4',
  grid: 'rgba(128,128,128,0.18)',
  axis: 'rgba(128,128,128,0.75)',
};

export default function Trends() {
  const framework = useAsync(() => api.framework(), []);
  const [suite, setSuite] = useState('');
  const [environment, setEnvironment] = useState('');

  const params = useMemo(
    () => ({ suite: suite || undefined, environment: environment || undefined, limit: '30' }),
    [suite, environment],
  );
  const data = useAsync(() => api.trends(params), [suite, environment]);

  const seed = useAction(async () => {
    const r = await api.seedDemoData();
    data.reload();
    return r;
  });

  const points = data.data?.points ?? [];
  const flaky = data.data?.flaky ?? [];
  const summary = data.data?.summary;
  const hasDemo = points.some((p) => p.isDemo);

  // Recharts treats the x-axis dataKey as a category, and duplicate values all
  // collapse onto the first matching band — several runs on one day would pile
  // up and the series would stop short of the axis. Including the time makes
  // every label unique, and is more useful anyway when a suite runs repeatedly
  // in a day. The tooltip still shows the full timestamp.
  const chartData = points.map((p) => ({
    label: new Date(p.startedAt).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    fullDate: formatDateTime(p.startedAt),
    passRate: Number(p.passRate.toFixed(2)),
    failed: p.failed,
    passed: p.passed,
    total: p.total,
    durationSec: Number((p.durationMs / 1000).toFixed(1)),
    suite: p.suiteName,
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">Trends</h1>
        <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">
          Computed from recorded run history. No AI involved — these are plain aggregates.
        </p>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <select className={inputClass} value={suite} onChange={(e) => setSuite(e.target.value)}>
              <option value="">All suites</option>
              {(framework.data?.suites ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="w-44">
            <select
              className={inputClass}
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
            >
              <option value="">All environments</option>
              {(framework.data?.environments ?? []).map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          {summary && points.length > 0 && (
            <div className="ml-auto grid grid-cols-2 gap-6 sm:grid-cols-4">
              <Stat label="Runs" value={summary.runs} />
              <Stat
                label="Avg pass rate"
                value={summary.avgPassRate === null ? '—' : formatPct(summary.avgPassRate)}
                tone={
                  summary.avgPassRate === null ? undefined
                  : summary.avgPassRate >= 95 ? 'pass'
                  : summary.avgPassRate >= 80 ? 'warn' : 'fail'
                }
              />
              <Stat label="Avg duration" value={formatDuration(summary.avgDurationMs)} />
              <Stat
                label="Total failures"
                value={summary.totalFailures}
                tone={summary.totalFailures > 0 ? 'fail' : undefined}
              />
            </div>
          )}
        </div>
      </Card>

      {hasDemo && (
        <InfoNote tone="warn">
          Some points in these charts come from seeded <strong>demo data</strong>, not real executions.
        </InfoNote>
      )}

      {data.loading ? (
        <SkeletonRows rows={8} />
      ) : data.error ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : points.length === 0 ? (
        <EmptyState
          icon={<BarChart3 size={28} />}
          title="No history to chart yet"
          description="Trends need at least one completed execution. Run a suite, or load demo history to explore the analytics."
          action={
            <Button size="sm" onClick={() => seed.invoke()} pending={seed.pending}>
              <Database size={13} /> Load demo data
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <ChartCard
              title="Pass rate trend"
              description="Percentage of non-skipped tests that passed, per execution."
            >
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={chartData} margin={{ top: 5, right: 8, bottom: 0, left: -18 }}>
                  <defs>
                    <linearGradient id="passFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={COLORS.pass} stopOpacity={0.28} />
                      <stop offset="100%" stopColor={COLORS.pass} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: COLORS.axis }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: COLORS.axis }} tickLine={false} axisLine={false} unit="%" />
                  <Tooltip content={<ChartTooltip unit="%" valueKey="passRate" />} />
                  <Area
                    type="monotone"
                    dataKey="passRate"
                    stroke={COLORS.pass}
                    strokeWidth={2}
                    fill="url(#passFill)"
                    dot={{ r: 2.5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Failure trend" description="Failed tests per execution.">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={chartData} margin={{ top: 5, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: COLORS.axis }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: COLORS.axis }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip valueKey="failed" label="failed" />} />
                  <Bar dataKey="failed" fill={COLORS.fail} radius={[3, 3, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Execution duration" description="Wall-clock duration of each execution, in seconds.">
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={chartData} margin={{ top: 5, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: COLORS.axis }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis tick={{ fontSize: 11, fill: COLORS.axis }} tickLine={false} axisLine={false} unit="s" />
                  <Tooltip content={<ChartTooltip unit="s" valueKey="durationSec" label="duration" />} />
                  <Line type="monotone" dataKey="durationSec" stroke={COLORS.brand} strokeWidth={2} dot={{ r: 2.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Test count" description="How many tests each execution included.">
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={chartData} margin={{ top: 5, right: 8, bottom: 0, left: -22 }}>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: COLORS.axis }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: COLORS.axis }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip valueKey="total" label="tests" />} />
                  <Line type="stepAfter" dataKey="total" stroke={COLORS.brand} strokeWidth={2} dot={{ r: 2.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <FlakyTable candidates={flaky} />
        </>
      )}
    </div>
  );
}

function ChartCard({
  title, description, children,
}: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card>
      <SectionHeading title={title} description={description} />
      {children}
    </Card>
  );
}

function ChartTooltip({
  active, payload, unit = '', valueKey, label = 'pass rate',
}: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as Record<string, unknown>;
  return (
    <div className="rounded-md border border-line bg-white px-2.5 py-2 text-[12px] shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
      <p className="font-medium text-neutral-800 dark:text-neutral-200">{String(row.fullDate)}</p>
      <p className="text-neutral-500 dark:text-neutral-400">{String(row.suite)}</p>
      <p className="tnum mt-1 font-medium text-neutral-800 dark:text-neutral-200">
        {String(row[valueKey])}
        {unit} {label}
      </p>
      <p className="tnum text-neutral-500 dark:text-neutral-400">
        {String(row.passed)} passed / {String(row.total)} total
      </p>
    </div>
  );
}

function FlakyTable({ candidates }: { candidates: FlakyCandidate[] }) {
  return (
    <Card padded={false}>
      <div className="p-5 pb-2">
        <SectionHeading
          title="Potentially flaky tests"
          description="Tests showing intermittent results. These are candidates — a test is never labelled definitively flaky."
        />
      </div>

      {candidates.length === 0 ? (
        <div className="p-5 pt-0">
          <EmptyState
            icon={<Repeat size={24} />}
            title="No flakiness signals detected"
            description="No recorded test has alternated between passing and failing, or passed only after a retry."
          />
        </div>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Test</Th>
              <Th className="hidden lg:table-cell">Recent pattern</Th>
              <Th className="text-right">Flakiness</Th>
              <Th className="text-right">Passed</Th>
              <Th className="text-right">Failed</Th>
              <Th className="hidden text-right sm:table-cell">After retry</Th>
              <Th>Evidence</Th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((c) => (
              <tr key={c.testKey} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                <Td>
                  <span className="block font-medium text-neutral-800 dark:text-neutral-200">{c.title}</span>
                  <span className="mono block text-[11.5px] text-neutral-500 dark:text-neutral-400">
                    {shortFile(c.file)}:{c.line}
                  </span>
                  <Badge tone="warn" className="mt-1">Potentially Flaky</Badge>
                </Td>
                <Td className="hidden lg:table-cell">
                  <PatternStrip pattern={c.recentPattern} />
                </Td>
                <Td className="tnum text-right font-medium">{c.flakinessPct}%</Td>
                <Td className="tnum text-right text-pass">{c.passed}</Td>
                <Td className="tnum text-right text-fail">{c.failed}</Td>
                <Td className="tnum hidden text-right sm:table-cell">{c.passedAfterRetry}</Td>
                <Td>
                  <Badge tone={c.confidence === 'high' ? 'fail' : c.confidence === 'medium' ? 'warn' : 'skip'}>
                    {c.confidence} confidence
                  </Badge>
                  <ul className="mt-1 space-y-0.5">
                    {c.signals.map((s, i) => (
                      <li key={i} className="text-[11.5px] text-neutral-500 dark:text-neutral-400">• {s}</li>
                    ))}
                  </ul>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
