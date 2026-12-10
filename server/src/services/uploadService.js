import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';

// Uploaded files live outside the web root (server/uploads/<folder>) and are only ever sent by
// endpoints that first check who may see them. Files get random names; the original name is kept
// in the database for display and downloads.
const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const UPLOAD_ROOT = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.join(SERVER_ROOT, 'uploads');

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
export const DOCUMENT_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv'
];

const STORED_NAME = /^[a-f0-9-]{36}(\.[a-z0-9]{1,8})?$/;
const folderPath = (folder) => path.join(UPLOAD_ROOT, folder);

function storageFor(folder) {
  return multer.diskStorage({
    destination(req, file, done) {
      fs.mkdir(folderPath(folder), { recursive: true }, (error) => done(error, folderPath(folder)));
    },
    filename(req, file, done) {
      const extension = path.extname(file.originalname || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 9);
      done(null, `${crypto.randomUUID()}${extension}`);
    }
  });
}

// Express middleware: accepts `field` (one file, or up to maxFiles), rejects other types/sizes
// with a 400 and a readable message instead of the default multer error.
export function acceptUploads({ folder, field, maxFiles = 1, maxSizeMb = 5, types = IMAGE_TYPES, typeLabel = 'a JPG, PNG, GIF or WebP image' }) {
  const upload = multer({
    storage: storageFor(folder),
    limits: { fileSize: maxSizeMb * 1024 * 1024, files: maxFiles },
    fileFilter(req, file, done) {
      if (types.includes(file.mimetype)) return done(null, true);
      const error = new Error(`"${file.originalname}" is not allowed. Upload ${typeLabel}.`);
      error.statusCode = 400;
      return done(error);
    }
  });
  const handler = maxFiles === 1 ? upload.single(field) : upload.array(field, maxFiles);
  return (req, res, next) => handler(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? `Each file must be ${maxSizeMb} MB or smaller.`
        : error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE'
          ? `Attach at most ${maxFiles} file${maxFiles === 1 ? '' : 's'} in the "${field}" field.`
          : error.message;
      return res.status(400).json({ message });
    }
    return res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : 'The upload failed.' });
  });
}

export function storedFileInfo(file) {
  return {
    storedName: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size
  };
}

export async function removeStoredFile(folder, storedName) {
  if (!storedName || !STORED_NAME.test(storedName)) return;
  try { await fs.promises.unlink(path.join(folderPath(folder), storedName)); }
  catch (error) { if (error.code !== 'ENOENT') console.error('Could not remove an uploaded file:', error.message); }
}

// Removes the files of a request that failed validation after multer already saved them.
export async function discardRequestFiles(folder, req) {
  const files = req.files ?? (req.file ? [req.file] : []);
  await Promise.all(files.map((file) => removeStoredFile(folder, file.filename)));
}

export function sendStoredFile(res, folder, file, { download = false } = {}) {
  if (!file?.storedName || !STORED_NAME.test(file.storedName)) return res.status(404).json({ message: 'The file was not found.' });
  const filePath = path.join(folderPath(folder), file.storedName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ message: 'The file was not found.' });
  res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  const inline = !download && IMAGE_TYPES.concat('application/pdf').includes(file.mimeType);
  const safeName = String(file.originalName || 'file').replace(/["\r\n\\]/g, '_');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.originalName || 'file')}`);
  return res.sendFile(filePath);
}
