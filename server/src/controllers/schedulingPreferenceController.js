import AcademicTerm from '../models/AcademicTerm.js';
import SchedulingPreference from '../models/SchedulingPreference.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import User from '../models/User.js';

export const PREFERENCE_DAYS = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday'];
const DAY_KINDS = ['preferred_day', 'avoided_day', 'day_off'];
const TIME_KINDS = ['preferred_time', 'avoided_time'];
const GROUP_KINDS = ['preferred_group'];
const MAX_PREFERENCES = 20;
const MAX_NOTE_LENGTH = 1000;
const TIME_RANGE_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

class ValidationError extends Error {}

// The term students are currently advising for: the next term whose advising deadline has not passed.
// When every deadline has passed, fall back to the most recent term so its preferences can still be viewed.
async function getAdvisingTerm() {
  const openTerm = await AcademicTerm.findOne({ advisingDeadline: { $gte: new Date() } })
    .sort({ advisingDeadline: 1 })
    .lean();

  if (openTerm) {
    return { term: openTerm, isOpen: true };
  }

  const latestTerm = await AcademicTerm.findOne().sort({ startDate: -1 }).lean();
  return { term: latestTerm, isOpen: false };
}

function formatTerm(term) {
  return term
    ? { id: term._id, academicYear: term.academicYear, season: term.season, advisingDeadline: term.advisingDeadline }
    : null;
}

function formatPreferences(record) {
  if (!record) {
    return { submitted: false, preferences: [], note: '', updatedAt: null };
  }

  return {
    submitted: true,
    preferences: [...record.preferences]
      .sort((a, b) => a.priority - b.priority)
      .map(({ kind, value, priority }) => ({ kind, value, priority })),
    note: record.note || '',
    updatedAt: record.updatedAt
  };
}

function normalizeValue(kind, rawValue) {
  const value = typeof rawValue === 'string' ? rawValue.trim().toLowerCase() : '';

  if (DAY_KINDS.includes(kind)) {
    if (!PREFERENCE_DAYS.includes(value)) {
      throw new ValidationError(`Day must be one of: ${PREFERENCE_DAYS.join(', ')}.`);
    }
    return value;
  }

  if (TIME_KINDS.includes(kind)) {
    const compact = value.replace(/\s/g, '');
    if (!TIME_RANGE_PATTERN.test(compact)) {
      throw new ValidationError('Time ranges must use the HH:MM-HH:MM format, for example 08:30-11:45.');
    }
    const [start, end] = compact.split('-');
    if (start >= end) {
      throw new ValidationError('A time range must end after it starts.');
    }
    return compact;
  }

  if (!value || value.length > 20) {
    throw new ValidationError('Preferred group must be between 1 and 20 characters.');
  }
  return value.toUpperCase();
}

