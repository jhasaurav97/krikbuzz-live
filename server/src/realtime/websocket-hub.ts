import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { BallEvent } from '../services/match.service.js';

export type RealtimeEvent =
  | BallEvent
  | {
      type: 'leaderboard' | 'chat' | 'commentary';
      seq?: number;
      [key: string]: unknown;
    };

type Client = WebSocket & {
  isAlive?: boolean;
  replaying?: boolean;
  pending: BallEvent[];
  matchId: string;
  lastSeq: number;
};

export class WebSocketHub {
  private readonly rooms = new Map<string, Set<Client>>();
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  private heartbeat?: NodeJS.Timeout;
  constructor(
    private readonly replay: (matchId: string, since: number) => Promise<{ balls: BallEvent[] }>,
  ) {}
  attach(httpServer: Server): void {
    httpServer.on('upgrade', (request, socket, head) => {
      const url = new URL(request.url ?? '', 'http://localhost');
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }
      const matchId = url.searchParams.get('matchId');
      const since = Number(url.searchParams.get('since') ?? 0);
      if (!matchId || !Number.isSafeInteger(since) || since < 0) {
        socket.destroy();
        return;
      }
      this.server.handleUpgrade(request, socket, head, (ws) => {
        void this.connect(ws as Client, matchId, since);
      });
    });
    this.heartbeat = setInterval(() => {
      for (const clients of this.rooms.values())
        for (const client of clients) {
          if (client.isAlive === false) {
            client.terminate();
            continue;
          }
          client.isAlive = false;
          client.ping();
        }
    }, 30_000);
  }
  broadcast(matchId: string, event: RealtimeEvent): void {
    for (const client of this.rooms.get(matchId) ?? []) {
      if (client.replaying && event.type === 'ball') {
        client.pending.push(event);
        continue;
      }
      this.send(client, event);
    }
  }
  close(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const clients of this.rooms.values())
      for (const client of clients) client.close(1001, 'server shutdown');
    this.server.close();
  }
  private async connect(client: Client, matchId: string, since: number): Promise<void> {
    client.matchId = matchId;
    client.lastSeq = since;
    client.pending = [];
    client.replaying = true;
    client.isAlive = true;
    const room = this.rooms.get(matchId) ?? new Set<Client>();
    room.add(client);
    this.rooms.set(matchId, room);
    client.on('pong', () => {
      client.isAlive = true;
    });
    client.on('close', () => {
      room.delete(client);
      if (!room.size) this.rooms.delete(matchId);
    });
    try {
      const replay = await this.replay(matchId, since);
      for (const event of replay.balls.sort((a, b) => a.seq - b.seq))
        this.send(client, { ...event, replay: true });
      client.replaying = false;
      for (const event of client.pending.sort((a, b) => a.seq - b.seq))
        if (event.seq > client.lastSeq) this.send(client, event);
      client.pending = [];
    } catch {
      client.close(1011, 'replay failed');
    }
  }
  private send(client: Client, event: RealtimeEvent): void {
    if (client.readyState !== WebSocket.OPEN) return;
    if (event.type === 'ball' && typeof event.seq === 'number' && event.seq <= client.lastSeq)
      return;
    if (client.bufferedAmount > 1024 * 1024) {
      client.terminate();
      return;
    }
    client.send(JSON.stringify(event));
    if (event.type === 'ball' && typeof event.seq === 'number') client.lastSeq = event.seq;
  }
}
