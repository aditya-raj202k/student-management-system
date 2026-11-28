import { Router } from 'express';
import {
  deleteMessage,
  getSettings,
  getStats,
  listMessages,
  readMessage,
  updateSettings,
} from '../controllers/admin.controller.js';
import { requireAdmin } from '../middleware/auth.js';
import { wrap } from '../utils/asyncHandler.js';

export const adminRouter = Router();

adminRouter.use(requireAdmin);
adminRouter.get('/stats', wrap(getStats));
adminRouter.get('/settings', wrap(getSettings));
adminRouter.put('/settings', wrap(updateSettings));
adminRouter.get('/messages', wrap(listMessages));
adminRouter.post('/messages/:id/read', wrap(readMessage));
adminRouter.delete('/messages/:id', wrap(deleteMessage));
