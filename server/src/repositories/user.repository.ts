import type { PrismaClient, User, UserRole } from '@prisma/client';

export type CreateUserData = {
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
};

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  create(data: CreateUserData): Promise<User>;
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly database: PrismaClient) {}

  findByEmail(email: string): Promise<User | null> {
    return this.database.user.findUnique({ where: { email } });
  }

  create(data: CreateUserData): Promise<User> {
    return this.database.user.create({ data });
  }
}
