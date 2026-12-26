import { createServer } from 'node:http';
import { createApp } from './app.js';
import { environment } from './config.js';
import { prisma } from './lib/prisma.js';
import { PrismaMatchRepository } from './repositories/match.repository.js';
import { MatchService } from './services/match.service.js';
import { WebSocketHub } from './realtime/websocket-hub.js';
import { SimulatorService } from './services/simulator.service.js';
import { EngagementService } from './services/engagement.service.js';
import { llmProvider } from './services/llm.service.js';

const engagement: EngagementService = new EngagementService(prisma, llmProvider, (matchId, event) =>
  hub.broadcast(matchId, event),
);
const matchService: MatchService = new MatchService(
  new PrismaMatchRepository(prisma),
  (event) => engagement.afterDelivery(event),
  (event) => hub.broadcast(event.ball.matchId, { ...event, replay: false }),
);
const hub: WebSocketHub = new WebSocketHub((matchId, since) =>
  matchService.getBalls(matchId, since),
);
const app = createApp({
  matchService,
  engagement,
});
const server = createServer(app);
hub.attach(server);
void engagement
  .recoverPredictionSettlements()
  .catch((error: unknown) => console.error('prediction settlement recovery failed', error));
const simulator = new SimulatorService(matchService);
simulator.start();
server.listen(environment.PORT, () => {
  console.log(`Krikbuzz Live server listening on port ${environment.PORT}`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}; shutting down.`);
  simulator.stop();
  hub.close();
  server.close(() => {
    void prisma.$disconnect();
  });
}
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
