import type { Request, Response } from 'express';
import type { MatchService } from '../services/match.service.js';
import { SeededDeliveryGenerator } from '../domain/delivery-generator.js';

export class MatchController {
  private readonly manualGenerator = new SeededDeliveryGenerator(0x71a9);
  constructor(
    private readonly matches: Pick<MatchService, 'listMatches'> &
      Partial<Pick<MatchService, 'getBalls' | 'simulate'>>,
  ) {}
  list = async (_request: Request, response: Response): Promise<void> => {
    response.status(200).json(await this.matches.listMatches());
  };
  balls = async (request: Request, response: Response): Promise<void> => {
    response
      .status(200)
      .json(
        await this.matches.getBalls?.(
          typeof request.params.id === 'string' ? request.params.id : '',
          request.query.since,
        ),
      );
  };
  simulate = async (request: Request, response: Response): Promise<void> => {
    response
      .status(200)
      .json(
        await this.matches.simulate?.(
          typeof request.params.id === 'string' ? request.params.id : '',
          this.manualGenerator,
        ),
      );
  };
}
