export type DeliveryInput = {
  batterRuns: number;
  extraRuns?: number;
  /** Completed physical runs, excluding mandatory wide/no-ball penalty runs. */
  physicalRuns?: number;
  extraType?: 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE' | 'PENALTY';
  wicket?: boolean;
};

export type InningsState = {
  runs: number;
  wickets: number;
  legalBalls: number;
  striker: number;
  nonStriker: number;
  nextBatter: number;
};

export type CricketState = {
  cycle: number;
  innings: 1 | 2;
  over: number;
  delivery: number;
  inningsStates: [InningsState, InningsState];
  completed: boolean;
  target: number | null;
};

export const OVERS_PER_INNINGS = 20;
export const BALLS_PER_OVER = 6;
export const PLAYERS_PER_INNINGS = 11;

export function initialCricketState(cycle = 1): CricketState {
  return {
    cycle,
    innings: 1,
    over: 0,
    delivery: 0,
    inningsStates: [
      { runs: 0, wickets: 0, legalBalls: 0, striker: 0, nonStriker: 1, nextBatter: 2 },
      { runs: 0, wickets: 0, legalBalls: 0, striker: 0, nonStriker: 1, nextBatter: 2 },
    ],
    completed: false,
    target: null,
  };
}

export function applyDelivery(state: CricketState, input: DeliveryInput): CricketState {
  if (state.completed) return state;
  const extraRuns = input.extraRuns ?? 0;
  const legal = input.extraType !== 'WIDE' && input.extraType !== 'NO_BALL';
  const runs = input.batterRuns + extraRuns;
  const next: CricketState = structuredClone(state);
  const current = next.inningsStates[next.innings - 1]!;

  current.runs += runs;
  current.legalBalls += legal ? 1 : 0;
  next.delivery += 1;
  if (input.wicket && legal) {
    current.wickets += 1;
    if (current.nextBatter < PLAYERS_PER_INNINGS) {
      current.striker = current.nextBatter;
      current.nextBatter += 1;
    }
  }

  const strikeRuns =
    input.physicalRuns ??
    (input.extraType === 'WIDE'
      ? Math.max(0, extraRuns - 1)
      : input.extraType === 'NO_BALL'
        ? input.batterRuns + Math.max(0, extraRuns - 1)
        : runs);
  if (strikeRuns % 2 === 1)
    [current.striker, current.nonStriker] = [current.nonStriker, current.striker];

  const overComplete = legal && current.legalBalls % BALLS_PER_OVER === 0;
  if (overComplete) {
    next.over += 1;
    next.delivery = 0;
    [current.striker, current.nonStriker] = [current.nonStriker, current.striker];
  }

  const chaseComplete = next.innings === 2 && next.target !== null && current.runs >= next.target;
  const inningsComplete =
    current.legalBalls >= OVERS_PER_INNINGS * BALLS_PER_OVER || current.wickets >= 10;
  if (next.innings === 1 && inningsComplete) {
    next.innings = 2;
    next.over = 0;
    next.delivery = 0;
    next.target = current.runs + 1;
  } else if (next.innings === 2 && (inningsComplete || chaseComplete)) {
    next.completed = true;
  }
  return next;
}

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}
