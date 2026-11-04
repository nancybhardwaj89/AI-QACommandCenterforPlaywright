export type TestStatus = 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
export type RunStatus = 'queued' | 'running' | 'passed' | 'failed' | 'cancelled' | 'error';

export interface SuiteDefinition {
  id: string;
  name: string;
  grep: string | null;
  npmScript: string;
  custom?: boolean;
  description: string;
}

export interface EnvironmentDefinition {
  id: string;
  name: string;
  baseURL: string;
  description: string;
  env: Record<string, string>;
}

export interface DiscoveredTest {
  key: string;
  title: string;
  titlePath: string[];
  file: string;
  line: number;
  project: string;
  tags: string[];
}

export interface ExecutionOptions {
  video: boolean;
  screenshots: boolean;
  trace: boolean;
  retryFailed: boolean;
  parallel: boolean;
  headed: boolean;
}

export interface RunRequest {
  suiteId: string;
  environmentId: string;
  project: string;
  options: Partial<ExecutionOptions>;
  grep?: string | null;
  /** Explicit `file:line` locations — used by rerun-failed and single-test runs. */
  locations?: string[];
  rerunOfRunId?: string | null;
  label?: string | null;
}

export interface TestResultRecord {
  id?: number;
  runId: string;
  testKey: string;
  title: string;
  titlePath: string;
  file: string;
  line: number;
  project: string;
  tags: string[];
  suite: string;
  status: TestStatus;
  expectedStatus: string;
  outcome: string;
  duration: number;
  retry: number;
  errorMessage: string | null;
  errorStack: string | null;
  steps: unknown;
  attachments: Attachment[];
  stdout: string | null;
  stderr: string | null;
  startedAt: number;
}

export interface Attachment {
  name: string;
  contentType: string;
  path: string;
}

export interface RunRecord {
  id: string;
  suiteId: string;
  suiteName: string;
  environment: string;
  baseURL: string;
  project: string;
  status: RunStatus;
  command: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  flaky: number;
  durationMs: number;
  startedAt: number;
  completedAt: number | null;
  options: ExecutionOptions;
  allureReportPath: string | null;
  rerunOfRunId: string | null;
  isDemo: 0 | 1;
  errorMessage: string | null;
}
