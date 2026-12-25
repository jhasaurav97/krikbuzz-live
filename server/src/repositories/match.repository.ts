import type { Ball, MatchStatus, Prisma, PrismaClient } from '@prisma/client';

export type MatchSummary = {
  id: string;
  title: string;
  status: MatchStatus;
  cycle: number;
  startsAt: Date | null;
  scoreboard: Prisma.JsonValue | null;
};
export type PublicBall = Ball & {
  striker: { id: string; name: string; team: string } | null;
  bowler: { id: string; name: string; team: string } | null;
};
export type DeliveryCommitInput = {
  cycle: number;
  sequence: number;
  innings: number;
  over: number;
  delivery: number;
  batterRuns: number;
  extraRuns: number;
  isLegalDelivery: boolean;
  extraType?: 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE' | 'PENALTY';
  isWicket: boolean;
  strikerId: string;
  bowlerId: string;
  simulationState: Prisma.InputJsonValue;
  currentInnings: number;
  currentOver: number;
  status: MatchStatus;
};
export type SimulationContext = MatchSummary & {
  simulationState: Prisma.JsonValue | null;
  ballSequence: number;
  players: Array<{
    id: string;
    name: string;
    team: string;
    role: string;
    battingOrder: number | null;
  }>;
};

export interface MatchRepository {
  listSummaries(): Promise<MatchSummary[]>;
  findById(id: string): Promise<MatchSummary | null>;
  getSimulationContext(id: string): Promise<SimulationContext | null>;
  ballsSince(id: string, since: number): Promise<PublicBall[]>;
  commitDelivery(id: string, input: DeliveryCommitInput): Promise<PublicBall>;
}

const ballSelect = {
  id: true,
  matchId: true,
  cycle: true,
  sequence: true,
  innings: true,
  over: true,
  delivery: true,
  batterRuns: true,
  extraRuns: true,
  isLegalDelivery: true,
  extraType: true,
  isWicket: true,
  strikerId: true,
  bowlerId: true,
  aiCommentary: true,
  createdAt: true,
  striker: { select: { id: true, name: true, team: true } },
  bowler: { select: { id: true, name: true, team: true } },
} as const;

export class PrismaMatchRepository implements MatchRepository {
  constructor(private readonly database: PrismaClient) {}
  async listSummaries() {
    const rows = await this.database.match.findMany({
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        status: true,
        cycle: true,
        startsAt: true,
        simulationState: true,
      },
    });
    return rows.map(({ simulationState: scoreboard, ...row }) => ({ ...row, scoreboard }));
  }
  async findById(id: string) {
    const row = await this.database.match.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        status: true,
        cycle: true,
        startsAt: true,
        simulationState: true,
      },
    });
    if (!row) return null;
    const { simulationState: scoreboard, ...match } = row;
    return { ...match, scoreboard };
  }
  async getSimulationContext(id: string) {
    const match = await this.database.match.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        status: true,
        cycle: true,
        startsAt: true,
        simulationState: true,
        ballSequence: true,
        players: {
          orderBy: [{ player: { team: 'asc' } }, { battingOrder: 'asc' }],
          select: {
            battingOrder: true,
            player: { select: { id: true, name: true, team: true, role: true } },
          },
        },
      },
    });
    if (!match) return null;
    const { simulationState: scoreboard, ...rest } = match;
    return {
      ...rest,
      scoreboard,
      simulationState: match.simulationState,
      players: match.players.map((link) => ({
        ...link.player,
        name: link.player.name,
        team: link.player.team,
        role: link.player.role,
        battingOrder: link.battingOrder,
      })),
    };
  }
  ballsSince(id: string, since: number) {
    return this.database.ball.findMany({
      where: { matchId: id, sequence: { gt: since } },
      orderBy: { sequence: 'asc' },
      select: ballSelect,
    });
  }
  async commitDelivery(id: string, input: DeliveryCommitInput): Promise<PublicBall> {
    return this.database.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<
          Array<{ id: string; ball_sequence: number; cycle: number }>
        >`SELECT id, ball_sequence, cycle FROM matches WHERE id = ${id} FOR UPDATE`;
        const match = locked[0];
        if (!match) throw new Error('MATCH_NOT_FOUND');
        if (
          match.ball_sequence + 1 !== input.sequence ||
          (match.cycle !== input.cycle && match.cycle + 1 !== input.cycle)
        )
          throw new Error('STALE_SIMULATION_STATE');
        await tx.match.update({
          where: { id },
          data: {
            cycle: input.cycle,
            ballSequence: input.sequence,
            currentInnings: input.currentInnings,
            currentOver: input.currentOver,
            simulationState: input.simulationState,
            status: input.status,
          },
        });
        return tx.ball.create({
          data: {
            matchId: id,
            cycle: input.cycle,
            sequence: input.sequence,
            innings: input.innings,
            over: input.over,
            delivery: input.delivery,
            batterRuns: input.batterRuns,
            extraRuns: input.extraRuns,
            isLegalDelivery: input.isLegalDelivery,
            extraType: input.extraType,
            isWicket: input.isWicket,
            strikerId: input.strikerId,
            bowlerId: input.bowlerId,
          },
          select: ballSelect,
        });
      },
      { isolationLevel: 'Serializable', maxWait: 5000, timeout: 10000 },
    );
  }
}
