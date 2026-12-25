import { UserRole } from '@prisma/client';

export function assertAdminAccountRole(role: UserRole | null): void {
  if (role === UserRole.FAN)
    throw new Error('The configured admin email already belongs to a FAN account.');
}
