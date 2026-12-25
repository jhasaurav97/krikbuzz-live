import { createServer } from 'node:http';
import { createApp } from './app.js';
import { environment } from './config.js';
import { prisma } from './lib/prisma.js';
import { PrismaMatchRepository } from './repositories/match.repository.js';
import { MatchService } from './services/match.service.js';
import { WebSocketHub } from './realtime/websocket-hub.js';
import { SimulatorService } from './services/simulator.service.js';

const matchService = new MatchService(new PrismaMatchRepository(prisma));
const app = createApp({ matchService });
const server = createServer(app);
const hub = new WebSocketHub((matchId, since) => matchService.getBalls(matchId, since));
hub.attach(server);
const simulator = new SimulatorService(matchService, hub);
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
