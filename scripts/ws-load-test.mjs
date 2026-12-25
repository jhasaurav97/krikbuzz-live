#!/usr/bin/env node
import WebSocket from 'ws';
import process from 'node:process';

const base = process.argv[2] ?? 'ws://localhost:3000/ws?matchId=demo&since=0';
const clients = Number(process.argv[3] ?? 50);
const durationMs = Number(process.argv[4] ?? 15_000);
const stats = { received: 0, duplicates: 0, missing: 0, reconnects: 0, latencies: [] };
const seen = new Set();
const sockets = [];
const start = Date.now();

for (let index = 0; index < clients; index += 1) {
  const socket = new WebSocket(base);
  sockets.push(socket);
  socket.on('message', (raw) => {
    const event = JSON.parse(raw.toString());
    if (event.type !== 'ball' || typeof event.seq !== 'number') return;
    stats.received += 1;
    if (seen.has(event.seq)) stats.duplicates += 1;
    seen.add(event.seq);
    if (event.ball?.createdAt) stats.latencies.push(Date.now() - Date.parse(event.ball.createdAt));
  });
  socket.on('close', () => {
    if (Date.now() - start < durationMs) stats.reconnects += 1;
  });
}

globalThis.setTimeout(() => {
  for (const socket of sockets) socket.close();
  const ordered = [...seen].sort((a, b) => a - b);
  for (let index = 1; index < ordered.length; index += 1)
    stats.missing += ordered[index] - ordered[index - 1] - 1;
  const sorted = stats.latencies.sort((a, b) => a - b);
  const percentile = (p) =>
    sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null;
  globalThis.console.log(
    JSON.stringify(
      {
        clients,
        durationMs,
        ...stats,
        p50LatencyMs: percentile(0.5),
        p95LatencyMs: percentile(0.95),
        uniqueSequences: seen.size,
      },
      null,
      2,
    ),
  );
}, durationMs);
