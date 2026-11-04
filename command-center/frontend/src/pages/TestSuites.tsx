import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileCode2, Play, Search, Tag } from 'lucide-react';
import type { LiveContext } from '../App';
import { api } from '../services/api';
import { useAction, useAsync } from '../hooks/useAsync';
import { shortFile } from '../services/format';
import {
  Badge, Button, Card, EmptyState, ErrorState, InfoNote, SectionHeading, SkeletonRows, Table, Td, Th,
  inputClass,
} from '../components/ui';
import { ExecutionPanel } from '../components/ExecutionPanel';

export default function TestSuites({ live }: { live: LiveContext }) {
  const framework = useAsync(() => api.framework(), []);
  const [query, setQuery] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [selectedSuite, setSelectedSuite] = useState<string | undefined>();

  if (framework.loading) return <SkeletonRows rows={7} />;
  if (framework.error || !framework.data) {
    return <ErrorState message={framework.error ?? 'No data.'} onRetry={framework.reload} />;
  }

  const fw = framework.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">Test Suites</h1>
        <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">
          Suites and tags discovered from the existing Playwright framework. Nothing here is hardcoded.
        </p>
      </div>

      {!fw.ok && <ErrorState title="Discovery failed" message={fw.error ?? ''} onRetry={framework.reload} />}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {fw.suites.map((s) => (
          <Card key={s.id}>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">{s.name}</h3>
              {s.grep && <Badge tone="info">{s.grep}</Badge>}
            </div>
            <p className="tnum mt-2 text-2xl font-semibold text-neutral-900 dark:text-neutral-100">
              {s.testCount ?? '—'}
            </p>
            <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
              test{s.testCount === 1 ? '' : 's'} across {s.files} file{s.files === 1 ? '' : 's'}
            </p>
            <p className="mt-2 text-[12px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              {s.description}
            </p>
            <p className="mono mt-2.5 text-[11px] text-neutral-400 dark:text-neutral-600">
              npm run {s.npmScript}
            </p>
            <div className="mt-3">
              <Button size="sm" onClick={() => setSelectedSuite(s.id)}>
                Configure run
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <ExecutionPanel
        framework={fw}
        activeRun={live.activeRun}
        onStarted={live.upsert}
        initialSuite={selectedSuite}
      />

      <Card>
        <SectionHeading
          title="Tags in this framework"
          description="Playwright tags found on actual tests, with the number of tests carrying each."
        />
        {fw.tags.length === 0 ? (
          <InfoNote tone="warn">
            No tags were found. Suites filtered by tag will match no tests until tests are tagged with
            Playwright's <code className="mono">{'{ tag: [...] }'}</code> option.
          </InfoNote>
        ) : (
          <div className="flex flex-wrap gap-2">
            {fw.tags.map((t) => (
              <button
                key={t.tag}
                onClick={() => setTagFilter(tagFilter === t.tag ? '' : t.tag)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  tagFilter === t.tag
                    ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-200'
                    : 'border-line text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                <Tag size={12} /> {t.tag}
                <span className="tnum text-neutral-400">{t.count}</span>
              </button>
            ))}
          </div>
        )}
      </Card>

      <TestCatalogue
        tests={fw.tests}
        query={query}
        setQuery={setQuery}
        tagFilter={tagFilter}
        framework={fw}
        live={live}
      />
    </div>
  );
}

function TestCatalogue({
  tests, query, setQuery, tagFilter, framework, live,
}: {
  tests: import('../types').DiscoveredTest[];
  query: string;
  setQuery: (v: string) => void;
  tagFilter: string;
  framework: import('../types').FrameworkSnapshot;
  live: LiveContext;
}) {
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tests.filter((t) => {
      if (tagFilter && !t.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.file.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [tests, query, tagFilter]);

  return (
    <Card padded={false}>
      <div className="p-5 pb-3">
        <SectionHeading
          title="All tests"
          description={`${filtered.length} of ${tests.length} tests${tagFilter ? ` tagged ${tagFilter}` : ''}. Any test can be run on its own.`}
          action={
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400"
              />
              <input
                className={`${inputClass} w-56 pl-8`}
                placeholder="Filter tests…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          }
        />
      </div>

      {filtered.length === 0 ? (
        <div className="p-5 pt-0">
          <EmptyState
            icon={<FileCode2 size={26} />}
            title="No matching tests"
            description="Adjust the filter or clear the selected tag."
          />
        </div>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Test</Th>
              <Th className="hidden md:table-cell">File</Th>
              <Th className="hidden lg:table-cell">Tags</Th>
              <Th className="w-28 text-right">Run</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((t) => (
              <tr key={t.key} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                <Td>
                  <span className="text-neutral-800 dark:text-neutral-200">{t.titlePath.join(' > ')}</span>
                </Td>
                <Td className="mono hidden text-[12px] text-neutral-500 md:table-cell dark:text-neutral-400">
                  {shortFile(t.file)}:{t.line}
                </Td>
                <Td className="hidden lg:table-cell">
                  <span className="flex flex-wrap gap-1">
                    {t.tags.length === 0 ? (
                      <span className="text-[12px] text-neutral-400">untagged</span>
                    ) : (
                      t.tags.map((tag) => (
                        <Badge key={tag} tone="skip">{tag}</Badge>
                      ))
                    )}
                  </span>
                </Td>
                <Td className="text-right">
                  <RunSingleTest test={t} framework={framework} live={live} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function RunSingleTest({
  test, framework, live,
}: {
  test: import('../types').DiscoveredTest;
  framework: import('../types').FrameworkSnapshot;
  live: LiveContext;
}) {
  const navigate = useNavigate();
  const start = useAction(api.startRun);

  return (
    <>
      <Button
        size="sm"
        disabled={Boolean(live.activeRun)}
        pending={start.pending}
        onClick={async () => {
          const state = await start.invoke({
            suiteId: 'all',
            environmentId: framework.defaultEnvironment,
            project: framework.projects[0] ?? '',
            options: framework.defaultOptions,
            locations: [`${test.file}:${test.line}`],
          });
          if (state) {
            live.upsert(state);
            navigate(`/runs/${state.runId}`);
          }
        }}
      >
        <Play size={12} /> Run
      </Button>
      {start.error && <p className="mt-1 text-[11px] text-fail">{start.error}</p>}
    </>
  );
}
