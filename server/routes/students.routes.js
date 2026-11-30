import { Router } from 'express';
import {
  createStudent,
  deleteStudent,
  deleteStudentUpload,
  downloadStudentUpload,
  getStudent,
  getStudentOptions,
  getStudentStats,
  getStudentUploadInfo,
  listStudents,
  updateStudent,
  uploadStudentFile,
} from '../controllers/students.controller.js';
import { parseStudentUpload } from '../middleware/upload.js';
import { requireAuth } from '../middleware/auth.js';
import { wrap } from '../utils/asyncHandler.js';

export const studentsRouter = Router();

// Every route below is authenticated. Ownership and permissions are enforced
// again inside the controller (never trusted from the request body).
studentsRouter.use(requireAuth);
studentsRouter.get('/options', wrap(getStudentOptions));
studentsRouter.get('/stats', wrap(getStudentStats));
studentsRouter.get('/', wrap(listStudents));
studentsRouter.get('/:id/upload/info', wrap(getStudentUploadInfo));
studentsRouter.get('/:id/upload', wrap(downloadStudentUpload));
studentsRouter.post('/:id/upload', parseStudentUpload, wrap(uploadStudentFile));
studentsRouter.delete('/:id/upload', wrap(deleteStudentUpload));
studentsRouter.get('/:id', wrap(getStudent));
studentsRouter.post('/', parseStudentUpload, wrap(createStudent));
studentsRouter.put('/:id', parseStudentUpload, wrap(updateStudent));
studentsRouter.delete('/:id', wrap(deleteStudent));
