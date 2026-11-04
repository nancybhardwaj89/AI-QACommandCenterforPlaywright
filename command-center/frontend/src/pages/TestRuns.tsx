import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Database, Filter } from 'lucide-react';
import type { LiveContext } from '../App';
import { api } from '../services/api';
import { useAction, useAsync } from '../hooks/useAsync';
import { formatDateTime, formatDuration, formatPct } from '../services/format';
import {
  Badge, Button, Card, DemoBadge, EmptyState, ErrorState, SectionHeading, SkeletonRows, Table, Td, Th,
  inputClass,
} from '../components/ui';

const STATUSES = ['passed', 'failed', 'cancelled', 'error'];

export default function TestRuns({ live }: { live: LiveContext }) {
  const framework = useAsync(() => api.framework(), []);
  const [filters, setFilters] = useState({ suite: '', environment: '', project: '', status: '', from: '' });

  const params = useMemo(() => {
    const p: Record<string, string | undefined> = { limit: '200' };
    if (filters.suite) p.suite = filters.suite;
    if (filters.environment) p.environment = filters.environment;
    if (filters.project) p.project = filters.project;
    if (filters.status) p.status = filters.status;
    if (filters.from) p.from = String(new Date(filters.from).getTime());
    return p;
  }, [filters]);

  const runs = useAsync(() => api.runs(params), [JSON.stringify(params)]);
  const seed = useAction(async () => {
    const r = await api.seedDemoData();
    runs.reload();
    return r;
  });

  const fw = framework.data;
  const rows = runs.data?.runs ?? [];
  const anyFilter = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">Test Runs</h1>
        <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">
          Every execution recorded by the Command Center, newest first.
        </p>
      </div>

      {live.activeRun && (
        <Card className="border-brand-500/30 bg-brand-50 dark:border-blue-900 dark:bg-blue-950/30">
          <Link to={`/runs/${live.activeRun.runId}`} className="flex flex-wrap items-center gap-3">
            <span className="size-2 rounded-full bg-brand-600 cc-pulse" />
            <span className="text-[13px] font-medium text-brand-700 dark:text-blue-200">
              {live.activeRun.suiteName} running — {live.activeRun.completed}/{live.activeRun.total} completed
            </span>
            <span className="ml-auto text-[12px] font-medium text-brand-600 dark:text-blue-300">
              View live →
            </span>
          </Link>
        </Card>
      )}

      <Card>
        <SectionHeading
          title="Filters"
          action={
            anyFilter ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setFilters({ suite: '', environment: '', project: '', status: '', from: '' })}
              >
                Clear
              </Button>
            ) : undefined
          }
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select
            className={inputClass}
            value={filters.suite}
            onChange={(e) => setFilters({ ...filters, suite: e.target.value })}
          >
            <option value="">All suites</option>
            {(fw?.suites ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            className={inputClass}
            value={filters.environment}
            onChange={(e) => setFilters({ ...filters, environment: e.target.value })}
          >
            <option value="">All environments</option>
            {(fw?.environments ?? []).map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
          <select
            className={inputClass}
            value={filters.project}
            onChange={(e) => setFilters({ ...filters, project: e.target.value })}
          >
            <option value="">All browsers</option>
            {(fw?.projects ?? []).map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select
            className={inputClass}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <input
            type="date"
            className={inputClass}
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            aria-label="Runs from this date"
          />
        </div>
      </Card>

      <Card padded={false}>
        {runs.loading ? (
          <div className="p-5"><SkeletonRows rows={6} /></div>
        ) : runs.error ? (
          <div className="p-5"><ErrorState message={runs.error} onRetry={runs.reload} /></div>
        ) : rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={anyFilter ? <Filter size={26} /> : <Activity size={26} />}
              title={anyFilter ? 'No runs match these filters' : 'No executions recorded yet'}
              description={
                anyFilter
                  ? 'Try widening the filters.'
                  : 'Run a suite from the Dashboard, or load clearly-labelled demo history to explore the analytics first.'
              }
              action={
                anyFilter ? undefined : (
                  <Button size="sm" onClick={() => seed.invoke()} pending={seed.pending}>
                    <Database size={13} /> Load demo data
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Suite</Th>
                <Th className="hidden md:table-cell">Environment</Th>
                <Th className="hidden lg:table-cell">Browser</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Passed</Th>
                <Th className="text-right">Failed</Th>
                <Th className="hidden text-right sm:table-cell">Skipped</Th>
                <Th className="text-right">Pass rate</Th>
                <Th className="text-right">Duration</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="group hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                  <Td>
                    <Link to={`/runs/${r.id}`} className="block">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-neutral-800 dark:text-neutral-200">
                          {formatDateTime(r.startedAt)}
                        </span>
                        {r.isDemo === 1 && <DemoBadge />}
                      </span>
                    </Link>
                  </Td>
                  <Td>
                    <Link to={`/runs/${r.id}`} className="flex items-center gap-2">
                      <Badge tone={r.status === 'passed' ? 'pass' : r.status === 'failed' ? 'fail' : 'skip'}>
                        {r.status}
                      </Badge>
                      <span className="font-medium text-neutral-800 dark:text-neutral-200">{r.suiteName}</span>
                    </Link>
                  </Td>
                  <Td className="hidden text-neutral-600 md:table-cell dark:text-neutral-400">{r.environment}</Td>
                  <Td className="hidden text-neutral-600 lg:table-cell dark:text-neutral-400">{r.project}</Td>
                  <Td className="tnum text-right">{r.total}</Td>
                  <Td className="tnum text-right text-pass">{r.passed}</Td>
                  <Td className={`tnum text-right ${r.failed > 0 ? 'text-fail' : ''}`}>{r.failed}</Td>
                  <Td className="tnum hidden text-right sm:table-cell">{r.skipped}</Td>
                  <Td className="tnum text-right font-medium">{formatPct(r.passRate)}</Td>
                  <Td className="tnum text-right text-neutral-600 dark:text-neutral-400">
                    {formatDuration(r.durationMs)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
