export type MatchStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED';

export type Player = { id: string; name: string; team: string } | null;

export type Scoreboard = {
  cycle: number;
  innings: 1 | 2;
  runs: number;
  wickets: number;
  legalDeliveries: number;
  overs: string;
  runRate: number;
  currentBatters: [Player, Player];
  bowler: Player;
  target: number | null;
  requiredRuns: number | null;
  requiredRunRate: number | null;
  completed: boolean;
};

export type Ball = {
  id: string;
  matchId: string;
  cycle: number;
  sequence: number;
  innings: number;
  over: number;
  delivery: number;
  batterRuns: number;
  extraRuns: number;
  isLegalDelivery: boolean;
  extraType?: string | null;
  isWicket: boolean;
  aiCommentary?: string | null;
  striker: Player;
  bowler: Player;
  createdAt: string;
};

export type BallEvent = {
  type: 'ball';
  seq: number;
  ball: Ball;
  scoreboard: Scoreboard;
  replay?: boolean;
};
export type Match = {
  id: string;
  title: string;
  status: MatchStatus;
  cycle: number;
  startsAt: string | null;
  scoreboard: Scoreboard | null;
};
export type ChatMessage = {
  id: string;
  text?: string;
  body?: string;
  author: { id: string; name: string };
  createdAt: string;
};
export type Leader = { userId: string; name: string; points: number };
export type RealtimeEvent =
  | BallEvent
  | { type: 'commentary'; seq?: number; ballId: string; text: string }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'leaderboard'; leaderboard: Leader[] };
