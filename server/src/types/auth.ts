import type { UserRole } from '@prisma/client';

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: Date;
};

export type AuthenticatedUser = {
  id: string;
  email: string;
  role: UserRole;
};

export type AuthResult = {
  token: string;
  user: PublicUser;
};
