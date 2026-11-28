import { Router } from 'express';
import { login, logout, me } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { wrap } from '../utils/asyncHandler.js';

export const authRouter = Router();

authRouter.post('/login', rateLimit({ scope: 'login', max: 12, windowMs: 15 * 60 * 1000 }), wrap(login));
authRouter.get('/me', requireAuth, wrap(me));
authRouter.post('/logout', wrap(logout));
