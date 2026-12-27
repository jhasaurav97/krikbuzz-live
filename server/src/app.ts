import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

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

export type AppDependencies = {
  authService?: Pick<AuthService, 'signup' | 'login'>;
  matchService?: Pick<MatchService, 'listMatches'> &
    Partial<Pick<MatchService, 'getBalls' | 'simulate'>>;
  engagement?: Pick<EngagementService, 'predict' | 'leaderboard' | 'chat' | 'chatHistory' | 'ask'>;
};

export function createApp(dependencies: AppDependencies = {}) {
  const authService = dependencies.authService ?? new AuthService(new PrismaUserRepository(prisma));
  const matchService =
    dependencies.matchService ?? new MatchService(new PrismaMatchRepository(prisma));
  const engagement = dependencies.engagement ?? new EngagementService(prisma, llmProvider);
  const application = express();

  application.disable('x-powered-by');
  application.use(express.json());

  application.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  application.use('/api/auth', createAuthRouter(authService));
  application.use('/api/matches', createMatchRouter(matchService, engagement));
  application.use(errorHandler);

  const clientDist = path.resolve(process.cwd(), 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    application.use(express.static(clientDist, { index: 'index.html' }));
    application.get('/{*splat}', (_request, response) =>
      response.sendFile(path.join(clientDist, 'index.html')),
    );
  }

  return application;
}

export const app = createApp();
