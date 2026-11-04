import { Database, FileCog, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { useAction, useAsync } from '../hooks/useAsync';
import { formatRelative } from '../services/format';
import {
  Badge, Button, Card, CodeBlock, ErrorState, InfoNote, SectionHeading, SkeletonRows,
} from '../components/ui';

export default function SettingsPage() {
  const settings = useAsync(() => api.settings(), []);

  const generate = useAction(async () => {
    const r = await api.generateAllure();
    settings.reload();
    return r;
  });
  const seed = useAction(async () => {
    const r = await api.seedDemoData();
    settings.reload();
    return r;
  });
  const clear = useAction(async () => {
    const r = await api.clearDemoData();
    settings.reload();
    return r;
  });

  if (settings.loading) return <SkeletonRows rows={8} />;
  if (settings.error || !settings.data) {
    return <ErrorState message={settings.error ?? 'No data.'} onRetry={settings.reload} />;
  }

  const s = settings.data;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">Settings</h1>
        <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">
          What the Command Center detected about your framework, and the levers it exposes.
        </p>
      </div>

      <Card>
        <SectionHeading
          title="Existing Playwright framework"
          description="Read from the real project. The Command Center does not maintain a second framework."
          action={
            <Button size="sm" onClick={settings.reload}>
              <RefreshCw size={13} /> Re-detect
            </Button>
          }
        />
        {s.framework.discoveryError && (
          <div className="mb-4">
            <ErrorState title="Discovery reported a problem" message={s.framework.discoveryError} />
          </div>
        )}
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <Row label="Framework root"><code className="mono text-[12px]">{s.framework.root}</code></Row>
          <Row label="Config"><code className="mono text-[12px]">playwright.config.ts</code></Row>
          <Row label="Playwright version">{s.framework.playwrightVersion ?? 'unknown'}</Row>
          <Row label="Tests discovered">{s.framework.testCount}</Row>
          <Row label="Projects (browsers)">
            <span className="flex flex-wrap gap-1">
              {s.framework.projects.length ? (
                s.framework.projects.map((p: string) => <Badge key={p} tone="info">{p}</Badge>)
              ) : (
                <span className="text-neutral-400">none declared</span>
              )}
            </span>
          </Row>
          <Row label="Reporters">
            <span className="flex flex-wrap gap-1">
              {s.framework.reporters.map((r: string) => (
                <Badge key={r} tone={r.includes('allure') ? 'pass' : 'skip'}>{r}</Badge>
              ))}
            </span>
          </Row>
        </dl>

        <div className="mt-5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            npm scripts the Command Center can invoke
          </p>
          <CodeBlock maxHeight={200}>
            {Object.entries(s.framework.npmScripts as Record<string, string>)
              .map(([k, v]) => `${k.padEnd(18)} ${v}`)
              .join('\n')}
          </CodeBlock>
        </div>
      </Card>

      <Card>
        <SectionHeading
          title="Suites"
          description="Defined in command-center/config/suites.json. Each maps a tag to an existing npm script."
        />
        <ul className="divide-y divide-line dark:divide-neutral-800">
          {s.suites.map((suite: any) => (
            <li key={suite.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-200">
                {suite.name}
              </span>
              {suite.grep && <Badge tone="info">{suite.grep}</Badge>}
              <code className="mono text-[11.5px] text-neutral-500 dark:text-neutral-400">
                npm run {suite.npmScript}
              </code>
              <span className="ml-auto text-[12px] text-neutral-500 dark:text-neutral-400">
                {suite.description}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <SectionHeading
          title="Environments"
          description="Defined in command-center/config/environments.json and applied through CC_* variables the Playwright config reads."
        />
        <ul className="divide-y divide-line dark:divide-neutral-800">
          {s.environments.environments.map((e: any) => (
            <li key={e.id} className="py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-200">{e.name}</span>
                {e.id === s.environments.default && <Badge tone="pass">default</Badge>}
                <code className="mono text-[11.5px] text-neutral-500 dark:text-neutral-400">{e.baseURL}</code>
              </div>
              <p className="mt-0.5 text-[12px] text-neutral-500 dark:text-neutral-400">{e.description}</p>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <SectionHeading
          title="Allure"
          description="Allure is the primary reporting layer. The Command Center runs the framework's own allure:generate script."
          action={
            <Button size="sm" onClick={() => generate.invoke()} pending={generate.pending}>
              <FileCog size={13} /> Generate report
            </Button>
          }
        />
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <Row label="Results">
            {s.allure.resultCount > 0 ? `${s.allure.resultCount} result files` : 'none yet'}
          </Row>
          <Row label="Report">
            {s.allure.reportExists ? `generated ${formatRelative(s.allure.reportGeneratedAt)}` : 'not generated'}
          </Row>
          <Row label="Results path"><code className="mono text-[11.5px]">{s.allure.resultsPath}</code></Row>
          <Row label="Report path"><code className="mono text-[11.5px]">{s.allure.reportPath}</code></Row>
        </dl>
        {generate.error && (
          <div className="mt-4">
            <ErrorState title="Allure generation failed" message={generate.error} />
          </div>
        )}
      </Card>

      <Card>
        <SectionHeading title="AI provider" description="Configured through .env. Never hardcoded, never committed." />
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <Row label="Provider">{s.ai.provider}</Row>
          <Row label="Model">{s.ai.model}</Row>
          <Row label="Status">
            {s.ai.configured ? <Badge tone="pass">Ready</Badge> : <Badge tone="skip">Disabled</Badge>}
          </Row>
        </dl>
        {!s.ai.configured && (
          <div className="mt-4">
            <InfoNote tone="skip">
              <p>{s.ai.unavailableReason}</p>
              <p className="mt-1.5">
                Copy <code className="mono">.env.example</code> to <code className="mono">.env</code> and set{' '}
                <code className="mono">AI_PROVIDER</code> plus the matching API key.
              </p>
            </InfoNote>
          </div>
        )}
        <div className="mt-4">
          <InfoNote tone="pass">
            <span className="flex items-center gap-1.5 font-medium">
              <ShieldCheck size={13} /> AI is an enhancement layer
            </span>
            <p className="mt-0.5">
              Test execution, Allure reporting, run history, trends and flaky detection all work with AI
              switched off.
            </p>
          </InfoNote>
        </div>
      </Card>

      <Card>
        <SectionHeading
          title="Data"
          description="Run history is stored in SQLite. Demo rows are always marked and can be removed independently."
        />
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <Row label="Database"><code className="mono text-[11.5px]">{s.database.path}</code></Row>
          <Row label="History">{s.database.hasHistory ? 'present' : 'empty'}</Row>
          <Row label="Demo data">
            {s.database.demoDataPresent ? <Badge tone="warn">loaded</Badge> : <Badge tone="skip">none</Badge>}
          </Row>
          <Row label="Max concurrent runs">{s.server.maxConcurrentRuns}</Row>
        </dl>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => seed.invoke()}
            pending={seed.pending}
            disabled={s.database.demoDataPresent}
          >
            <Database size={13} /> Load demo data
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => clear.invoke()}
            pending={clear.pending}
            disabled={!s.database.demoDataPresent}
          >
            <Trash2 size={13} /> Clear demo data
          </Button>
        </div>
        {(seed.error || clear.error) && (
          <p className="mt-3 text-[12px] text-fail">{seed.error ?? clear.error}</p>
        )}
      </Card>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
        {label}
      </dt>
      <dd className="mt-0.5 break-all text-[13px] font-medium text-neutral-800 dark:text-neutral-200">
        {children}
      </dd>
    </div>
  );
}
