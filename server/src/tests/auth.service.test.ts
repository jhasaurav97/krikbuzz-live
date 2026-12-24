import jwt from 'jsonwebtoken';
import { UserRole, type User } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { AuthService } from '../services/auth.service.js';
import type { UserRepository } from '../repositories/user.repository.js';

const testSecret = 'test-secret-that-is-at-least-32-characters-long';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'fan@example.com',
    passwordHash: 'hashed-password',
    name: 'Fan One',
    role: UserRole.FAN,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('AuthService', () => {
  it('assigns the fan role on signup and never returns a password hash', async () => {
    process.env.JWT_SECRET = testSecret;
    const userRepository: UserRepository = {
      findByEmail: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async (data) => makeUser(data)),
    };

    const result = await new AuthService(userRepository).signup({
      email: 'fan@example.com',
      password: 'correct-horse-battery-staple',
      name: 'Fan One',
    });

    expect(result.user.role).toBe(UserRole.FAN);
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(jwt.verify(result.token, testSecret)).toMatchObject({
      sub: result.user.id,
      role: 'FAN',
    });
  });

  it('rejects a duplicate email', async () => {
    const userRepository: UserRepository = {
      findByEmail: vi.fn().mockResolvedValue(makeUser()),
      create: vi.fn(),
    };

    await expect(
      new AuthService(userRepository).signup({
        email: 'fan@example.com',
        password: 'correct-horse-battery-staple',
        name: 'Fan One',
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'EMAIL_ALREADY_REGISTERED' });
  });

  it('rejects invalid credentials without revealing which value failed', async () => {
    const userRepository: UserRepository = {
      findByEmail: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    };

    await expect(
      new AuthService(userRepository).login({ email: 'fan@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });
  });
});
