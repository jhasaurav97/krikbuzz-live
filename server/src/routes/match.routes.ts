import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { MatchController } from '../controllers/match.controller.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import type { MatchService } from '../services/match.service.js';

export function createMatchRouter(
  matchService: Pick<MatchService, 'listMatches'> &
    Partial<Pick<MatchService, 'getBalls' | 'simulate'>>,
): Router {
  const router = Router();
  const controller = new MatchController(matchService);
  router.get('/', asyncHandler(controller.list));
  router.get('/:id/balls', asyncHandler(controller.balls));
  router.post(
    '/:id/simulate',
    authenticate,
    requireRole(UserRole.ADMIN),
    asyncHandler(controller.simulate),
  );
  return router;
}
