#!/usr/bin/env node
/* global URL, setTimeout, console */
import WebSocket from 'ws';
import process from 'node:process';

const base = new URL(process.argv[2] ?? 'ws://localhost:3000/ws?matchId=demo&since=0');
const clients = Number(process.argv[3] ?? 50);
const durationMs = Number(process.argv[4] ?? 15_000);
const start = Date.now();
const state = Array.from({ length: clients }, () => ({
  since: Number(base.searchParams.get('since') ?? 0),
  expected: Number(base.searchParams.get('since') ?? 0) + 1,
  seen: new Set(),
  duplicates: 0,
  missing: 0,
  outOfOrder: 0,
  received: 0,
  replayLatencies: [],
  liveLatencies: [],
  reconnects: 0,
  socket: null,
}));
let stopping = false;

function connect(index) {
  const client = state[index];
  const url = new URL(base);
  url.searchParams.set('since', String(client.since));
  const socket = new WebSocket(url);
  client.socket = socket;
  socket.on('message', (raw) => {
    let event;
    try {
      event = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (event.type !== 'ball' || typeof event.seq !== 'number') return;
    client.received += 1;
    if (client.seen.has(event.seq)) client.duplicates += 1;
    if (event.seq < client.expected) client.outOfOrder += 1;
    if (event.seq > client.expected) client.missing += event.seq - client.expected;
    client.expected = Math.max(client.expected, event.seq + 1);
    client.since = Math.max(client.since, event.seq);
    client.seen.add(event.seq);
    const latency = event.ball?.createdAt ? Date.now() - Date.parse(event.ball.createdAt) : null;
    if (latency !== null)
      (event.replay === true ? client.replayLatencies : client.liveLatencies).push(latency);
  });
  socket.on('close', () => {
    if (!stopping && Date.now() - start < durationMs) {
      client.reconnects += 1;
      connect(index);
    }
  });
}

for (let index = 0; index < clients; index += 1) connect(index);
setTimeout(
  () => {
    for (let index = 0; index < clients; index += 2) state[index].socket?.close();
  },
  Math.max(500, durationMs / 3),
);

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null;
}

setTimeout(() => {
  stopping = true;
  for (const client of state) client.socket?.close();
  const allSequences = new Set(state.flatMap((client) => [...client.seen]));
  const aggregate = state.reduce(
    (result, client) => ({
      received: result.received + client.received,
      duplicates: result.duplicates + client.duplicates,
      missing: result.missing + client.missing,
      outOfOrder: result.outOfOrder + client.outOfOrder,
      reconnects: result.reconnects + client.reconnects,
      replayLatencies: [...result.replayLatencies, ...client.replayLatencies],
      liveLatencies: [...result.liveLatencies, ...client.liveLatencies],
    }),
    {
      received: 0,
      duplicates: 0,
      missing: 0,
      outOfOrder: 0,
      reconnects: 0,
      replayLatencies: [],
      liveLatencies: [],
    },
  );
  console.log(
    JSON.stringify(
      {
        clients,
        durationMs,
        ...aggregate,
        p50ReplayLatencyMs: percentile(aggregate.replayLatencies, 0.5),
        p95ReplayLatencyMs: percentile(aggregate.replayLatencies, 0.95),
        p50LiveLatencyMs: percentile(aggregate.liveLatencies, 0.5),
        p95LiveLatencyMs: percentile(aggregate.liveLatencies, 0.95),
        uniqueSequences: allSequences.size,
        perClient: state.map((client) => ({
          received: client.received,
          duplicates: client.duplicates,
          missing: client.missing,
          outOfOrder: client.outOfOrder,
          reconnects: client.reconnects,
          uniqueSequences: client.seen.size,
          p50ReplayLatencyMs: percentile(client.replayLatencies, 0.5),
          p95ReplayLatencyMs: percentile(client.replayLatencies, 0.95),
          p50LiveLatencyMs: percentile(client.liveLatencies, 0.5),
          p95LiveLatencyMs: percentile(client.liveLatencies, 0.95),
        })),
      },
      null,
      2,
    ),
  );
}, durationMs);
