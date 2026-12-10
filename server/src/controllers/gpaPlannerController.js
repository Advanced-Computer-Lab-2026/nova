import mongoose from 'mongoose';
import GpaScenario from '../models/GpaScenario.js';
import { GRADE_SCALE, plannerStartingPoint, project, validGrade, validTarget } from '../services/gpaPlannerService.js';

const isId = (value) => mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === String(value);
const MAX_SCENARIOS = 10;

// Keeps only grades for current courses, in the { courseId: "B+" } form.
function cleanGrades(input, start) {
  const grades = {};
  const errors = [];
  if (input && typeof input === 'object') {
    Object.entries(input).forEach(([courseId, grade]) => {
      if (grade === '' || grade === null || grade === undefined) return;
      if (!start.courses.some((course) => String(course.id) === courseId)) return;
      if (!validGrade(grade)) errors.push(`"${grade}" is not a grade on the university scale.`);
      else grades[courseId] = String(grade).trim().toUpperCase();
    });
  }
  return { grades, errors };
}

function parseTarget(value) {
  if (value === undefined || value === null || value === '') return { target: undefined };
  const target = Number(value);
  if (!validTarget(target)) return { error: 'Enter a target GPA between 0.7 and 5.0 (lower is better).' };
  return { target };
}

function shapeScenario(scenario, start) {
  const grades = Object.fromEntries(scenario.grades.map((entry) => [String(entry.course), entry.grade]));
  return { id: scenario._id, name: scenario.name, target: scenario.target ?? null, grades, updatedAt: scenario.updatedAt, projection: project(start, { target: scenario.target, grades }) };
}

// 5.1 The starting point, the grade scale and the saved scenarios.
export async function getPlanner(req, res) {
  const start = await plannerStartingPoint(req.user);
  const scenarios = await GpaScenario.find({ student: req.user._id }).sort({ createdAt: 1 }).lean();
  return res.json({
    gradeScale: GRADE_SCALE,
    scale: { best: 0.7, worst: 5.0, lowerIsBetter: true, lowestPassing: 'D' },
    current: { cumulativeGpa: start.cumulativeGpa, countedHours: start.countedHours },
    courses: start.courses,
    scenarios: scenarios.map((scenario) => shapeScenario(scenario, start))
  });
}

// 5.2-5.4 / 5.6 Projection for a target and expected grades (nothing is saved).
export async function projectGrades(req, res) {
  const { target, error } = parseTarget(req.body?.target);
  if (error) return res.status(400).json({ message: error, fields: { target: error } });
  const start = await plannerStartingPoint(req.user);
  const { grades, errors } = cleanGrades(req.body?.grades, start);
  if (errors.length) return res.status(400).json({ message: errors[0] });
  return res.json({ projection: project(start, { target, grades }) });
}

// 5.5 Save, rename/update and delete scenarios to compare them.
export async function saveScenario(req, res) {
  const name = String(req.body?.name ?? '').trim();
  if (!name) return res.status(400).json({ message: 'Name the scenario.', fields: { name: 'Name the scenario.' } });
  if (name.length > 60) return res.status(400).json({ message: 'Keep the name under 60 characters.' });
  const { target, error } = parseTarget(req.body?.target);
  if (error) return res.status(400).json({ message: error, fields: { target: error } });
  const start = await plannerStartingPoint(req.user);
  const { grades, errors } = cleanGrades(req.body?.grades, start);
  if (errors.length) return res.status(400).json({ message: errors[0] });
  if (Object.keys(grades).length === 0) return res.status(400).json({ message: 'Enter at least one expected grade before saving.' });
  const fields = { name, grades: Object.entries(grades).map(([course, grade]) => ({ course, grade })) };
  if (target !== undefined) fields.target = target;

  let scenario;
  if (req.params.id) {
    if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid scenario id.' });
    scenario = await GpaScenario.findOneAndUpdate({ _id: req.params.id, student: req.user._id }, { $set: fields, ...(target === undefined ? { $unset: { target: 1 } } : {}) }, { returnDocument: 'after' });
    if (!scenario) return res.status(404).json({ message: 'Scenario not found.' });
  } else {
    if (await GpaScenario.countDocuments({ student: req.user._id }) >= MAX_SCENARIOS) return res.status(409).json({ message: `You can keep up to ${MAX_SCENARIOS} scenarios. Delete one first.` });
    scenario = await GpaScenario.create({ student: req.user._id, ...fields });
  }
  return res.status(req.params.id ? 200 : 201).json({ message: 'Scenario saved.', scenario: shapeScenario(scenario.toObject(), start) });
}

export async function deleteScenario(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid scenario id.' });
  const deleted = await GpaScenario.findOneAndDelete({ _id: req.params.id, student: req.user._id });
  if (!deleted) return res.status(404).json({ message: 'Scenario not found.' });
  return res.json({ message: 'Scenario deleted.' });
}
