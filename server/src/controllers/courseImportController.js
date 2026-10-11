import mongoose from 'mongoose';
import { parse } from 'csv-parse/sync';
import Course from '../models/Course.js';

const expectedHeaders = [
  'courseCode',
  'name',
  'creditHours',
  'courseType',
  'facultyOrMajor',
  'recommendedSemester',
  'offeringSeasons',
  'prerequisites'
];

const allowedCourseTypes = new Set(['core', 'elective', 'huma']);
const allowedSeasons = new Set(['winter', 'spring', 'summer']);
const allowedMajors = new Set(['CSEN', 'DMET']);
const codeKey = (value) => String(value).replace(/\s+/g, '').toUpperCase();
const normalizeMajor = (value) => {
  const major = String(value).trim().toUpperCase();
  return major === 'CS' || major === 'MET' ? 'CSEN' : major;
};

const splitValues = (value, normalize = (item) => item) =>
  value.split('|').map((item) => normalize(item.trim()));

const addError = (errors, message) => errors.push(message);

export const importCoursesCsv = async (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({
      status: 'error',
      message: 'Upload a CSV file in the "file" field.'
    });
  }

  let records;
  try {
    records = parse(req.file.buffer.toString('utf8'), {
      bom: true,
      skip_empty_lines: true,
      info: true
    });
  } catch (error) {
    return res.status(400).json({
      status: 'error',
      message: 'CSV parsing failed.',
      errors: [{ row: error.lines ?? 1, errors: [error.message] }]
    });
  }

  if (records.length < 2) {
    return res.status(400).json({
      status: 'error',
      message: 'The CSV must contain a header and at least one course row.'
    });
  }

  const headers = records[0].record.map((header) => String(header).trim());
  const headerErrors = [];
  const missingHeaders = expectedHeaders.filter((header) => !headers.includes(header));
  const unexpectedHeaders = headers.filter((header) => !expectedHeaders.includes(header));

  if (missingHeaders.length) headerErrors.push(`Missing required columns: ${missingHeaders.join(', ')}.`);
  if (unexpectedHeaders.length) headerErrors.push(`Unexpected columns: ${unexpectedHeaders.join(', ')}.`);
  if (new Set(headers).size !== headers.length) headerErrors.push('Duplicate column names are not allowed.');
  if (headerErrors.length) {
    return res.status(400).json({
      status: 'error',
      message: 'CSV header validation failed.',
      errors: [{ row: 1, errors: headerErrors }]
    });
  }

  const headerIndexes = new Map(headers.map((header, index) => [header, index]));
  const rows = [];
  const errorsByRow = [];
  const rowCodes = new Map();

  for (const { record, info } of records.slice(1)) {
    const rowErrors = [];
    if (record.length !== headers.length) {
      rowErrors.push(`Expected ${headers.length} columns but found ${record.length}.`);
    }

    const get = (header) => String(record[headerIndexes.get(header)] ?? '').trim();
    const code = get('courseCode').replace(/\s+/g, '');
    const name = get('name');
    const type = get('courseType').toLowerCase();
    const facultyOrMajor = [...new Set(splitValues(get('facultyOrMajor'), normalizeMajor))];
    const seasonText = get('offeringSeasons');
    const offeringSeasons = splitValues(seasonText, (item) => item.toLowerCase());
    const prerequisiteText = get('prerequisites');
    const prerequisites = prerequisiteText
      ? splitValues(prerequisiteText, (item) => item.replace(/\s+/g, ''))
      : [];
    const creditHoursText = get('creditHours');
    const semesterText = get('recommendedSemester');
    const creditHours = Number(creditHoursText);
    const recommendedSemester = Number(semesterText);

    if (!code) addError(rowErrors, 'courseCode is required.');
    if (!name) addError(rowErrors, 'name is required.');
    if (!creditHoursText || !Number.isInteger(creditHours) || creditHours < 0) {
      addError(rowErrors, 'creditHours must be a whole number greater than or equal to 0.');
    }
    if (!allowedCourseTypes.has(type)) {
      addError(rowErrors, 'courseType must be core, elective, or huma.');
    }
    if (!facultyOrMajor.length || facultyOrMajor.some((item) => !item)) {
      addError(rowErrors, 'facultyOrMajor must contain one or more non-empty values separated by |.');
    }
    if (facultyOrMajor.some((major) => !allowedMajors.has(major))) {
      addError(rowErrors, 'facultyOrMajor values must be CSEN or DMET.');
    }
    if (!semesterText || !Number.isInteger(recommendedSemester) || recommendedSemester < 1 || recommendedSemester > 10) {
      addError(rowErrors, 'recommendedSemester must be an integer from 1 to 10.');
    }
    if (!seasonText || !offeringSeasons.length || offeringSeasons.some((season) => !allowedSeasons.has(season))) {
      addError(rowErrors, 'offeringSeasons must contain winter, spring, and/or summer, separated by |.');
    }
    if (new Set(offeringSeasons).size !== offeringSeasons.length) {
      addError(rowErrors, 'offeringSeasons contains duplicate values.');
    }
    if (prerequisites.some((item) => !item) || new Set(prerequisites.map(codeKey)).size !== prerequisites.length) {
      addError(rowErrors, 'prerequisites must contain unique, non-empty course codes separated by |.');
    }

    const row = {
      line: info.lines,
      code,
      data: {
        code,
        name,
        creditHours,
        courseType: type,
        facultyOrMajor,
        recommendedSemester,
        offeringSeasons,
        prerequisiteCodes: prerequisites
      }
    };

    if (code) {
      const key = codeKey(code);
      if (rowCodes.has(key)) {
        addError(rowErrors, `Duplicate courseCode "${code}" also appears on row ${rowCodes.get(key)}.`);
      } else {
        rowCodes.set(key, info.lines);
      }
    }

    if (rowErrors.length) errorsByRow.push({ row: info.lines, errors: rowErrors });
    rows.push(row);
  }

  const allCodes = new Set(rows.map((row) => codeKey(row.code)).filter(Boolean));
  const prerequisiteCodes = new Set(rows.flatMap((row) => row.data.prerequisiteCodes.map(codeKey)));
  let knownCourses;

  try {
    const requestedCodes = new Set([...allCodes, ...prerequisiteCodes]);
    knownCourses = (await Course.find({}).select('_id code'))
      .filter((course) => requestedCodes.has(codeKey(course.code)));
  } catch (error) {
    return next(error);
  }

  const idsByCode = new Map(knownCourses.map((course) => [codeKey(course.code), course._id]));
  for (const row of rows) {
    const key = codeKey(row.code);
    if (row.code && !idsByCode.has(key)) {
      idsByCode.set(key, new mongoose.Types.ObjectId());
    }
  }

  for (const row of rows) {
    for (const prerequisiteCode of row.data.prerequisiteCodes) {
      if (!idsByCode.has(codeKey(prerequisiteCode))) {
        const rowError = errorsByRow.find((item) => item.row === row.line);
        const message = `Prerequisite course code "${prerequisiteCode}" does not exist in the catalogue or this CSV.`;
        if (rowError) rowError.errors.push(message);
        else errorsByRow.push({ row: row.line, errors: [message] });
      }
    }

    row.data.prerequisites = row.data.prerequisiteCodes
      .map((code) => idsByCode.get(codeKey(code)))
      .filter(Boolean);
    delete row.data.prerequisiteCodes;

    if (!errorsByRow.some((item) => item.row === row.line)) {
      try {
        await new Course({ _id: idsByCode.get(codeKey(row.code)), ...row.data }).validate();
      } catch (error) {
        const validationErrors = error.name === 'ValidationError'
          ? Object.values(error.errors).map((item) => item.message)
          : [error.message];
        errorsByRow.push({ row: row.line, errors: validationErrors });
      }
    }
  }

  if (errorsByRow.length) {
    return res.status(400).json({
      status: 'error',
      message: 'No courses were imported. Fix the row errors and upload the CSV again.',
      errors: errorsByRow
    });
  }

  const existingIds = new Map(knownCourses.map((course) => [codeKey(course.code), course._id]));
  const operations = rows.map(({ code, data }) => {
    const existingId = existingIds.get(codeKey(code));
    if (existingId) {
      return { updateOne: { filter: { _id: existingId }, update: { $set: data } } };
    }
    return { insertOne: { document: { _id: idsByCode.get(codeKey(code)), ...data } } };
  });

  let session;
  try {
    session = await mongoose.startSession();
    session.startTransaction();

    const result = await Course.bulkWrite(operations, { session, ordered: true });
    await session.commitTransaction();
    const updatedCount = rows.filter(({ code }) => existingIds.has(codeKey(code))).length;

    return res.status(200).json({
      status: 'success',
      message: 'Courses imported successfully.',
      data: {
        created: result.insertedCount,
        updated: updatedCount,
        total: rows.length
      }
    });
  } catch (error) {
    if (session?.inTransaction()) await session.abortTransaction();
    if (error.code === 11000) {
      return res.status(409).json({
        status: 'error',
        message: 'A course code was added concurrently. Upload the CSV again.'
      });
    }
    return next(error);
  } finally {
    if (session) await session.endSession();
  }
};
