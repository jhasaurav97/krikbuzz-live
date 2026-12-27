import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAiCompatibleProvider } from '../services/llm.service.js';

const response = (content: string, status = 200) =>
  ({
    ok: status === 200,
    status,
    json: async () => ({ choices: [{ message: { content } }] }),
  }) as Response;

describe('LLM provider reliability', () => {
  afterEach(() => vi.restoreAllMocks());

  it('moderates ALLOW responses through the configured provider', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('ALLOW')));
    const provider = new OpenAiCompatibleProvider();

    await expect(provider.moderate('safe message')).resolves.toMatchObject({ allowed: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('logs sanitized status and rejects provider rate limits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('', 429)));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const provider = new OpenAiCompatibleProvider();

    await expect(provider.moderate('safe message')).rejects.toThrow('LLM_HTTP_429');
    expect(warning).toHaveBeenCalledWith('[llm] provider failure', {
      operation: 'moderation',
      reason: 'rate_limited',
      status: 429,
    });
  });

  it('logs empty provider responses without exposing request data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('')));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const provider = new OpenAiCompatibleProvider();

    await expect(
      provider.commentary({ batterRuns: 0, extraRuns: 0, wicket: false }),
    ).rejects.toThrow('LLM_EMPTY_RESPONSE');
    expect(warning).toHaveBeenCalledWith('[llm] provider failure', {
      operation: 'commentary',
      reason: 'empty_response',
    });
  });
});
