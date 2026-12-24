import type { MatchStatus, PrismaClient } from '@prisma/client';

export type MatchSummary = {
  id: string;
  title: string;
  status: MatchStatus;
  cycle: number;
  startsAt: Date | null;
};

export interface MatchRepository {
  listSummaries(): Promise<MatchSummary[]>;
}

export class PrismaMatchRepository implements MatchRepository {
  constructor(private readonly database: PrismaClient) {}

  listSummaries(): Promise<MatchSummary[]> {
    return this.database.match.findMany({
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
      select: { id: true, title: true, status: true, cycle: true, startsAt: true },
    });
  }
}
