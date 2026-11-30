import multer from 'multer';
import { MAX_UPLOAD_BYTES, UPLOAD_FIELD } from '../services/upload.js';

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 40, parts: 45 },
});

/** Parses the optional student photo/PDF. JSON requests pass through untouched. */
export const parseStudentUpload = parser.single(UPLOAD_FIELD);
