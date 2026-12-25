import jwt from 'jsonwebtoken';
import request from 'supertest';
import { UserRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../app.js';
import { AppError } from '../lib/errors.js';

const testSecret = 'test-secret-that-is-at-least-32-characters-long';
process.env.JWT_SECRET = testSecret;

const authService = {
  signup: vi.fn().mockResolvedValue({
    token: 'signup-token',
    user: {
      id: 'user-1',
      email: 'fan@example.com',
      name: 'Fan One',
      role: UserRole.FAN,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  }),
  login: vi.fn().mockResolvedValue({
    token: 'login-token',
    user: {
      id: 'user-1',
      email: 'fan@example.com',
      name: 'Fan One',
      role: UserRole.FAN,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  }),
};

const matchService = {
  listMatches: vi.fn().mockResolvedValue([
    {
      id: 'demo',
      title: 'Krikbuzz Demo Match',
      status: 'LIVE',
      cycle: 1,
      startsAt: null,
      scoreboard: null,
    },
  ]),
  getBalls: vi.fn().mockResolvedValue({ balls: [] }),
  simulate: vi.fn().mockResolvedValue({ type: 'ball', seq: 1 }),
};

const app = createApp({ authService, matchService });

function tokenFor(role: UserRole, secret = testSecret, options: jwt.SignOptions = {}) {
  return jwt.sign({ email: `${role.toLowerCase()}@example.com`, role }, secret, {
    subject: `${role.toLowerCase()}-1`,
    ...options,
  });
}

describe('Phase 3 API', () => {
  it('keeps the health contract exact', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('accepts signup input and returns token plus public user', async () => {
    const response = await request(app).post('/api/auth/signup').send({
      email: 'fan@example.com',
      password: 'correct-horse-battery-staple',
      name: 'Fan One',
    });

    expect(response.status).toBe(201);
    expect(response.body).toHaveProperty('token');
    expect(response.body.user).not.toHaveProperty('passwordHash');
  });

  it('allows public read access to match listing', async () => {
    const response = await request(app).get('/api/matches');

    expect(response.status).toBe(200);
    expect(response.body[0]).not.toHaveProperty('simulationState');
    expect(response.body[0]).not.toHaveProperty('passwordHash');
  });

  it('allows public ball history access for a correctly mocked existing match', async () => {
    matchService.getBalls.mockResolvedValueOnce({ balls: [] });

    const response = await request(app).get('/api/matches/demo/balls?since=0');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ balls: [] });
    expect(matchService.getBalls).toHaveBeenCalledWith('demo', '0');
  });

  it('rejects simulation without a token', async () => {
    matchService.simulate.mockClear();
    const response = await request(app).post('/api/matches/demo/simulate');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(matchService.simulate).not.toHaveBeenCalled();
  });

  it('rejects an empty bearer token', async () => {
    matchService.simulate.mockClear();
    const response = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', 'Bearer ');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(matchService.simulate).not.toHaveBeenCalled();
  });

  it('rejects a malformed JWT', async () => {
    matchService.simulate.mockClear();
    const response = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', 'Bearer not-a-jwt');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_TOKEN');
    expect(matchService.simulate).not.toHaveBeenCalled();
  });

  it('rejects a token signed with a different secret', async () => {
    matchService.simulate.mockClear();
    const response = await request(app)
      .post('/api/matches/demo/simulate')
      .set(
        'Authorization',
        `Bearer ${tokenFor(UserRole.ADMIN, 'different-test-secret-that-is-long-enough')}`,
      );

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_TOKEN');
    expect(matchService.simulate).not.toHaveBeenCalled();
  });

  it('distinguishes an expired ADMIN token on the protected simulation endpoint', async () => {
    matchService.simulate.mockClear();
    const token = tokenFor(UserRole.ADMIN, testSecret, { expiresIn: -1 });

    const response = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_EXPIRED');
    expect(matchService.simulate).not.toHaveBeenCalled();
  });

  it('rejects a valid FAN token before simulation', async () => {
    matchService.simulate.mockClear();
    const response = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${tokenFor(UserRole.FAN)}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(matchService.simulate).not.toHaveBeenCalled();
  });

  it('allows a valid ADMIN token to execute the mocked simulation contract', async () => {
    matchService.simulate.mockClear();
    const response = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ type: 'ball', seq: 1 });
    expect(matchService.simulate).toHaveBeenCalledOnce();
  });

  it('uses centralized error handling for invalid credentials', async () => {
    authService.login.mockRejectedValueOnce(
      new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.'),
    );

    const response = await request(app).post('/api/auth/login').send({
      email: 'fan@example.com',
      password: 'wrong-password',
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' },
    });
  });
});
