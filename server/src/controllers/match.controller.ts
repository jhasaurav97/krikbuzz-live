import type { Request, Response } from 'express';

import type { MatchService } from '../services/match.service.js';

export class MatchController {
  constructor(private readonly matches: Pick<MatchService, 'listMatches'>) {}

  list = async (_request: Request, response: Response): Promise<void> => {
    const matches = await this.matches.listMatches();
    response.status(200).json(matches);
  };
}
