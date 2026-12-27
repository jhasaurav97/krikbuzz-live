import { describe, expect, it, vi } from 'vitest';
import { EngagementService } from '../services/engagement.service.js';
import type { BallEvent } from '../services/match.service.js';

describe('commentary reliability', () => {
  it('coalesces identical concurrent deliveries and caches successful commentary', async () => {
    const commentary = vi.fn().mockResolvedValue('A crisp single follows.');
    const update = vi.fn().mockResolvedValue(undefined);
    const db = { ball: { update } } as never;
    const broadcast = vi.fn();
    const service = new EngagementService(
      db,
      {
        moderate: vi.fn(),
        commentary,
        answer: vi.fn(),
      },
      broadcast,
    );
    const event = {
      type: 'ball' as const,
      seq: 7,
      ball: {
        id: 'ball-1',
        matchId: 'match-1',
        cycle: 1,
        sequence: 7,
        innings: 1,
        over: 0,
        delivery: 0,
        batterRuns: 4,
        extraRuns: 0,
        isLegalDelivery: true,
        extraType: null,
        isWicket: false,
      },
      scoreboard: { legalDeliveries: 1, completed: false, innings: 1 },
    } as unknown as BallEvent;

    await Promise.all([service.afterDelivery(event), service.afterDelivery(event)]);
    await vi.waitFor(() => expect(commentary).toHaveBeenCalledTimes(1));
    expect(commentary).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('uses an identified deterministic fallback when commentary is unavailable', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const db = { ball: { update } } as never;
    const broadcast = vi.fn();
    const service = new EngagementService(
      db,
      {
        moderate: vi.fn(),
        commentary: vi.fn().mockRejectedValue(new Error('provider down')),
        answer: vi.fn(),
      },
      broadcast,
    );
    const event = {
      type: 'ball' as const,
      seq: 8,
      ball: {
        id: 'ball-2',
        matchId: 'match-1',
        cycle: 1,
        sequence: 8,
        innings: 1,
        over: 0,
        delivery: 1,
        batterRuns: 0,
        extraRuns: 0,
        isLegalDelivery: true,
        extraType: null,
        isWicket: true,
      },
      scoreboard: { legalDeliveries: 2, completed: false, innings: 1 },
    } as unknown as BallEvent;

    await service.afterDelivery(event);
    await vi.waitFor(() => expect(update).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { aiCommentary: 'Deterministic fallback: wicket recorded on this delivery.' },
      }),
    );
  });

  it('fails closed when moderation is unavailable', async () => {
    const create = vi.fn();
    const db = { chatMessage: { create } } as never;
    const service = new EngagementService(db, {
      moderate: vi.fn().mockRejectedValue(new Error('provider timeout')),
      commentary: vi.fn(),
      answer: vi.fn(),
    });

    await expect(service.chat('match-1', 'user-1', 'hello')).rejects.toMatchObject({
      code: 'MODERATION_UNAVAILABLE',
      statusCode: 503,
    });
    expect(create).not.toHaveBeenCalled();
  });
});
