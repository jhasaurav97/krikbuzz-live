import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import { AuthController } from '../controllers/auth.controller.js';
import { asyncHandler } from '../middleware/async-handler.js';
import type { AuthService } from '../services/auth.service.js';

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts.' } },
});

export function createAuthRouter(authService: Pick<AuthService, 'signup' | 'login'>): Router {
  const router = Router();
  const controller = new AuthController(authService);

  router.use(authRateLimiter);
  router.post('/signup', asyncHandler(controller.signup));
  router.post('/login', asyncHandler(controller.login));

  return router;
}
