import 'dotenv/config';

import bcrypt from 'bcryptjs';
import { MatchStatus, Prisma, PrismaClient, UserRole } from '@prisma/client';

import {
  DEMO_PLAYERS,
  prepareDemoMatchState,
  type RecoveryBall,
} from '../src/domain/demo-match.js';
import { assertAdminAccountRole } from '../src/domain/admin-provisioning.js';
import { initialCricketState } from '../src/domain/cricket.js';

const prisma = new PrismaClient();

async function provisionAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || 'Krikbuzz Admin';

  if (!email || !password)
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required to run the seed.');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');

  const existing = await prisma.user.findUnique({ where: { email }, select: { role: true } });
  assertAdminAccountRole(existing?.role ?? null);
  if (existing?.role === UserRole.ADMIN) {
    await prisma.user.update({ where: { email }, data: { name } });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.create({ data: { email, name, passwordHash, role: UserRole.ADMIN } });
}

async function initializeDemoMatch(): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await tx.player.createMany({
        data: DEMO_PLAYERS.map(({ id, name, team, role }) => ({ id, name, team, role })),
        skipDuplicates: true,
      });

      const players = await tx.player.findMany({
        where: { id: { in: DEMO_PLAYERS.map((player) => player.id) } },
        select: { id: true, name: true, team: true, role: true },
      });
      if (players.length !== DEMO_PLAYERS.length)
        throw new Error('Demo roster initialization did not produce 22 players.');
      for (const expected of DEMO_PLAYERS) {
        const actual = players.find((player) => player.id === expected.id);
        if (
          !actual ||
          actual.name !== expected.name ||
          actual.team !== expected.team ||
          actual.role !== expected.role
        )
          throw new Error(`Demo player ${expected.id} conflicts with the expected stable roster.`);
      }

      let match = await tx.match.findUnique({ where: { id: 'demo' } });
      if (!match) {
        match = await tx.match.create({
          data: {
            id: 'demo',
            title: 'Krikbuzz Demo Match',
            status: MatchStatus.LIVE,
            simulationState: initialCricketState(),
          },
        });
      }

      const balls = await tx.ball.findMany({
        where: { matchId: 'demo' },
        orderBy: { sequence: 'asc' },
        select: {
          sequence: true,
          cycle: true,
          innings: true,
          over: true,
          delivery: true,
          batterRuns: true,
          extraRuns: true,
          extraType: true,
          isLegalDelivery: true,
          isWicket: true,
        },
      });
      const prepared = prepareDemoMatchState(match, balls as RecoveryBall[]);
      if (
        match.simulationState === null ||
        JSON.stringify(match.simulationState) !== JSON.stringify(prepared.simulationState) ||
        match.status !== prepared.status
      ) {
        await tx.match.update({
          where: { id: 'demo' },
          data: { simulationState: prepared.simulationState, status: prepared.status },
        });
      }

      await tx.matchPlayer.createMany({
        data: DEMO_PLAYERS.map((player) => ({
          matchId: 'demo',
          playerId: player.id,
          battingOrder: player.battingOrder,
        })),
        skipDuplicates: true,
      });
      const links = await tx.matchPlayer.findMany({
        where: { matchId: 'demo' },
        select: { playerId: true, battingOrder: true },
      });
      if (
        links.length !== DEMO_PLAYERS.length ||
        DEMO_PLAYERS.some((player) => !links.some((link) => link.playerId === player.id))
      )
        throw new Error('Demo match roster contains unexpected or missing player associations.');
      for (const player of DEMO_PLAYERS) {
        const link = links.find((item) => item.playerId === player.id);
        if (!link || link.battingOrder !== player.battingOrder)
          await tx.matchPlayer.update({
            where: { matchId_playerId: { matchId: 'demo', playerId: player.id } },
            data: { battingOrder: player.battingOrder },
          });
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

async function main() {
  await provisionAdmin();
  await initializeDemoMatch();
  console.log('Krikbuzz demo match and admin provisioning completed.');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Seed failed.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
