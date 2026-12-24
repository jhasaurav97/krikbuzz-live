import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';

import { getRequiredJwtSecret } from '../config.js';
import { AppError } from '../lib/errors.js';

function isUserRole(value: unknown): value is UserRole {
  return value === UserRole.ADMIN || value === UserRole.FAN;
}

export const authenticate: RequestHandler = (
  request: Request,
  _response: Response,
  next: NextFunction,
) => {
  const authorization = request.header('authorization');

  if (!authorization?.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'A bearer token is required.'));
    return;
  }

  const token = authorization.slice('Bearer '.length).trim();

  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'A bearer token is required.'));
    return;
  }

  try {
    const payload = jwt.verify(token, getRequiredJwtSecret());

    if (!isJwtPayload(payload) || typeof payload.sub !== 'string' || !isUserRole(payload.role)) {
      next(new AppError(401, 'INVALID_TOKEN', 'The bearer token is invalid.'));
      return;
    }

    request.auth = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      next(new AppError(401, 'TOKEN_EXPIRED', 'The bearer token has expired.'));
      return;
    }

    next(new AppError(401, 'INVALID_TOKEN', 'The bearer token is invalid.'));
  }
};

function isJwtPayload(
  payload: string | JwtPayload,
): payload is JwtPayload & { role: UserRole; email: string } {
  return (
    typeof payload !== 'string' && typeof payload.email === 'string' && isUserRole(payload.role)
  );
}

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    if (!roles.includes(request.auth.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to access this resource.'));
      return;
    }

    next();
  };
}
