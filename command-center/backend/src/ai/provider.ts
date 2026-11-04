import { config } from '../config.js';

/**
 * Provider abstraction.
 *
 * Nothing above this file knows which vendor is in use. Adding Azure OpenAI,
 * Groq, or a local OpenAI-compatible server means adding a class here — no
 * change to prompts, routes, or the dashboard.
 */
export interface AIMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AICompletionRequest {
  system: string;
  messages: AIMessage[];
  maxTokens?: number;
  /** Ask the provider for strict JSON where it supports it. */
  json?: boolean;
}

export interface AICompletionResponse {
  text: string;
  model: string;
  provider: string;
}

export class AIUnavailableError extends Error {
  readonly statusCode = 503;
  constructor(
    message: string,
    readonly reason: 'not-configured' | 'provider-error' | 'timeout' | 'rate-limited',
  ) {
    super(message);
  }
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  readonly configured: boolean;
  /** Why the provider cannot be used, when `configured` is false. */
  readonly unavailableReason: string | null;
  complete(req: AICompletionRequest): Promise<AICompletionResponse>;
}

/**
 * Per-provider default model, used when AI_MODEL is not set in .env. Keeping
 * these here rather than in config means a provider can never be handed a model
 * id belonging to a different vendor.
 */
export const DEFAULT_MODELS: Record<string, string> = {
  anthropic: 'claude-opus-5',
  openai: 'gpt-4o-mini',
  // Groq's model ids change as models are added and retired. If this one is
  // rejected, the provider surfaces Groq's own error text, which names the
  // problem; the current list is at https://console.groq.com/docs/models
  groq: 'openai/gpt-oss-120b',
  local: 'local-model',
};

const TIMEOUT_MS = 90_000;
const RATE_LIMIT_RETRIES = 3;
const REASONING_TOKEN_CEILING = 4000;
/** Never make the user wait longer than this for a rate limit to clear. */
const MAX_RETRY_WAIT_MS = 15_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * How long to wait before retrying a 429, taken from what the provider itself
 * says. Prefers the standard `retry-after` header, then the delay quoted in the
 * error body (Groq phrases it as "Please try again in 247.5ms").
 * Returns null when the provider gives no usable hint.
 */
export function retryDelayMs(headers: Headers, body: string): number | null {
  const header = headers.get('retry-after');
  if (header) {
    const secs = Number(header);
    if (Number.isFinite(secs)) return Math.round(secs * 1000);
  }
  const match = body.match(/try again in\s+([\d.]+)\s*(ms|s)\b/i);
  if (match) {
    const value = Number(match[1]);
    if (Number.isFinite(value)) return Math.round(match[2].toLowerCase() === 's' ? value * 1000 : value);
  }
  return null;
}

/** Turns a provider's rate-limit payload into something a QA engineer can act on. */
function rateLimitMessage(body: string): string {
  const limit = body.match(/Limit\s+(\d+)/i)?.[1];
  const used = body.match(/Used\s+(\d+)/i)?.[1];
  const requested = body.match(/Requested\s+(\d+)/i)?.[1];
  const detail =
    limit && used && requested
      ? ` The account's per-minute token limit is ${limit}; ${used} were already used and this request needed ${requested}.`
      : '';
  return (
    `The AI provider rate-limited this request and it did not clear after ${RATE_LIMIT_RETRIES} retries.${detail}` +
    ' Wait a minute and retry, use a smaller model, or raise the account limit. Everything else in the Command Center is unaffected.'
  );
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  attempt = 0,
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();

    if (res.status === 429) {
      // Providers publish how long to wait. Honouring it turns a transient
      // burst limit into a slightly slower response rather than a failure.
      const wait = retryDelayMs(res.headers, text);
      if (attempt < RATE_LIMIT_RETRIES && wait !== null && wait <= MAX_RETRY_WAIT_MS) {
        clearTimeout(timer);
        await sleep(wait + 250);
        return postJson(url, headers, body, attempt + 1);
      }
      throw new AIUnavailableError(rateLimitMessage(text), 'rate-limited');
    }

    if (!res.ok) {
      throw new AIUnavailableError(
        `AI provider returned ${res.status}: ${text.slice(0, 400)}`,
        'provider-error',
      );
    }
    return JSON.parse(text);
  } catch (e) {
    if (e instanceof AIUnavailableError) throw e;
    if ((e as Error).name === 'AbortError') {
      throw new AIUnavailableError('The AI provider did not respond within 90 seconds.', 'timeout');
    }
    throw new AIUnavailableError(`AI provider request failed: ${(e as Error).message}`, 'provider-error');
  } finally {
    clearTimeout(timer);
  }
}

