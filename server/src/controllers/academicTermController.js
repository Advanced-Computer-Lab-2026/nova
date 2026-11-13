import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';

const seasonValues = ['winter', 'spring', 'summer'];

const dateFields = [
  'startDate',
  'endDate',
  'teachingStartDate',
  'teachingEndDate',
  'advisingDeadline',
  'wholeScheduleSwapDeadline'
];

const allowedFields = ['academicYear', 'season', ...dateFields];

// Academic years use the same "2026/2027" format as the academic records and the seed data.
const ACADEMIC_YEAR_PATTERN = /^(\d{4})\/(\d{4})$/;

// Returns an error message, or null when the academic year is valid.
function validateAcademicYear(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    return 'academicYear must be a non-empty string.';
  }
  const match = ACADEMIC_YEAR_PATTERN.exec(value.trim());
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    return 'academicYear must look like 2026/2027 (two consecutive years).';
  }
  return null;
}

function parseDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function validateDateOrder(dates) {
  if (dates.startDate >= dates.endDate) {
    return 'Term end date must be after the start date.';
  }

  if (dates.teachingStartDate < dates.startDate || dates.teachingEndDate > dates.endDate) {
    return 'Teaching dates must fall within the term start and end dates.';
  }

  if (dates.teachingStartDate >= dates.teachingEndDate) {
    return 'Teaching end date must be after the teaching start date.';
  }

  if (dates.advisingDeadline < dates.startDate || dates.advisingDeadline > dates.endDate) {
    return 'Advising deadline must fall within the term start and end dates.';
  }

  if (
    dates.wholeScheduleSwapDeadline < dates.startDate ||
    dates.wholeScheduleSwapDeadline > dates.endDate
  ) {
    return 'Whole-schedule-swap deadline must fall within the term start and end dates.';
  }

  return null;
}

// Lists every academic term, newest first, so the Administrator can pick one instead of typing an ID.
export const listAcademicTerms = async (req, res, next) => {
  try {
    const terms = await AcademicTerm.find().sort({ startDate: -1 });
    return res.status(200).json({ status: 'success', data: terms });
  } catch (error) {
    return next(error);
  }
};

export const createAcademicTerm = async (req, res, next) => {
  try {
    const body = req.body;

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({
        status: 'error',
        message: 'Request body must be a valid object.'
      });
    }

    const unexpectedFields = Object.keys(body).filter((field) => !allowedFields.includes(field));
    if (unexpectedFields.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Unexpected fields in request body.',
        fields: unexpectedFields
      });
    }

    const { academicYear, season } = body;

    const academicYearError = validateAcademicYear(academicYear);
    if (academicYearError) {
      return res.status(400).json({
        status: 'error',
        message: academicYearError
      });
    }

    if (!seasonValues.includes(season)) {
      return res.status(400).json({
        status: 'error',
        message: `season must be one of: ${seasonValues.join(', ')}.`
      });
    }

    const parsedDates = {};
    for (const field of dateFields) {
      if (body[field] === undefined) {
        return res.status(400).json({
          status: 'error',
          message: `${field} is required.`
        });
      }

      const parsed = parseDate(body[field]);
      if (!parsed) {
        return res.status(400).json({
          status: 'error',
          message: `${field} must be a valid date.`
        });
      }
      parsedDates[field] = parsed;
    }

    const dateError = validateDateOrder(parsedDates);
    if (dateError) {
      return res.status(400).json({
        status: 'error',
        message: dateError
      });
    }

    const term = await AcademicTerm.create({
      academicYear: academicYear.trim(),
      season,
      ...parsedDates
    });

    return res.status(201).json({
      status: 'success',
      data: term
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        status: 'error',
        message: 'An academic term with this academic year and season already exists.'
      });
    }

    if (error.name === 'ValidationError') {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        errors: Object.values(error.errors).map((err) => err.message)
      });
    }

    return next(error);
  }
};

export const updateAcademicTerm = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid academic term ID.'
      });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({
        status: 'error',
        message: 'Request body must be a valid object.'
      });
    }

    const unexpectedFields = Object.keys(body).filter((field) => !allowedFields.includes(field));
    if (unexpectedFields.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Unexpected fields in request body.',
        fields: unexpectedFields
      });
    }

    const term = await AcademicTerm.findById(id);
    if (!term) {
      return res.status(404).json({
        status: 'error',
        message: 'Academic term not found.'
      });
    }

    if (body.academicYear !== undefined) {
      const academicYearError = validateAcademicYear(body.academicYear);
      if (academicYearError) {
        return res.status(400).json({
          status: 'error',
          message: academicYearError
        });
      }
      term.academicYear = body.academicYear.trim();
    }

    if (body.season !== undefined) {
      if (!seasonValues.includes(body.season)) {
        return res.status(400).json({
          status: 'error',
          message: `season must be one of: ${seasonValues.join(', ')}.`
        });
      }
      term.season = body.season;
    }

    for (const field of dateFields) {
      if (body[field] !== undefined) {
        const parsed = parseDate(body[field]);
        if (!parsed) {
          return res.status(400).json({
            status: 'error',
            message: `${field} must be a valid date.`
          });
        }
        term[field] = parsed;
      }
    }

    const effectiveDates = {};
    for (const field of dateFields) {
      effectiveDates[field] = term[field];
    }

    const dateError = validateDateOrder(effectiveDates);
    if (dateError) {
      return res.status(400).json({
        status: 'error',
        message: dateError
      });
    }

    await term.save();

    return res.status(200).json({
      status: 'success',
      data: term
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        status: 'error',
        message: 'An academic term with this academic year and season already exists.'
      });
    }

    if (error.name === 'ValidationError') {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        errors: Object.values(error.errors).map((err) => err.message)
      });
    }

    return next(error);
  }
};
