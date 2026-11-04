import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Terminal } from 'lucide-react';
import { api } from '../services/api';
import { useAction } from '../hooks/useAsync';
import type { ExecutionOptions, FrameworkSnapshot, LiveRunState } from '../types';
import { Button, Card, Checkbox, ErrorState, Field, InfoNote, SectionHeading, inputClass } from './ui';

/**
 * Execution configuration.
 *
 * Every choice here is populated from the real framework: suites come from the
 * discovered tags, browsers from the projects declared in playwright.config.ts,
 * environments from the Command Center's environment file. Nothing is invented.
 */
export function ExecutionPanel({
  framework, onStarted, activeRun, initialSuite,
}: {
  framework: FrameworkSnapshot;
  onStarted: (state: LiveRunState) => void;
  activeRun: LiveRunState | null;
  initialSuite?: string;
}) {
  const navigate = useNavigate();
  const [suiteId, setSuiteId] = useState(initialSuite ?? framework.suites[0]?.id ?? 'smoke');
  const [environmentId, setEnvironmentId] = useState(framework.defaultEnvironment);
  const [project, setProject] = useState(framework.projects[0] ?? '');
  const [grep, setGrep] = useState('');
  const [options, setOptions] = useState<ExecutionOptions>(framework.defaultOptions);

  useEffect(() => {
    if (initialSuite) setSuiteId(initialSuite);
  }, [initialSuite]);

  const suite = framework.suites.find((s) => s.id === suiteId);
  const isCustom = Boolean(suite?.custom);
  const start = useAction(api.startRun);

  const matchCount = useMemo(() => {
    if (isCustom) {
      const needle = grep.trim();
      if (!needle) return framework.tests.length;
      return framework.tests.filter(
        (t) => t.tags.some((tag) => tag.includes(needle.replace('@', ''))) || t.title.includes(needle),
      ).length;
    }
    return suite?.testCount ?? 0;
  }, [isCustom, grep, suite, framework.tests]);

  const previewCommand = useMemo(() => {
    const script = framework.npmScripts[suite?.npmScript ?? 'test'] ? suite?.npmScript : 'test';
    const flags = [
      '--reporter=html,allure-playwright,./command-center/runner/live-reporter.cjs',
      project ? `--project=${project}` : '',
      isCustom && grep.trim() ? `--grep=${grep.trim()}` : '',
      options.trace ? '--trace=on' : '',
      options.retryFailed ? '--retries=2' : '',
      options.parallel ? '--workers=4' : '--workers=1',
      options.headed ? '--headed' : '',
    ].filter(Boolean);
    return `npm run ${script} -- ${flags.join(' ')}`;
  }, [framework.npmScripts, suite, project, isCustom, grep, options]);

  const runDisabled = !framework.ok || Boolean(activeRun) || (!isCustom && matchCount === 0);

  async function handleRun() {
    const state = await start.invoke({
      suiteId,
      environmentId,
      project,
      options,
      grep: isCustom && grep.trim() ? grep.trim() : null,
    });
    if (state) {
      onStarted(state);
      navigate(`/runs/${state.runId}`);
    }
  }

  const environment = framework.environments.find((e) => e.id === environmentId);

  return (
    <Card>
      <SectionHeading
        title="Execution configuration"
        description="These options map onto the existing Playwright framework — no separate config is used."
      />

      {!framework.ok && (
        <div className="mb-4">
          <ErrorState
            title="Playwright test discovery failed"
            message={framework.error ?? 'The framework could not be inspected.'}
          />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Test Suite" hint={suite?.description}>
          <select className={inputClass} value={suiteId} onChange={(e) => setSuiteId(e.target.value)}>
            {framework.suites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.testCount !== null ? ` — ${s.testCount} test${s.testCount === 1 ? '' : 's'}` : ''}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Environment" hint={environment?.baseURL}>
          <select
            className={inputClass}
            value={environmentId}
            onChange={(e) => setEnvironmentId(e.target.value)}
          >
            {framework.environments.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </Field>

        <Field
          label="Browser"
          hint={
            framework.projects.length === 1
              ? 'Only one Playwright project is configured in this framework.'
              : 'Playwright projects declared in playwright.config.ts.'
          }
        >
          <select
            className={inputClass}
            value={project}
            onChange={(e) => setProject(e.target.value)}
            disabled={framework.projects.length === 0}
          >
            {framework.projects.length === 0 && <option value="">No project configured</option>}
            {framework.projects.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </Field>
      </div>

      {isCustom && (
        <div className="mt-4">
          <Field
            label="Grep expression"
            hint={`Matches test tags or titles. Available tags: ${
              framework.tags.map((t) => t.tag).join(' ') || 'none found in this framework'
            }`}
          >
            <input
              className={inputClass}
              value={grep}
              onChange={(e) => setGrep(e.target.value)}
              placeholder="@login"
            />
          </Field>
        </div>
      )}

      <div className="mt-5">
        <p className="mb-2.5 text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
          Execution options
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Checkbox
            checked={options.video}
            onChange={(v) => setOptions({ ...options, video: v })}
            label="Record Video"
            hint="Sets video: 'on' for this run"
          />
          <Checkbox
            checked={options.screenshots}
            onChange={(v) => setOptions({ ...options, screenshots: v })}
            label="Capture Screenshots"
            hint="Sets screenshot: 'on'"
          />
          <Checkbox
            checked={options.trace}
            onChange={(v) => setOptions({ ...options, trace: v })}
            label="Collect Trace"
            hint="Passes --trace=on"
          />
          <Checkbox
            checked={options.retryFailed}
            onChange={(v) => setOptions({ ...options, retryFailed: v })}
            label="Retry Failed Tests"
            hint="Passes --retries=2"
          />
          <Checkbox
            checked={options.parallel}
            onChange={(v) => setOptions({ ...options, parallel: v })}
            label="Run in Parallel"
            hint={options.parallel ? '--workers=4' : '--workers=1'}
          />
          <Checkbox
            checked={options.headed}
            onChange={(v) => setOptions({ ...options, headed: v })}
            label="Headed Browser"
            hint="Shows the browser window while running"
          />
        </div>
      </div>

      <div className="mt-5 rounded-md border border-line bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-950">
        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          <Terminal size={12} /> Command that will run
        </p>
        <code className="mono block overflow-x-auto whitespace-pre text-[12px] text-neutral-700 dark:text-neutral-300">
          {previewCommand}
        </code>
      </div>

      {!isCustom && matchCount === 0 && framework.ok && (
        <div className="mt-4">
          <InfoNote tone="warn">
            <strong>{suite?.name}</strong> matches no tests. No test in this framework carries the{' '}
            <code className="mono">{suite?.grep}</code> tag.
          </InfoNote>
        </div>
      )}

      {start.error && (
        <div className="mt-4">
          <ErrorState title="Could not start the run" message={start.error} />
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={handleRun} disabled={runDisabled} pending={start.pending}>
          <Play size={14} /> Run Tests
        </Button>
        <span className="text-[12px] text-neutral-500 dark:text-neutral-400">
          {activeRun
            ? 'A run is already in progress.'
            : `${matchCount} test${matchCount === 1 ? '' : 's'} will run on ${environmentId}`}
        </span>
      </div>
    </Card>
  );
}
