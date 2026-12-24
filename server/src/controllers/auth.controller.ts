import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthService } from '../services/auth.service.js';

const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((email) => email.toLowerCase()),
  password: z.string().min(8).max(72),
  name: z.string().trim().min(1).max(100),
});

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(72),
});

export class AuthController {
  constructor(private readonly auth: Pick<AuthService, 'signup' | 'login'>) {}

  signup = async (request: Request, response: Response): Promise<void> => {
    const input = signupSchema.parse(request.body);
    const result = await this.auth.signup(input);
    response.status(201).json(result);
  };

  login = async (request: Request, response: Response): Promise<void> => {
    const input = loginSchema.parse(request.body);
    const result = await this.auth.login(input);
    response.status(200).json(result);
  };
}
