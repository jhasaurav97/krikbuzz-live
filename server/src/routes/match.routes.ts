import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { MatchController } from '../controllers/match.controller.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import type { MatchService } from '../services/match.service.js';
import type { EngagementService } from '../services/engagement.service.js';
import type { RealtimeEvent } from '../realtime/websocket-hub.js';

export function createMatchRouter(
  matchService: Pick<MatchService, 'listMatches'> &
    Partial<Pick<MatchService, 'getBalls' | 'simulate'>>,
  engagement?: Pick<EngagementService, 'predict' | 'leaderboard' | 'chat' | 'chatHistory' | 'ask'>,
  broadcast: (matchId: string, event: RealtimeEvent) => void = () => {},
): Router {
  const router = Router();
  const controller = new MatchController(matchService, engagement, broadcast);
  router.get('/', asyncHandler(controller.list));
  router.get('/:id/balls', asyncHandler(controller.balls));
  router.post(
    '/:id/simulate',
    authenticate,
    requireRole(UserRole.ADMIN),
    asyncHandler(controller.simulate),
  );
  router.post('/:id/predictions', authenticate, asyncHandler(controller.predict));
  router.get('/:id/leaderboard', asyncHandler(controller.leaderboard));
  router.post('/:id/chat', authenticate, asyncHandler(controller.chat));
  router.get('/:id/chat', asyncHandler(controller.chatHistory));
  router.post('/:id/ask', asyncHandler(controller.ask));
  return router;
}