class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';
  readonly model = config.ai.model || DEFAULT_MODELS.anthropic;
  get configured() { return Boolean(config.ai.anthropicKey); }
  get unavailableReason() {
    return this.configured ? null : 'ANTHROPIC_API_KEY is not set in .env.';
  }

  async complete(req: AICompletionRequest): Promise<AICompletionResponse> {
    if (!this.configured) throw new AIUnavailableError(this.unavailableReason!, 'not-configured');
    const base = config.ai.baseUrl || 'https://api.anthropic.com';
    const data = await postJson(
      `${base}/v1/messages`,
      { 'x-api-key': config.ai.anthropicKey, 'anthropic-version': '2023-06-01' },
      {
        model: this.model,
        max_tokens: req.maxTokens ?? 2000,
        temperature: 0,
        system: req.system,
        messages: req.messages,
      },
    );
    const text = (data.content ?? [])
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('');
    return { text, model: this.model, provider: this.name };
  }
}

class OpenAICompatibleProvider implements AIProvider {
  constructor(
    readonly name: string,
    private readonly apiKey: string,
    private readonly baseUrl: string,
    readonly model: string,
    private readonly keyEnvName: string,
    private readonly requiresKey = true,
  ) {}

  get configured() { return this.requiresKey ? Boolean(this.apiKey) : Boolean(this.baseUrl); }
  get unavailableReason() {
    if (this.configured) return null;
    return this.requiresKey
      ? `${this.keyEnvName} is not set in .env.`
      : 'AI_BASE_URL is not set — a local LLM needs its OpenAI-compatible endpoint.';
  }

  private body(req: AICompletionRequest, json: boolean) {
    const requested = req.maxTokens ?? 2000;
    return {
      model: this.model,
      temperature: 0,
      // A reasoning model spends completion tokens thinking before it emits the
      // answer, and that budget comes out of the same allowance. Without extra
      // headroom the JSON object gets truncated mid-object and the parse fails
      // for a reason that looks nothing like the actual cause.
      //
      // The ceiling matters just as much: providers count the requested
      // max_tokens against per-minute token quotas, so an unbounded multiplier
      // can exhaust a modest TPM limit on its own. These prompts emit well
      // under 1k tokens of JSON, so 4k leaves generous room for reasoning.
      max_tokens: isReasoningModel(this.model)
        ? Math.min(requested * 4, REASONING_TOKEN_CEILING)
        : requested,
      ...(json ? { response_format: { type: 'json_object' as const } } : {}),
      messages: [{ role: 'system', content: req.system }, ...req.messages],
    };
  }

  async complete(req: AICompletionRequest): Promise<AICompletionResponse> {
    if (!this.configured) throw new AIUnavailableError(this.unavailableReason!, 'not-configured');
    const url = `${this.baseUrl}/chat/completions`;
    const headers: Record<string, string> = this.apiKey
      ? { authorization: `Bearer ${this.apiKey}` }
      : {};

    let data: any;
    try {
      data = await postJson(url, headers, this.body(req, Boolean(req.json)));
    } catch (e) {
      // Not every model behind an OpenAI-compatible endpoint supports JSON
      // mode — this is common across Groq's catalogue and local servers. The
      // prompts already demand a bare JSON object, and the parser recovers one
      // from surrounding prose, so retrying without the flag is safe.
      if (req.json && isJsonModeRejection(e)) {
        data = await postJson(url, headers, this.body(req, false));
      } else {
        throw e;
      }
    }

    const choice = data.choices?.[0];
    if (choice?.finish_reason === 'length') {
      throw new AIUnavailableError(
        `${this.model} hit its token limit before finishing the response. ` +
          'Try a smaller model, or reduce the size of the run being analysed.',
        'provider-error',
      );
    }

    return {
      text: choice?.message?.content ?? '',
      model: this.model,
      provider: this.name,
    };
  }
}

