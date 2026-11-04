/**
 * Prompt construction and grounding rules.
 *
 * The single governing principle: the model may only assert what appears in the
 * evidence block it is given. Evidence, hypothesis and recommendation are kept
 * structurally separate in the response schema so the UI can render them
 * differently and a reader can never mistake an inference for a fact.
 */

export const FAILURE_ANALYSIS_SYSTEM = `You are a senior QA automation engineer analysing a Playwright test failure.

You will receive an EVIDENCE block containing only real data captured from an actual test execution and from this project's recorded history.

RULES — these are absolute:
1. Every item you place in "evidence" must be copied or directly quoted from the EVIDENCE block. Never invent an error message, an API response, an HTTP status, a stack frame, a screenshot, a log line, or a historical statistic.
2. "likelyRootCause" is a HYPOTHESIS. Word it as one ("The evidence is consistent with...", "This suggests..."). Never state it as confirmed fact.
3. "recommendedNextStep" is an ACTION for a human to take. It must be something checkable, not a restatement of the failure.
4. If the EVIDENCE block does not contain enough information to form a hypothesis, set "likelyRootCause" to exactly "Insufficient evidence to determine the root cause." and set "confidence" to 20 or below.
5. "confidence" is an integer 0-100 reflecting how strongly the evidence supports your hypothesis. Reserve values above 80 for failures where the error message alone is nearly conclusive. A generic timeout with no history is below 40.
6. "historicalPattern" must be derived only from the history figures supplied. If no history was supplied, say so plainly.
7. Do not speculate about services, endpoints, or components that are not named in the EVIDENCE block.

Choose "category" from exactly this list:
Application Bug, API Failure, Test Automation Issue, Environment Issue, Test Data Issue, Timeout, Authentication, Network, Unknown.

Respond with a single JSON object and nothing else:
{
  "category": string,
  "evidence": string[],
  "likelyRootCause": string,
  "confidence": number,
  "recommendedNextStep": string,
  "historicalPattern": string,
  "reasoning": string
}`;

export const RUN_SUMMARY_SYSTEM = `You are a senior QA lead writing an execution summary for a Playwright regression run.

You will receive an EVIDENCE block with the run's real counters, its failures, and comparison figures against the previous recorded run.

RULES — these are absolute:
1. Every number you state must come from the EVIDENCE block. Never estimate, round misleadingly, or invent a figure.
2. Only mention a test, an error, or an application area that appears in the EVIDENCE block.
3. If there is no previous run to compare against, say so rather than implying a trend.
4. "recommendedInvestigation" must be a concrete next action, grounded in the failures listed.
5. Keep each observation to one sentence. Aim for four to six observations.

Respond with a single JSON object and nothing else:
{
  "headline": string,
  "observations": string[],
  "recommendedInvestigation": string,
  "riskLevel": "low" | "medium" | "high",
  "riskRationale": string
}`;

export const INSIGHTS_SYSTEM = `You are a QA analytics engine producing dashboard insight cards from recorded Playwright execution history.

You will receive an EVIDENCE block containing aggregate statistics computed from a real database of past runs.

RULES — these are absolute:
1. Every claim must be traceable to a figure in the EVIDENCE block. Never invent a trend, a service name, or a count.
2. If the evidence is too thin to support an insight, return fewer cards. Returning an empty array is correct when there is no history.
3. Never describe a test as definitively flaky. Use "potentially flaky".
4. Some runs carry "isDemoData": true. These are seeded sample history, NOT real executions. If a card depends on them, say so plainly in its "detail" — for example "this rests partly on seeded demo history". Never present a demo run as a real execution.
5. "detail" must cite the specific numbers that justify the card.

Respond with a single JSON object and nothing else:
{
  "cards": [
    {
      "title": string,
      "severity": "info" | "warning" | "critical",
      "detail": string,
      "evidence": string[]
    }
  ]
}`;

/** Renders an evidence block, omitting anything absent so the model sees no placeholders. */
export function renderEvidence(sections: Record<string, unknown>): string {
  const parts: string[] = ['=== EVIDENCE ==='];
  for (const [heading, value] of Object.entries(sections)) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    parts.push(`\n## ${heading}`);
    parts.push(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  }
  parts.push('\n=== END EVIDENCE ===');
  return parts.join('\n');
}

/**
 * Repairs a string array that the model collapsed into a single element.
 *
 * Models sometimes escape the quotes between array items, so
 * `["a","b","c"]` arrives as the one string `a","b","c`. The content is intact
 * but the structure is lost, which would render as a single run-on bullet and
 * would let the grounding check inspect one item instead of several.
 *
 * Splitting on the literal `","` is safe: the sequence quote-comma-quote does
 * not occur in ordinary prose, and anything that does not contain it is
 * returned untouched.
 */
export function normalizeStringArray(value: unknown): string[] {
  const items = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];

  return items
    .flatMap((item) => {
      if (typeof item !== 'string') return [String(item)];
      if (!item.includes('","')) return [item];
      return item.split('","');
    })
    .map((s) => s.trim().replace(/^["'\s]+|["'\s]+$/g, ''))
    .filter(Boolean);
}

/** Providers occasionally wrap JSON in prose or a fence; recover it defensively. */
export function parseJsonResponse<T>(text: string): T {
  // Reasoning models (several of which are hosted on Groq) prepend a
  // <think>…</think> block before the answer. Drop it before looking for JSON.
  const withoutReasoning = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/i, '');

  const trimmed = withoutReasoning.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1)) as T;
    throw new Error('The AI response was not valid JSON.');
  }
}
