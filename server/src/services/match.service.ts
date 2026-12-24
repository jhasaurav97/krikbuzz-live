import type { MatchRepository, MatchSummary } from '../repositories/match.repository.js';

export class MatchService {
  constructor(private readonly matches: MatchRepository) {}

  listMatches(): Promise<MatchSummary[]> {
    return this.matches.listSummaries();
  }
}
