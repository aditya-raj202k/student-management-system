import { Router } from 'express';
import {
  createTeacher,
  deleteTeacher,
  getTeacher,
  listTeachers,
  resetTeacherCode,
  revealTeacherCode,
  setTeacherActive,
  updateTeacher,
} from '../controllers/teachers.controller.js';
import { requireAdmin } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { wrap } from '../utils/asyncHandler.js';

export const teachersRouter = Router();

teachersRouter.use(requireAdmin);
teachersRouter.get('/', wrap(listTeachers));
teachersRouter.get('/:id', wrap(getTeacher));
teachersRouter.post('/', wrap(createTeacher));
teachersRouter.put('/:id', wrap(updateTeacher));
teachersRouter.delete('/:id', wrap(deleteTeacher));
teachersRouter.post(
  '/:id/code/reset',
  rateLimit({ scope: 'code-reset', max: 20, windowMs: 60 * 60 * 1000 }),
  wrap(resetTeacherCode),
);
teachersRouter.get('/:id/code', wrap(revealTeacherCode));
teachersRouter.post('/:id/activate', wrap(setTeacherActive(true)));
teachersRouter.post('/:id/deactivate', wrap(setTeacherActive(false)));
