import { useEffect, useMemo, useState } from 'react';
import {
  createCourseOffering,
  getCourseOfferingFormOptions
} from '../../api/courseOfferings.js';
import './CourseOffering.css';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const SLOT_TYPES = [
  { value: 'lecture', label: 'Lecture', prefix: 'L' },
  { value: 'tutorial', label: 'Tutorial', prefix: 'T' },
  { value: 'lab', label: 'Lab', prefix: 'P' }
];

let lastKey = 0;
const newKey = () => {
  lastKey += 1;
  return lastKey;
};

const emptyInstructor = () => ({ key: newKey(), name: '' });
const emptyGroup = () => ({ key: newKey(), major: '', semester: '' });
const emptySlot = (type = 'lecture') => ({
  key: newKey(),
  type,
  groupNumber: '',
  day: 'Saturday',
  startTime: '08:15',
  endTime: '09:45',
  room: '',
  maximumCapacity: ''
});

const initialForm = () => ({
  termId: '',
  courseId: '',
  instructors: [emptyInstructor()],
  eligibleGroups: [emptyGroup()],
  isPublished: false,
  slots: [emptySlot('lecture')]
});

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function termLabel(term) {
  return `${capitalize(term.season)} ${term.academicYear}`;
}

export default function CreateCourseOfferingPage() {
  const [options, setOptions] = useState({ courses: [], terms: [] });
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [form, setForm] = useState(initialForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [createdOffering, setCreatedOffering] = useState(null);

  useEffect(() => {
    getCourseOfferingFormOptions()
      .then((data) => setOptions({ courses: data.courses, terms: data.terms }))
      .catch((error) => setLoadError(error.message))
      .finally(() => setIsLoading(false));
  }, []);

  const selectedTerm = options.terms.find((term) => term._id === form.termId);

  // Only show courses that are offered in the selected term's season.
  const availableCourses = useMemo(() => {
    if (!selectedTerm) return [];
    return options.courses.filter((course) => course.offeringSeasons.includes(selectedTerm.season));
  }, [options.courses, selectedTerm]);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const updateListItem = (listName, key, field, value) =>
    setForm((current) => ({
      ...current,
      [listName]: current[listName].map((item) =>
        item.key === key ? { ...item, [field]: value } : item
      )
    }));

  const addListItem = (listName, item) =>
    setForm((current) => ({ ...current, [listName]: [...current[listName], item] }));

  const removeListItem = (listName, key) =>
    setForm((current) => ({
      ...current,
      [listName]: current[listName].filter((item) => item.key !== key)
    }));

  const handleTermChange = (termId) => {
    setForm((current) => ({ ...current, termId, courseId: '' }));
  };

  // Pre-fill eligible groups from the course's majors and recommended semester.
  const handleCourseChange = (courseId) => {
    const course = options.courses.find((c) => c._id === courseId);
    setForm((current) => ({
      ...current,
      courseId,
      eligibleGroups: course
        ? course.facultyOrMajor.map((major) => ({
            key: newKey(),
            major,
            semester: String(course.recommendedSemester)
          }))
        : current.eligibleGroups
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError(null);
    setIsSubmitting(true);

    const payload = {
      courseId: form.courseId,
      termId: form.termId,
      instructors: form.instructors.map((i) => i.name.trim()).filter(Boolean),
      eligibleGroups: form.eligibleGroups.map((g) => ({
        major: g.major.trim(),
        semester: Number(g.semester)
      })),
      isPublished: form.isPublished,
      slots: form.slots.map(({ key, ...slot }) => ({
        ...slot,
        groupNumber: slot.groupNumber.trim(),
        room: slot.room.trim(),
        maximumCapacity: Number(slot.maximumCapacity)
      }))
    };

    try {
      const result = await createCourseOffering(payload);
      setCreatedOffering(result.data);
    } catch (error) {
      setSubmitError({ message: error.message, details: error.details });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const startAnother = () => {
    setForm(initialForm());
    setCreatedOffering(null);
    setSubmitError(null);
  };

  if (isLoading) {
    return <p className="offering-page__status">Loading courses and terms…</p>;
  }

  if (loadError) {
    return (
      <div className="offering-page">
        <div className="offering-alert offering-alert--error" role="alert">
          <p>Courses and terms could not be loaded: {loadError}</p>
          <p>Check that the server is running and that you are signed in as an administrator.</p>
        </div>
      </div>
    );
  }

  if (createdOffering) {
    return (
      <div className="offering-page">
        <OfferingSummary offering={createdOffering} />
        <button type="button" className="offering-button" onClick={startAnother}>
          Create another offering
        </button>
      </div>
    );
  }

  return (
    <div className="offering-page">
      <header className="offering-page__header">
        <h1>Create course offering</h1>
        <p>Schedule a catalogue course for one academic term, with its lecture, tutorial and lab groups.</p>
      </header>

      {submitError && (
        <div className="offering-alert offering-alert--error" role="alert">
          <p>{submitError.message}</p>
          {submitError.details.length > 0 && (
            <ul>
              {submitError.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="offering-form">
        <section className="offering-section">
          <h2>Course and term</h2>
          {options.terms.length === 0 && (
            <p className="offering-hint">No academic terms exist yet. Create a term first.</p>
          )}
          <div className="offering-grid offering-grid--two">
            <label className="offering-field">
              <span>Academic term</span>
              <select
                required
                value={form.termId}
                onChange={(e) => handleTermChange(e.target.value)}
              >
                <option value="">Select a term</option>
                {options.terms.map((term) => (
                  <option key={term._id} value={term._id}>
                    {termLabel(term)}
                  </option>
                ))}
              </select>
            </label>

            <label className="offering-field">
              <span>Course</span>
              <select
                required
                disabled={!selectedTerm}
                value={form.courseId}
                onChange={(e) => handleCourseChange(e.target.value)}
              >
                <option value="">
                  {selectedTerm ? 'Select a course' : 'Select a term first'}
                </option>
                {availableCourses.map((course) => (
                  <option key={course._id} value={course._id}>
                    {course.code} – {course.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {selectedTerm && availableCourses.length === 0 && (
            <p className="offering-hint">No catalogue courses are offered in the {selectedTerm.season} season.</p>
          )}
        </section>

        <section className="offering-section">
          <h2>Instructors</h2>
          {form.instructors.map((instructor, index) => (
            <div className="offering-row" key={instructor.key}>
              <label className="offering-field offering-field--grow">
                <span className="visually-hidden">Instructor {index + 1}</span>
                <input
                  required
                  type="text"
                  placeholder="Instructor name"
                  value={instructor.name}
                  onChange={(e) => updateListItem('instructors', instructor.key, 'name', e.target.value)}
                />
              </label>
              <RemoveButton
                label={`Remove instructor ${index + 1}`}
                disabled={form.instructors.length === 1}
                onClick={() => removeListItem('instructors', instructor.key)}
              />
            </div>
          ))}
          <button
            type="button"
            className="offering-link-button"
            onClick={() => addListItem('instructors', emptyInstructor())}
          >
            Add instructor
          </button>
        </section>

        <section className="offering-section">
          <h2>Eligible groups</h2>
          <p className="offering-hint">Which major and semester groups can take this offering.</p>
          {form.eligibleGroups.map((group, index) => (
            <div className="offering-row" key={group.key}>
              <label className="offering-field">
                <span>Major</span>
                <input
                  required
                  type="text"
                  placeholder="e.g. CS"
                  value={group.major}
                  onChange={(e) => updateListItem('eligibleGroups', group.key, 'major', e.target.value)}
                />
              </label>
              <label className="offering-field">
                <span>Semester</span>
                <input
                  required
                  type="number"
                  min="1"
                  max="10"
                  value={group.semester}
                  onChange={(e) => updateListItem('eligibleGroups', group.key, 'semester', e.target.value)}
                />
              </label>
              <RemoveButton
                label={`Remove group ${index + 1}`}
                disabled={form.eligibleGroups.length === 1}
                onClick={() => removeListItem('eligibleGroups', group.key)}
              />
            </div>
          ))}
          <button
            type="button"
            className="offering-link-button"
            onClick={() => addListItem('eligibleGroups', emptyGroup())}
          >
            Add group
          </button>
        </section>

        <section className="offering-section">
          <h2>Lecture, tutorial and lab groups</h2>
          <p className="offering-hint">
            Each group is one weekly slot. Two groups cannot use the same room at overlapping times.
          </p>
          <div className="offering-slots">
            {form.slots.map((slot, index) => (
              <SlotEditor
                key={slot.key}
                slot={slot}
                index={index}
                canRemove={form.slots.length > 1}
                onChange={(field, value) => updateListItem('slots', slot.key, field, value)}
                onRemove={() => removeListItem('slots', slot.key)}
              />
            ))}
          </div>
          <div className="offering-add-slot">
            {SLOT_TYPES.map((type) => (
              <button
                key={type.value}
                type="button"
                className="offering-link-button"
                onClick={() => addListItem('slots', emptySlot(type.value))}
              >
                Add {type.label.toLowerCase()}
              </button>
            ))}
          </div>
        </section>

        <section className="offering-section">
          <label className="offering-checkbox">
            <input
              type="checkbox"
              checked={form.isPublished}
              onChange={(e) => updateField('isPublished', e.target.checked)}
            />
            <span>
              Publish now
              <small>Only published offerings can be used when building schedules.</small>
            </span>
          </label>
        </section>

        <div className="offering-actions">
          <button type="submit" className="offering-button" disabled={isSubmitting}>
            {isSubmitting ? 'Creating offering…' : 'Create offering'}
          </button>
        </div>
      </form>
    </div>
  );
}

function SlotEditor({ slot, index, canRemove, onChange, onRemove }) {
  const typeInfo = SLOT_TYPES.find((t) => t.value === slot.type);

  return (
    <fieldset className={`offering-slot offering-slot--${slot.type}`}>
      <legend>
        {typeInfo.label} {slot.groupNumber || `#${index + 1}`}
      </legend>
      <div className="offering-grid offering-grid--slot">
        <label className="offering-field">
          <span>Type</span>
          <select value={slot.type} onChange={(e) => onChange('type', e.target.value)}>
            {SLOT_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </label>
        <label className="offering-field">
          <span>Group number</span>
          <input
            required
            type="text"
            placeholder={`e.g. ${typeInfo.prefix}1`}
            value={slot.groupNumber}
            onChange={(e) => onChange('groupNumber', e.target.value)}
          />
        </label>
        <label className="offering-field">
          <span>Day</span>
          <select value={slot.day} onChange={(e) => onChange('day', e.target.value)}>
            {DAYS.map((day) => (
              <option key={day} value={day}>
                {day}
              </option>
            ))}
          </select>
        </label>
        <label className="offering-field">
          <span>Starts</span>
          <input
            required
            type="time"
            value={slot.startTime}
            onChange={(e) => onChange('startTime', e.target.value)}
          />
        </label>
        <label className="offering-field">
          <span>Ends</span>
          <input
            required
            type="time"
            value={slot.endTime}
            onChange={(e) => onChange('endTime', e.target.value)}
          />
        </label>
        <label className="offering-field">
          <span>Room</span>
          <input
            required
            type="text"
            placeholder="e.g. C7.301"
            value={slot.room}
            onChange={(e) => onChange('room', e.target.value)}
          />
        </label>
        <label className="offering-field">
          <span>Max capacity</span>
          <input
            required
            type="number"
            min="1"
            value={slot.maximumCapacity}
            onChange={(e) => onChange('maximumCapacity', e.target.value)}
          />
        </label>
      </div>
      <RemoveButton label={`Remove ${typeInfo.label.toLowerCase()} group`} disabled={!canRemove} onClick={onRemove} />
    </fieldset>
  );
}

function RemoveButton({ label, disabled, onClick }) {
  return (
    <button
      type="button"
      className="offering-remove"
      aria-label={label}
      title={disabled ? 'At least one is required' : label}
      disabled={disabled}
      onClick={onClick}
    >
      Remove
    </button>
  );
}

function OfferingSummary({ offering }) {
  return (
    <div>
      <div className="offering-alert offering-alert--success" role="status">
        <p>
          {offering.course.code} – {offering.course.name} was created for{' '}
          {termLabel(offering.term)} {offering.isPublished ? 'and published.' : 'as an unpublished draft.'}
        </p>
      </div>

      <section className="offering-section">
        <h2>Offering details</h2>
        <dl className="offering-details">
          <dt>Instructors</dt>
          <dd>{offering.instructors.join(', ')}</dd>
          <dt>Eligible groups</dt>
          <dd>{offering.eligibleGroups.map((g) => `${g.major} semester ${g.semester}`).join(', ')}</dd>
          <dt>Status</dt>
          <dd>{offering.isPublished ? 'Published' : 'Unpublished'}</dd>
        </dl>

        <div className="offering-table-wrap">
          <table className="offering-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Group</th>
                <th>Day</th>
                <th>Time</th>
                <th>Room</th>
                <th>Capacity</th>
                <th>Assigned</th>
                <th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {offering.slots.map((slot) => (
                <tr key={slot._id}>
                  <td>{capitalize(slot.type)}</td>
                  <td>{slot.groupNumber}</td>
                  <td>{slot.day}</td>
                  <td>
                    {slot.startTime}–{slot.endTime}
                  </td>
                  <td>{slot.room}</td>
                  <td>{slot.maximumCapacity}</td>
                  <td>{slot.assignedStudentCount}</td>
                  <td>{slot.remainingCapacity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
