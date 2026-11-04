import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Layers, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { formatDateTime, formatDuration, shortFile, truncate } from '../services/format';
import type { FailureGroup } from '../types';
import {
  Badge, Card, DemoBadge, EmptyState, ErrorState, SectionHeading, SkeletonRows, Table, Td, Th,
} from '../components/ui';

type GroupKey = 'byCategory' | 'byArea' | 'byError' | 'byTest' | 'byFile';

const GROUP_LABELS: Record<GroupKey, string> = {
  byCategory: 'Failure category',
  byArea: 'Application area',
  byError: 'Error signature',
  byTest: 'Test',
  byFile: 'Test file',
};

export default function Failures() {
  const [searchParams, setSearchParams] = useSearchParams();
  const runId = searchParams.get('runId') ?? undefined;
  const [groupBy, setGroupBy] = useState<GroupKey>('byArea');
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);

  const data = useAsync(() => api.failures({ runId, limit: '300' }), [runId]);

  const failures = data.data?.failures ?? [];
  const groups = data.data?.groups[groupBy] ?? [];

  const visible = useMemo(() => {
    if (!selectedGroup) return failures;
    const group = groups.find((g) => g.key === selectedGroup);
    if (!group) return failures;
    const ids = new Set(group.resultIds);
    return failures.filter((f) => ids.has(f.id));
  }, [failures, groups, selectedGroup]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">Failures</h1>
          <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">
            {runId ? 'Failures from one execution.' : 'Every recorded failure, with intelligence grouping.'}
          </p>
        </div>
        {runId && (
          <button
            onClick={() => setSearchParams({})}
            className="text-[13px] font-medium text-brand-600 hover:underline"
          >
            Show failures from all runs
          </button>
        )}
      </div>

      {data.loading ? (
        <SkeletonRows rows={7} />
      ) : data.error ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : failures.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 size={28} className="text-pass" />}
          title="No failures recorded"
          description={
            runId
              ? 'Every test in this execution passed or was skipped.'
              : 'No failure has been recorded yet. Run a suite to populate this page.'
          }
        />
      ) : (
        <>
          <Card>
            <SectionHeading
              title="Failure intelligence"
              description={`${failures.length} failure${failures.length === 1 ? '' : 's'} grouped by ${GROUP_LABELS[groupBy].toLowerCase()}. Click a group to filter the table.`}
              action={
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(GROUP_LABELS) as GroupKey[]).map((k) => (
                    <button
                      key={k}
                      onClick={() => {
                        setGroupBy(k);
                        setSelectedGroup(null);
                      }}
                      className={`rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                        groupBy === k
                          ? 'bg-brand-600 text-white'
                          : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {GROUP_LABELS[k]}
                    </button>
                  ))}
                </div>
              }
            />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {groups.map((g) => (
                <GroupCard
                  key={g.key}
                  group={g}
                  total={failures.length}
                  selected={selectedGroup === g.key}
                  onClick={() => setSelectedGroup(selectedGroup === g.key ? null : g.key)}
                />
              ))}
            </div>
          </Card>

          <Card padded={false}>
            <div className="p-5 pb-2">
              <SectionHeading
                title={`Failed tests (${visible.length})`}
                description={
                  selectedGroup
                    ? `Filtered to the selected ${GROUP_LABELS[groupBy].toLowerCase()} group.`
                    : undefined
                }
                action={
                  selectedGroup ? (
                    <button
                      onClick={() => setSelectedGroup(null)}
                      className="text-[12px] font-medium text-brand-600 hover:underline"
                    >
                      Clear group filter
                    </button>
                  ) : undefined
                }
              />
            </div>

            <Table>
              <thead>
                <tr>
                  <Th>Test</Th>
                  <Th className="hidden lg:table-cell">Error</Th>
                  <Th className="hidden sm:table-cell">Category</Th>
                  <Th className="hidden md:table-cell">Environment</Th>
                  <Th className="hidden xl:table-cell">Executed</Th>
                  <Th className="text-right">Duration</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {visible.map((f) => (
                  <tr key={f.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <Td>
                      <Link to={`/failures/${f.id}`} className="block min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-neutral-800 dark:text-neutral-200">
                            {f.title}
                          </span>
                          {f.isDemo && <DemoBadge />}
                          {f.hasAnalysis && (
                            <Badge tone="info">
                              <Sparkles size={10} /> analysed
                            </Badge>
                          )}
                        </span>
                        <span className="mono mt-0.5 block text-[11.5px] text-neutral-500 dark:text-neutral-400">
                          {shortFile(f.file)}:{f.line} · {f.suiteName ?? f.suite}
                        </span>
                      </Link>
                    </Td>
                    <Td className="mono hidden max-w-sm text-[11.5px] text-fail lg:table-cell">
                      {truncate(f.errorMessage, 110)}
                    </Td>
                    <Td className="hidden sm:table-cell">
                      <Badge tone="skip">{f.category}</Badge>
                    </Td>
                    <Td className="hidden text-neutral-600 md:table-cell dark:text-neutral-400">
                      {f.environment ?? '—'}
                    </Td>
                    <Td className="hidden whitespace-nowrap text-neutral-600 xl:table-cell dark:text-neutral-400">
                      {formatDateTime(f.executedAt)}
                    </Td>
                    <Td className="tnum text-right text-neutral-600 dark:text-neutral-400">
                      {formatDuration(f.duration)}
                    </Td>
                    <Td className="text-right">
                      <Link
                        to={`/failures/${f.id}`}
                        className="text-[12px] font-medium text-brand-600 hover:underline"
                      >
                        View details
                      </Link>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}

function GroupCard({
  group, total, selected, onClick,
}: { group: FailureGroup; total: number; selected: boolean; onClick: () => void }) {
  const pct = total ? Math.round((group.count / total) * 100) : 0;
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border p-3.5 text-left transition-colors ${
        selected
          ? 'border-brand-500 bg-brand-50 dark:border-blue-700 dark:bg-blue-950/50'
          : 'border-line hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 min-w-0 text-[13px] font-medium text-neutral-800 dark:text-neutral-200">
          {group.label}
        </span>
        <span className="tnum shrink-0 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
          {group.count}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
        <div className="h-full rounded-full bg-fail" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
        <Layers size={11} /> {pct}% of failures
        {group.environments.filter(Boolean).length > 0 && ` · ${group.environments.filter(Boolean).join(', ')}`}
      </p>
    </button>
  );
}
