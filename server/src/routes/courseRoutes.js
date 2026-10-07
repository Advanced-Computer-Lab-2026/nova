import express from 'express';
import {
  createCourse,
  getCourses,
  getCourseById,
  updateCourse,
  deleteCourse
} from '../controllers/courseController.js';
import requireAdministrator from '../middleware/requireAdministrator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import multer from 'multer';
import { importCoursesCsv } from '../controllers/courseImportController.js';

const router = express.Router();
const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }
}).single('file');

const handleCsvUpload = (req, res, next) => {
  uploadCsv(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        status: 'error',
        message: error.code === 'LIMIT_FILE_SIZE'
          ? 'CSV file must be 5 MB or smaller.'
          : 'Unable to read the uploaded CSV file.'
      });
    }
    return next();
  });
};

router.post('/import', requireAuthenticated, requireAdministrator, handleCsvUpload, importCoursesCsv);
router.get('/', requireAuthenticated, requireAdministrator, getCourses);
router.get('/:id', requireAuthenticated, requireAdministrator, getCourseById);
router.patch('/:id', requireAuthenticated, requireAdministrator, updateCourse);
router.delete('/:id', requireAuthenticated, requireAdministrator, deleteCourse);
router.post('/', requireAuthenticated, requireAdministrator, createCourse);

export default router;
