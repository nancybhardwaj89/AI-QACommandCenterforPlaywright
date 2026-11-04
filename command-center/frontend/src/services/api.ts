import type {
  AIStatus, AllureStatus, FailureAnalysis, FailureGroup, FlakyCandidate, FrameworkSnapshot,
  HistoricalContext, InsightCard, LiveRunState, RunRecord, RunSummary, TestResult, TrendPoint,
} from '../types';

/** Thrown for any non-2xx response, carrying the server's own message. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(
      'Cannot reach the Command Center backend. Start it with: npm run cc:backend',
      0,
    );
  }

  const text = await res.text();
  const body = text ? safeParse(text) : null;

  if (!res.ok) {
    throw new ApiError(
      (body as { error?: string })?.error ?? `Request failed with status ${res.status}.`,
      res.status,
    );
  }
  return body as T;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { error: text.slice(0, 300) };
  }
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });

export const api = {
  framework: (refresh = false) =>
    request<FrameworkSnapshot>(`/framework${refresh ? '?refresh=true' : ''}`),

  testsForSuite: (suiteId?: string) =>
    request<{ ok: boolean; error: string | null; tests: FrameworkSnapshot['tests'] }>(
      `/framework/tests${suiteId ? `?suite=${encodeURIComponent(suiteId)}` : ''}`,
    ),

  startRun: (body: {
    suiteId: string;
    environmentId: string;
    project: string;
    options: Partial<FrameworkSnapshot['defaultOptions']>;
    grep?: string | null;
    locations?: string[];
  }) => post<LiveRunState>('/runs', body),

  rerunFailed: (runId: string) => post<LiveRunState>(`/runs/${runId}/rerun-failed`),
  cancelRun: (runId: string) => post<{ cancelled: boolean }>(`/runs/${runId}/cancel`),
  activeRuns: () => request<{ runs: LiveRunState[] }>('/runs/active'),
  liveRun: (runId: string) => request<LiveRunState>(`/runs/live/${runId}`),

  runs: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][],
    ).toString();
    return request<{ total: number; runs: RunRecord[] }>(`/runs${qs ? `?${qs}` : ''}`);
  },

  run: (id: string) =>
    request<{
      run: RunRecord;
      results: TestResult[];
      live: LiveRunState | null;
      allure: AllureStatus;
      aiSummary: { payload: RunSummary; grounding: RunSummary['grounding']; model: string; createdAt: number } | null;
    }>(`/runs/${id}`),

  failures: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][],
    ).toString();
    return request<{
      failures: TestResult[];
      groups: Record<'byCategory' | 'byArea' | 'byError' | 'byTest' | 'byFile', FailureGroup[]>;
    }>(`/failures${qs ? `?${qs}` : ''}`);
  },

  failure: (resultId: number) =>
    request<{
      result: TestResult;
      run: RunRecord | null;
      history: HistoricalContext;
      analysis: { payload: FailureAnalysis; grounding: FailureAnalysis['grounding']; model: string; createdAt: number } | null;
      allure: AllureStatus;
    }>(`/failures/${resultId}`),

  trends: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][],
    ).toString();
    return request<{
      points: TrendPoint[];
      flaky: FlakyCandidate[];
      summary: { runs: number; avgPassRate: number | null; avgDurationMs: number | null; totalFailures: number };
    }>(`/trends${qs ? `?${qs}` : ''}`);
  },

  aiStatus: () => request<AIStatus & { supportedProviders: string[] }>('/ai/status'),
  analyseFailure: (resultId: number, force = false) =>
    post<FailureAnalysis>(`/ai/failures/${resultId}${force ? '?force=true' : ''}`),
  summariseRun: (runId: string, force = false) =>
    post<RunSummary>(`/ai/runs/${runId}/summary${force ? '?force=true' : ''}`),
  insights: () => request<{ cards: InsightCard[]; aiError: string | null }>('/ai/insights'),

  allureStatus: () => request<AllureStatus & { reportUrl: string }>('/allure/status'),
  generateAllure: () =>
    post<AllureStatus & { ok: boolean; error: string | null; reportUrl: string }>('/allure/generate'),

  settings: () => request<any>('/settings'),
  seedDemoData: () => post<{ created: number; demoDataPresent: boolean }>('/demo-data'),
  clearDemoData: () => request<{ cleared: boolean }>('/demo-data', { method: 'DELETE' }),
};

/** URL for a Playwright artifact (screenshot, video, trace, log). */
export function artifactUrl(relPath: string, download = false): string {
  return `/api/artifacts?path=${encodeURIComponent(relPath)}${download ? '&download=true' : ''}`;
}

export const ALLURE_URL = '/allure/index.html';
