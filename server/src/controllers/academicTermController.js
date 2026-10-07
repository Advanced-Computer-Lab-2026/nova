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

    if (typeof academicYear !== 'string' || academicYear.trim() === '') {
      return res.status(400).json({
        status: 'error',
        message: 'academicYear must be a non-empty string.'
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
