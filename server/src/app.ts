import express from 'express';

import { prisma } from './lib/prisma.js';
import { errorHandler } from './middleware/error-handler.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createMatchRouter } from './routes/match.routes.js';
import { PrismaMatchRepository } from './repositories/match.repository.js';
import { PrismaUserRepository } from './repositories/user.repository.js';
import { AuthService } from './services/auth.service.js';
import { MatchService } from './services/match.service.js';
import { EngagementService } from './services/engagement.service.js';
import { llmProvider } from './services/llm.service.js';
import type { RealtimeEvent } from './realtime/websocket-hub.js';

export type AppDependencies = {
  authService?: Pick<AuthService, 'signup' | 'login'>;
  matchService?: Pick<MatchService, 'listMatches'> &
    Partial<Pick<MatchService, 'getBalls' | 'simulate'>>;
  engagement?: Pick<EngagementService, 'predict' | 'leaderboard' | 'chat' | 'chatHistory' | 'ask'>;
  broadcast?: (matchId: string, event: RealtimeEvent) => void;
};

export function createApp(dependencies: AppDependencies = {}) {
  const authService = dependencies.authService ?? new AuthService(new PrismaUserRepository(prisma));
  const matchService =
    dependencies.matchService ?? new MatchService(new PrismaMatchRepository(prisma));
  const engagement =
    dependencies.engagement ?? new EngagementService(prisma, llmProvider, dependencies.broadcast);
  const application = express();

  application.disable('x-powered-by');
  application.use(express.json());

  application.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  application.use('/api/auth', createAuthRouter(authService));
  application.use(
    '/api/matches',
    createMatchRouter(matchService, engagement, dependencies.broadcast),
  );
  application.use(errorHandler);

  return application;
}

export const app = createApp();
