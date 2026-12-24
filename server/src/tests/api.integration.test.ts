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
  listMatches: vi
    .fn()
    .mockResolvedValue([
      { id: 'demo', title: 'Krikbuzz Demo Match', status: 'UPCOMING', cycle: 1, startsAt: null },
    ]),
};

const app = createApp({ authService, matchService });

describe('Phase 2 API', () => {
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

  it('requires a bearer token for match listing', async () => {
    const response = await request(app).get('/api/matches');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('lists matches for an authenticated user', async () => {
    const token = jwt.sign({ email: 'fan@example.com', role: UserRole.FAN }, testSecret, {
      subject: 'user-1',
    });

    const response = await request(app).get('/api/matches').set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      { id: 'demo', title: 'Krikbuzz Demo Match', status: 'UPCOMING', cycle: 1, startsAt: null },
    ]);
  });

  it('distinguishes expired tokens', async () => {
    const token = jwt.sign({ email: 'fan@example.com', role: UserRole.FAN }, testSecret, {
      subject: 'user-1',
      expiresIn: -1,
    });

    const response = await request(app).get('/api/matches').set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_EXPIRED');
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