/**
 * Models that reason before answering. They need a larger completion budget
 * because the reasoning tokens are drawn from the same allowance as the answer.
 */
function isReasoningModel(model: string): boolean {
  return /gpt-oss|deepseek-r1|qwen3|reasoning|o[134](-|$)/i.test(model);
}

/** Distinguishes "this model cannot do JSON mode" from a genuine failure. */
function isJsonModeRejection(e: unknown): boolean {
  if (!(e instanceof AIUnavailableError) || e.reason !== 'provider-error') return false;
  const m = e.message.toLowerCase();
  if (!m.includes('400') && !m.includes('422')) return false;
  return m.includes('response_format') || m.includes('json_object') || m.includes('json mode');
}

class AzureOpenAIProvider implements AIProvider {
  readonly name = 'azure-openai';
  readonly model = config.ai.azureDeployment || config.ai.model;
  get configured() {
    return Boolean(config.ai.azureKey && config.ai.azureEndpoint && config.ai.azureDeployment);
  }
  get unavailableReason() {
    return this.configured
      ? null
      : 'AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY and AZURE_OPENAI_DEPLOYMENT must all be set in .env.';
  }

  async complete(req: AICompletionRequest): Promise<AICompletionResponse> {
    if (!this.configured) throw new AIUnavailableError(this.unavailableReason!, 'not-configured');
    const url = `${config.ai.azureEndpoint.replace(/\/$/, '')}/openai/deployments/${config.ai.azureDeployment}/chat/completions?api-version=2024-08-01-preview`;
    const data = await postJson(url, { 'api-key': config.ai.azureKey }, {
      temperature: 0,
      max_tokens: req.maxTokens ?? 2000,
      ...(req.json ? { response_format: { type: 'json_object' } } : {}),
      messages: [{ role: 'system', content: req.system }, ...req.messages],
    });
    return { text: data.choices?.[0]?.message?.content ?? '', model: this.model, provider: this.name };
  }
}

class DisabledProvider implements AIProvider {
  readonly name = 'none';
  readonly model = '—';
  readonly configured = false;
  readonly unavailableReason =
    'AI is disabled. Set AI_PROVIDER and the matching API key in .env to enable AI features. Test execution, Allure reporting, history and analytics all work without it.';
  async complete(): Promise<AICompletionResponse> {
    throw new AIUnavailableError(this.unavailableReason, 'not-configured');
  }
}

export function getProvider(): AIProvider {
  switch (config.ai.provider) {
    case 'anthropic':
      return new AnthropicProvider();
    case 'openai':
      return new OpenAICompatibleProvider(
        'openai',
        config.ai.openaiKey,
        config.ai.baseUrl || 'https://api.openai.com/v1',
        config.ai.model || DEFAULT_MODELS.openai,
        'OPENAI_API_KEY',
      );
    case 'groq':
      return new OpenAICompatibleProvider(
        'groq',
        config.ai.groqKey,
        config.ai.baseUrl || 'https://api.groq.com/openai/v1',
        config.ai.model || DEFAULT_MODELS.groq,
        'GROQ_API_KEY',
      );
    case 'azure-openai':
      return new AzureOpenAIProvider();
    case 'local':
      return new OpenAICompatibleProvider(
        'local',
        '',
        config.ai.baseUrl,
        config.ai.model || DEFAULT_MODELS.local,
        'AI_BASE_URL',
        false,
      );
    default:
      return new DisabledProvider();
  }
}
