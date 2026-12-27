import type { Ball } from './contracts';

export type CatchUpSummary = {
  missedBalls: number;
  runs: number;
  wickets: number;
  events: string[];
  situation: string;
};

export function calculateCatchUp(
  balls: Ball[],
  previousSeq: number,
  current: Ball | undefined,
): CatchUpSummary {
  const recovered = balls
    .filter((ball) => ball.sequence > previousSeq)
    .sort((a, b) => a.sequence - b.sequence);
  const runs = recovered.reduce((sum, ball) => sum + ball.batterRuns + ball.extraRuns, 0);
  const wickets = recovered.filter((ball) => ball.isWicket).length;
  const events = recovered
    .filter((ball) => ball.isWicket || ball.batterRuns >= 4 || ball.extraRuns > 0)
    .map((ball) => {
      const label = ball.isWicket
        ? 'Wicket'
        : ball.batterRuns >= 6
          ? 'Six'
          : ball.batterRuns >= 4
            ? 'Boundary'
            : 'Extra';
      return `${label} · ${ball.striker?.name ?? 'Batter'} · ${ball.batterRuns + ball.extraRuns} run${ball.batterRuns + ball.extraRuns === 1 ? '' : 's'}`;
    });
  const situation = current
    ? `${current.striker?.name ?? 'The batter'} faced the latest delivery in over ${current.over + 1}.${current.delivery + 1}.`
    : 'The match state is now up to date.';
  return { missedBalls: recovered.length, runs, wickets, events: events.slice(-4), situation };
}
