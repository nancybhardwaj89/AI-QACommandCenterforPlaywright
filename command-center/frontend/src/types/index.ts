export type TestStatus = 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
export type RunStatus = 'queued' | 'running' | 'passed' | 'failed' | 'cancelled' | 'error';

export interface ExecutionOptions {
  video: boolean;
  screenshots: boolean;
  trace: boolean;
  retryFailed: boolean;
  parallel: boolean;
  headed: boolean;
}

export interface SuiteHealth {
  suiteId: string;
  lastRun: RunRecord | null;
  passRate: number | null;
  avgDurationMs: number | null;
  runsRecorded: number;
  trend: number[];
}

export interface Suite {
  id: string;
  name: string;
  grep: string | null;
  npmScript: string;
  custom?: boolean;
  description: string;
  testCount: number | null;
  files: number;
  health: SuiteHealth;
}

export interface EnvironmentDef {
  id: string;
  name: string;
  baseURL: string;
  description: string;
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

export interface AllureStatus {
  resultsExist: boolean;
  resultCount: number;
  reportExists: boolean;
  reportGeneratedAt: number | null;
  resultsPath: string;
  reportPath: string;
}

export interface AIStatus {
  provider: string;
  model: string;
  configured: boolean;
  unavailableReason: string | null;
}

export interface FrameworkSnapshot {
  ok: boolean;
  error: string | null;
  playwrightVersion: string | null;
  projects: string[];
  tests: DiscoveredTest[];
  tags: { tag: string; count: number }[];
  files: { file: string; tests: number }[];
  npmScripts: Record<string, string>;
  reporters: string[];
  configPath: string;
  frameworkRoot: string;
  environments: EnvironmentDef[];
  defaultEnvironment: string;
  defaultOptions: ExecutionOptions;
  suites: Suite[];
  allure: AllureStatus;
  ai: AIStatus;
  demoDataPresent: boolean;
  hasHistory: boolean;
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
  passRate?: number;
}

export interface Attachment {
  name: string;
  contentType: string;
  path: string;
}

export interface TestResult {
  id: number;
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
  steps: { title: string; category: string; duration: number; error: string | null; level: number }[];
  attachments: Attachment[];
  stdout: string | null;
  stderr: string | null;
  startedAt: number;
  category?: string;
  environment?: string | null;
  suiteName?: string | null;
  executedAt?: number;
  isDemo?: boolean;
  hasAnalysis?: boolean;
  runMeta?: { environment: string; suiteName: string; runStartedAt: number; isDemo: number };
}

export interface LiveTest {
  key: string;
  title: string;
  titlePath: string[];
  file: string;
  line: number;
  project: string;
  tags: string[];
  status: 'pending' | 'running' | TestStatus;
  duration: number;
  retry: number;
  error: string | null;
}

export interface LiveRunState {
  runId: string;
  suiteId: string;
  suiteName: string;
  environment: string;
  project: string;
  status: RunStatus;
  command: string;
  total: number;
  completed: number;
  passed: number;
  failed: number;
  skipped: number;
  flaky: number;
  startedAt: number;
  completedAt: number | null;
  elapsedMs: number;
  tests: LiveTest[];
  errorMessage: string | null;
  hint: string | null;
  allureReady: boolean;
}

export interface FailureGroup {
  key: string;
  label: string;
  count: number;
  category: string;
  sampleError: string | null;
  resultIds: number[];
  environments: string[];
  lastSeen: number;
}

export interface FlakyCandidate {
  testKey: string;
  title: string;
  file: string;
  line: number;
  runs: number;
  passed: number;
  failed: number;
  passedAfterRetry: number;
  flakinessPct: number;
  transitions: number;
  signals: string[];
  confidence: 'low' | 'medium' | 'high';
  recentPattern: ('P' | 'F' | 'S')[];
}

export interface TrendPoint {
  runId: string;
  startedAt: number;
  suiteId: string;
  suiteName: string;
  environment: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  passRate: number;
  durationMs: number;
  isDemo: boolean;
}

export interface GroundingReport {
  unverifiedEvidence: string[];
  evidenceChecked: number;
  confidenceAdjusted: boolean;
  note: string | null;
}

export interface FailureAnalysis {
  category: string;
  evidence: string[];
  likelyRootCause: string;
  confidence: number;
  recommendedNextStep: string;
  historicalPattern: string;
  reasoning: string;
  ruleBasedCategory: string;
  grounding: GroundingReport;
}

export interface RunSummary {
  headline: string;
  observations: string[];
  recommendedInvestigation: string;
  riskLevel: 'low' | 'medium' | 'high';
  riskRationale: string;
  grounding: GroundingReport;
}

export interface InsightCard {
  title: string;
  severity: 'info' | 'warning' | 'critical';
  detail: string;
  evidence: string[];
  source: 'computed' | 'ai';
}

export interface HistoricalContext {
  totalRunsRecorded: number;
  failures: number;
  passes: number;
  failureRatePct: number;
  isNewFailure: boolean;
  lastPassedAt: number | null;
  consecutiveFailures: number;
  pattern: ('P' | 'F' | 'S')[];
  summary: string;
  similarFailures: { resultId: number; runId: string; at: number; environment: string; error: string | null }[];
}
