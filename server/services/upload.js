import { badRequest } from '../utils/errors.js';

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
export const UPLOAD_FIELD = 'photo_file';

const beginsWith = (buffer, signature) =>
  buffer.length >= signature.length &&
  buffer.subarray(0, signature.length).equals(signature);

/** Detects the real file type from magic bytes; the browser's MIME hint is not trusted. */
function detectContentType(buffer) {
  if (beginsWith(buffer, Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (beginsWith(buffer, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) return 'image/webp';
  if (beginsWith(buffer, Buffer.from('GIF87a')) || beginsWith(buffer, Buffer.from('GIF89a'))) {
    return 'image/gif';
  }
  if (beginsWith(buffer, Buffer.from('%PDF-'))) return 'application/pdf';
  return null;
}

const extensionFor = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

function safeFileName(originalName, contentType) {
  const base = String(originalName || 'student-upload')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 100);
  return base || `student-upload${extensionFor[contentType] || ''}`;
}

/**
 * Validates a multer memory file and returns a storage-neutral upload object.
 * Returns null when no file was submitted, so callers can handle optional uploads.
 */
export function validateStudentUpload(file) {
  if (!file || file.fieldname !== UPLOAD_FIELD) return null;
  if (!Buffer.isBuffer(file.buffer) || file.size === 0) {
    throw badRequest('Choose an image or PDF file to upload.', 'upload_invalid', {
      [UPLOAD_FIELD]: 'Choose an image or PDF file.',
    });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw badRequest('The upload must be 2 MB or smaller.', 'upload_invalid', {
      [UPLOAD_FIELD]: 'The upload must be 2 MB or smaller.',
    });
  }
  const contentType = detectContentType(file.buffer);
  if (!contentType) {
    throw badRequest('Only JPG, PNG, WebP, GIF and PDF files are allowed.', 'upload_invalid', {
      [UPLOAD_FIELD]: 'Only JPG, PNG, WebP, GIF and PDF files are allowed.',
    });
  }
  return {
    fileName: safeFileName(file.originalname, contentType),
    contentType,
    size: file.size,
    data: file.buffer,
  };
}

export function uploadMetadata(upload) {
  if (!upload) return { has_upload: false, file_name: null, content_type: null, size: 0 };
  return {
    has_upload: true,
    file_name: upload.fileName || upload.file_name || null,
    content_type: upload.contentType || upload.content_type || null,
    size: Number(upload.size || 0),
  };
}
