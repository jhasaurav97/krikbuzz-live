import type { MatchService } from './match.service.js';
import { SeededDeliveryGenerator } from '../domain/delivery-generator.js';

export class SimulatorService {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly generator = new SeededDeliveryGenerator();
  constructor(
    private readonly matches: MatchService,
    private readonly intervalMs = 2500,
  ) {}
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    void this.tick();
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.matches.simulate('demo', this.generator);
    } catch (error) {
      if (!(
        error instanceof Error && ['MATCH_NOT_FOUND', 'MATCH_NOT_READY'].includes(error.message)
      ))
        console.error('simulator tick failed', error);
    } finally {
      this.running = false;
    }
  }
}
