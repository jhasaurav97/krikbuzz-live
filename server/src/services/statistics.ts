export type VerifiedPlayerStats = {
  id: string;
  name: string;
  team: string;
  runs: number;
  wickets: number;
};

export type VerifiedInningsStats = {
  innings: number;
  team: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  runRate: number;
};

export type VerifiedMatchFacts = {
  cycle: number;
  innings: VerifiedInningsStats[];
  players: VerifiedPlayerStats[];
  currentInnings: number;
  target: number | null;
};

export function constructVerifiedAnswer(
  question: string,
  facts: VerifiedMatchFacts,
): string | null {
  const normalized = question.toLowerCase();
  const current = facts.innings.find((entry) => entry.innings === facts.currentInnings);
  if (!current) return null;
  const topScorer = [...facts.players].sort(
    (a, b) => b.runs - a.runs || a.name.localeCompare(b.name),
  )[0];
  const namedPlayer = facts.players.find((player) =>
    normalized.includes(player.name.toLowerCase()),
  );
  if (namedPlayer && /run|score|bat/.test(normalized))
    return `${namedPlayer.name} has ${namedPlayer.runs} runs in cycle ${facts.cycle}.`;
  if (/top|leading|highest.*scor|best.*bat/.test(normalized) && topScorer)
    return `${topScorer.name} is the top scorer with ${topScorer.runs} runs in cycle ${facts.cycle}.`;
  if (/target|need|required/.test(normalized) && facts.target !== null)
    return `${current.team} need ${Math.max(0, facts.target - current.runs)} runs from a target of ${facts.target}.`;
  if (/score|runs|wicket|over|rate|current|how.*doing/.test(normalized))
    return `${current.team}: ${current.runs}/${current.wickets} in ${Math.floor(current.legalBalls / 6)}.${current.legalBalls % 6} overs at ${current.runRate} runs per over.`;
  if (/team|scorecard|innings/.test(normalized))
    return facts.innings
      .map(
        (entry) =>
          `${entry.team}: ${entry.runs}/${entry.wickets} (${Math.floor(entry.legalBalls / 6)}.${entry.legalBalls % 6} overs)`,
      )
      .join('; ');
  return null;
}
