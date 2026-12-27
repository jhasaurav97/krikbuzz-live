import { describe, expect, it, vi } from 'vitest';
import { request } from './api';

describe('API error handling', () => {
  it('surfaces backend error code and message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: 'PREDICTION_LOCKED', message: 'Predictions are locked.' },
          }),
          { status: 409 },
        ),
      ),
    );
    await expect(request('/api/test')).rejects.toMatchObject({
      code: 'PREDICTION_LOCKED',
      status: 409,
      message: 'Predictions are locked.',
    });
    vi.unstubAllGlobals();
  });
});
