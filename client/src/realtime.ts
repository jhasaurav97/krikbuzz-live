import type { BallEvent, RealtimeEvent } from './contracts';

export function acceptBall(
  lastSeq: number,
  event: BallEvent,
): { accepted: boolean; nextSeq: number } {
  return event.seq <= lastSeq
    ? { accepted: false, nextSeq: lastSeq }
    : { accepted: true, nextSeq: event.seq };
}

export function websocketUrl(matchId: string, since: number): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}

export function isRealtimeEvent(value: unknown): value is RealtimeEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    ['ball', 'commentary', 'chat', 'leaderboard'].includes(String(value.type))
  );
}

export function predictionIsOpen(legalDeliveries: number): boolean {
  return legalDeliveries % 6 >= 4;
}