// Validates the submitted list and renumbers priorities 1..n in the order the student ranked them.
function parsePreferences(body) {
  const { preferences, note } = body || {};

  if (!Array.isArray(preferences)) {
    throw new ValidationError('Preferences must be a list.');
  }

  if (preferences.length > MAX_PREFERENCES) {
    throw new ValidationError(`You can submit at most ${MAX_PREFERENCES} preferences.`);
  }

  if (note != null && typeof note !== 'string') {
    throw new ValidationError('Note must be text.');
  }

  if (note && note.trim().length > MAX_NOTE_LENGTH) {
    throw new ValidationError(`Note must be at most ${MAX_NOTE_LENGTH} characters.`);
  }

  const parsed = preferences.map((item, index) => {
    const kind = item?.kind;
    if (![...DAY_KINDS, ...TIME_KINDS, ...GROUP_KINDS].includes(kind)) {
      throw new ValidationError(`Preference ${index + 1} has an unknown type.`);
    }

    const priority = Number(item.priority ?? index + 1);
    if (!Number.isInteger(priority) || priority < 1) {
      throw new ValidationError(`Preference ${index + 1} must have a positive whole-number priority.`);
    }

    return { kind, value: normalizeValue(kind, item.value), priority };
  });

  const seen = new Set();
  for (const { kind, value } of parsed) {
    const key = `${kind}:${value}`;
    if (seen.has(key)) {
      throw new ValidationError('The same preference was added more than once.');
    }
    seen.add(key);
  }

  const days = kind => new Set(parsed.filter(item => item.kind === kind).map(item => item.value));
  const preferredDays = days('preferred_day');
  for (const day of [...days('avoided_day'), ...days('day_off')]) {
    if (preferredDays.has(day)) {
      throw new ValidationError(`${day[0].toUpperCase()}${day.slice(1)} cannot be both preferred and avoided.`);
    }
  }

  // A preferred time range must not overlap an avoided one (HH:MM text compares in time order).
  const ranges = kind => parsed.filter(item => item.kind === kind).map(item => item.value.split('-'));
  for (const [preferredStart, preferredEnd] of ranges('preferred_time')) {
    for (const [avoidedStart, avoidedEnd] of ranges('avoided_time')) {
      if (preferredStart < avoidedEnd && avoidedStart < preferredEnd) {
        throw new ValidationError(
          `Preferred time ${preferredStart}-${preferredEnd} overlaps avoided time ${avoidedStart}-${avoidedEnd}.`
        );
      }
    }
  }

  return {
    preferences: parsed
      .sort((a, b) => a.priority - b.priority)
      .map((item, index) => ({ ...item, priority: index + 1 })),
    note: note ? note.trim() : ''
  };
}

// Req 57: the logged-in advising student's preferences for the current advising term.
export async function getMyPreferences(req, res, next) {
  try {
    const { term, isOpen } = await getAdvisingTerm();
    const record = term
      ? await SchedulingPreference.findOne({ student: req.user._id, term: term._id }).lean()
      : null;

    return res.status(200).json({
      term: formatTerm(term),
      canEdit: isOpen,
      ...formatPreferences(record)
    });
  } catch (error) {
    return next(error);
  }
}

// Req 57: submit or update preferences before the advising deadline.
export async function saveMyPreferences(req, res, next) {
  try {
    const { term, isOpen } = await getAdvisingTerm();

    if (!term) {
      return res.status(404).json({ message: 'No academic term is available for advising yet.' });
    }

    if (!isOpen) {
      return res.status(403).json({ message: 'The advising deadline has passed. Preferences can no longer be changed.' });
    }

    const { preferences, note } = parsePreferences(req.body);

    const record = await SchedulingPreference.findOneAndUpdate(
      { student: req.user._id, term: term._id },
      { $set: { preferences, note } },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    ).lean();

    return res.status(200).json({
      message: 'Your scheduling preferences were saved.',
      term: formatTerm(term),
      canEdit: true,
      ...formatPreferences(record)
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return res.status(400).json({ message: error.message });
    }
    return next(error);
  }
}

// Req 58: an Advisor or Coordinator views a student's latest submitted preferences.
export async function getStudentPreferences(req, res, next) {
  try {
    const query = advisingStudentQuery(req.params.studentId);

    if (!query) {
      return res.status(400).json({ message: 'Invalid student identifier.' });
    }

    const student = await User.findOne(query).select('fullName email student.studentId').lean();

    if (!student) {
      return res.status(404).json({ message: 'Advising student was not found.' });
    }

    const record = await SchedulingPreference.findOne({ student: student._id })
      .sort({ updatedAt: -1 })
      .populate('term', 'academicYear season advisingDeadline')
      .lean();

    return res.status(200).json({
      student: {
        id: student._id,
        studentId: student.student?.studentId,
        fullName: student.fullName,
        email: student.email
      },
      term: formatTerm(record?.term),
      ...formatPreferences(record)
    });
  } catch (error) {
    return next(error);
  }
}
