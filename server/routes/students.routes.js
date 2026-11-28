import { Router } from 'express';
import {
  createStudent,
  deleteStudent,
  getStudent,
  getStudentOptions,
  getStudentStats,
  listStudents,
  updateStudent,
} from '../controllers/students.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { wrap } from '../utils/asyncHandler.js';

export const studentsRouter = Router();

// Every route below is authenticated. Ownership and permissions are enforced
// again inside the controller (never trusted from the request body).
studentsRouter.use(requireAuth);
studentsRouter.get('/options', wrap(getStudentOptions));
studentsRouter.get('/stats', wrap(getStudentStats));
studentsRouter.get('/', wrap(listStudents));
studentsRouter.get('/:id', wrap(getStudent));
studentsRouter.post('/', wrap(createStudent));
studentsRouter.put('/:id', wrap(updateStudent));
studentsRouter.delete('/:id', wrap(deleteStudent));
