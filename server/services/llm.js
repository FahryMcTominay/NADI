/* Klien LLM generik (format OpenAI-compatible).
   Mencoba penyedia utama, lalu cadangan, bila kena rate limit (429), error server (5xx),
   timeout, atau jaringan gagal. API key tidak pernah dicatat ke log. */
const config = require('../config');

const DEFAULT_TIMEOUT_MS = 20000;

/* 429 dan 5xx biasanya sementara: layak dicoba ke penyedia berikutnya. */
const isRetryable = (status) => status === 429 || status >= 500;

async function callProvider(provider, body, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  try {
    const payload = { ...body, model: provider.model };
    /* reasoning_effort hanya untuk penyedia yang mengisinya di .env (mis. gpt-oss di Groq). */
    if (provider.reasoningEffort && payload.reasoning_effort === undefined) payload.reasoning_effort = provider.reasoningEffort;

    const response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await response.text();
    let data = null;
    try { data = JSON.parse(raw); } catch { /* respons bukan JSON (mis. halaman error hosting) */ }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        retryable: isRetryable(response.status),
        ms: Date.now() - startedAt,
        error: data?.error?.message || `HTTP ${response.status}`,
      };
    }
    if (!data) {
      return { ok: false, status: response.status, retryable: true, ms: Date.now() - startedAt, error: 'Respons bukan JSON.' };
    }

    const choice = data.choices?.[0] || {};
    const message = choice.message || {};
    return {
      ok: true,
      status: response.status,
      ms: Date.now() - startedAt,
      model: data.model || provider.model,
      text: message.content || '',
      toolCalls: message.tool_calls || null,
      rawMessage: message,
      finishReason: choice.finish_reason || null,
      usage: data.usage || null,
    };
  } catch (error) {
    const aborted = error.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      retryable: true,
      ms: Date.now() - startedAt,
      error: aborted ? `Timeout ${timeoutMs} ms` : error.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Kirim percakapan ke LLM dengan fallback otomatis.
 * @param {{messages: Array<object>, maxTokens?: number, temperature?: number, timeoutMs?: number,
 *          tools?: Array<object>, toolChoice?: string|object}} options
 */
async function chat({ messages, maxTokens = 300, temperature = 0.2, timeoutMs = DEFAULT_TIMEOUT_MS, tools, toolChoice }) {
  if (!config.llmProviders.length) return { ok: false, configured: false, attempts: [] };

  const body = { messages, max_tokens: maxTokens, temperature };
  if (Array.isArray(tools) && tools.length) {
    body.tools = tools;
    if (toolChoice) body.tool_choice = toolChoice;
  }

  const attempts = [];
  for (const provider of config.llmProviders) {
    const result = await callProvider(provider, body, timeoutMs);
    attempts.push({ provider: provider.label, model: provider.model, ...result });
    if (result.ok) {
      console.log(`NADI LLM: ${provider.label} (${result.model}) menjawab dalam ${result.ms} ms.`);
      return {
        ok: true,
        provider: provider.label,
        model: result.model,
        text: result.text,
        toolCalls: result.toolCalls,
        rawMessage: result.rawMessage,
        finishReason: result.finishReason,
        usage: result.usage,
        ms: result.ms,
        attempts,
      };
    }
    console.warn(`NADI LLM: ${provider.label} gagal (${result.status || 'jaringan'}) — ${result.error}`);
  }
  return { ok: false, configured: true, attempts };
}

module.exports = { chat };
