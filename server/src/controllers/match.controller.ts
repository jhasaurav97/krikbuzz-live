import type { Request, Response } from 'express';
import type { BallEvent, MatchService } from '../services/match.service.js';
import { SeededDeliveryGenerator } from '../domain/delivery-generator.js';
import type { EngagementService } from '../services/engagement.service.js';

export class MatchController {
  private readonly manualGenerator = new SeededDeliveryGenerator(0x71a9);
  constructor(
    private readonly matches: Pick<MatchService, 'listMatches'> &
      Partial<Pick<MatchService, 'getBalls' | 'simulate'>>,
    private readonly engagement?: Pick<
      EngagementService,
      'predict' | 'leaderboard' | 'chat' | 'chatHistory' | 'ask'
    >,
    private readonly broadcast: (matchId: string, event: BallEvent) => void = () => {},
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
    const event = await this.matches.simulate?.(
      typeof request.params.id === 'string' ? request.params.id : '',
      this.manualGenerator,
    );
    if (event) this.broadcast(String(request.params.id), event);
    response.status(200).json(event);
  };
  predict = async (request: Request, response: Response): Promise<void> => {
    response
      .status(201)
      .json(
        await this.engagement!.predict(String(request.params.id), request.auth!.id, request.body),
      );
  };
  leaderboard = async (request: Request, response: Response): Promise<void> => {
    response.status(200).json(await this.engagement!.leaderboard(String(request.params.id)));
  };
  chat = async (request: Request, response: Response): Promise<void> => {
    response
      .status(201)
      .json(
        await this.engagement!.chat(
          String(request.params.id),
          request.auth!.id,
          String(request.body?.text ?? ''),
        ),
      );
  };
  chatHistory = async (request: Request, response: Response): Promise<void> => {
    response.status(200).json(await this.engagement!.chatHistory(String(request.params.id)));
  };
  ask = async (request: Request, response: Response): Promise<void> => {
    response
      .status(200)
      .json(
        await this.engagement!.ask(String(request.params.id), String(request.body?.question ?? '')),
      );
  };
}
