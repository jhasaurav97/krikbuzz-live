#!/usr/bin/env node
import WebSocket from 'ws';
import process from 'node:process';

const base = process.argv[2] ?? 'ws://localhost:3000/ws?matchId=demo&since=0';
const clients = Number(process.argv[3] ?? 50);
const durationMs = Number(process.argv[4] ?? 15_000);
const stats = {
  received: 0,
  duplicates: 0,
  missing: 0,
  reconnects: 0,
  liveLatencies: [],
  replayLatencies: [],
};
const sockets = [];
const clientStats = Array.from({ length: clients }, () => ({
  seen: new Set(),
  lastSeq: 0,
  reconnects: 0,
  replaying: true,
}));
const start = Date.now();

for (let index = 0; index < clients; index += 1) {
  const client = clientStats[index];
  const socket = new WebSocket(base);
  sockets.push(socket);
  socket.on('message', (raw) => {
    const event = JSON.parse(raw.toString());
    if (event.type !== 'ball' || typeof event.seq !== 'number') return;
    stats.received += 1;
    if (client.seen.has(event.seq)) stats.duplicates += 1;
    client.seen.add(event.seq);
    client.lastSeq = Math.max(client.lastSeq, event.seq);
    if (event.ball?.createdAt)
      (client.replaying ? stats.replayLatencies : stats.liveLatencies).push(
        Date.now() - Date.parse(event.ball.createdAt),
      );
    client.replaying = false;
  });
  socket.on('close', () => {
    if (Date.now() - start < durationMs) {
      stats.reconnects += 1;
      client.reconnects += 1;
      const reconnect = new WebSocket(`${base.split('&since=')[0]}&since=${client.lastSeq}`);
      sockets[index] = reconnect;
      client.replaying = true;
      reconnect.on('message', socket.listeners('message')[0]);
    }
  });
}

// Reconnect a deterministic subset, starting from each client's last sequence,
// so replay latency is measured independently from live delivery latency.
globalThis.setTimeout(
  () => {
    for (let i = 0; i < clients; i += 2) sockets[i].close();
  },
  Math.max(500, durationMs / 3),
);

globalThis.setTimeout(() => {
  for (const socket of sockets) socket.close();
  const all = new Set(clientStats.flatMap((client) => [...client.seen]));
  const ordered = [...all].sort((a, b) => a - b);
  for (let index = 1; index < ordered.length; index += 1)
    stats.missing += Math.max(0, ordered[index] - ordered[index - 1] - 1);
  const percentile = (values, p) => {
    const sorted = values.sort((a, b) => a - b);
    return sorted.length
      ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
      : null;
  };
  globalThis.console.log(
    JSON.stringify(
      {
        clients,
        durationMs,
        ...stats,
        p50LiveLatencyMs: percentile(stats.liveLatencies, 0.5),
        p95LiveLatencyMs: percentile(stats.liveLatencies, 0.95),
        p50ReplayLatencyMs: percentile(stats.replayLatencies, 0.5),
        p95ReplayLatencyMs: percentile(stats.replayLatencies, 0.95),
        uniqueSequences: all.size,
        perClient: clientStats.map(({ seen, ...value }) => ({
          ...value,
          uniqueSequences: seen.size,
        })),
      },
      null,
      2,
    ),
  );
}, durationMs);
