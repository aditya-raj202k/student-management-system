import { Router } from 'express';
import { getConfig, getPublicStudents, postContact } from '../controllers/public.controller.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { wrap } from '../utils/asyncHandler.js';

export const publicRouter = Router();

publicRouter.get('/config', wrap(getConfig));
publicRouter.get('/students', wrap(getPublicStudents));
publicRouter.post('/contact', rateLimit({ scope: 'contact', max: 8, windowMs: 60 * 60 * 1000 }), wrap(postContact));
