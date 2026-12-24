import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserRole, type User } from '@prisma/client';

import { environment, getRequiredJwtSecret } from '../config.js';
import { AppError, isPrismaUniqueConstraintError } from '../lib/errors.js';
import type { CreateUserData, UserRepository } from '../repositories/user.repository.js';
import type { AuthResult, PublicUser } from '../types/auth.js';

export type SignupInput = { email: string; password: string; name: string };
export type LoginInput = { email: string; password: string };

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async signup(input: SignupInput): Promise<AuthResult> {
    const existingUser = await this.users.findByEmail(input.email);

    if (existingUser) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_REGISTERED',
        'An account with this email already exists.',
      );
    }

    const userData: CreateUserData = {
      email: input.email,
      passwordHash: await bcrypt.hash(input.password, 12),
      name: input.name,
      role: UserRole.FAN,
    };

    try {
      const user = await this.users.create(userData);
      return this.toAuthResult(user);
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new AppError(
          409,
          'EMAIL_ALREADY_REGISTERED',
          'An account with this email already exists.',
        );
      }

      throw error;
    }
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.users.findByEmail(input.email);
    const validPassword = user ? await bcrypt.compare(input.password, user.passwordHash) : false;

    if (!user || !validPassword) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }

    return this.toAuthResult(user);
  }

  private toAuthResult(user: User): AuthResult {
    const token = jwt.sign({ email: user.email, role: user.role }, getRequiredJwtSecret(), {
      subject: user.id,
      expiresIn: environment.JWT_EXPIRES_IN_SECONDS,
    });

    return { token, user: toPublicUser(user) };
  }
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}
