import { describe, expect, it } from 'vitest';
import { constructVerifiedAnswer } from '../services/statistics.js';

const facts = {
  cycle: 3,
  currentInnings: 2,
  target: 151,
  innings: [
    { innings: 1, team: 'Aurora Arrows', runs: 150, wickets: 7, legalBalls: 120, runRate: 7.5 },
    { innings: 2, team: 'Comet Chargers', runs: 42, wickets: 1, legalBalls: 36, runRate: 7 },
  ],
  players: [
    { id: 'a', name: 'Asha', team: 'Aurora Arrows', runs: 91, wickets: 0 },
    { id: 'b', name: 'Bina', team: 'Comet Chargers', runs: 27, wickets: 0 },
  ],
};

describe('verified statistics answers', () => {
  it('constructs answers from stored facts and refuses unsupported questions', () => {
    expect(constructVerifiedAnswer('What is the current score?', facts)).toContain('42/1');
    expect(constructVerifiedAnswer('Who is the top scorer?', facts)).toContain('Asha');
    expect(constructVerifiedAnswer('How many runs does Bina have?', facts)).toContain('27 runs');
    expect(constructVerifiedAnswer('Who will win?', facts)).toBeNull();
  });
});
