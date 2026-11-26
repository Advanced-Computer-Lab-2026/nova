import { useEffect, useMemo, useState } from 'react';
import {
  createCourseOffering,
  getCourseOfferingFormOptions
} from '../../api/courseOfferings.js';
import {
  AnimatedItem,
  AnimatedList,
  emptyGroup,
  emptyInstructor,
  emptySlot,
  ErrorAlert,
  fieldErrorsFrom,
  slotErrorsFrom,
  newKey,
  RemoveButton,
  SLOT_TYPES,
  SlotEditor,
  SlotsTable,
  slotToPayload,
  termLabel
} from './courseOfferingShared.jsx';
import { BusyButton, FieldError, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './CourseOffering.css';

const initialForm = () => ({
  termId: '',
  courseId: '',
  instructors: [emptyInstructor()],
  eligibleGroups: [emptyGroup()],
  isPublished: false,
  slots: [emptySlot('lecture')]
});


export default function CreateCourseOfferingPage({ session }) {
  const [options, setOptions] = useState({ courses: [], terms: [] });
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [form, setForm] = useState(initialForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [createdOffering, setCreatedOffering] = useState(null);

  useEffect(() => {
    getCourseOfferingFormOptions(session.token)
      .then((data) => setOptions({ courses: data.courses, terms: data.terms }))
      .catch((error) => setLoadError(error.message))
      .finally(() => setIsLoading(false));
  }, [session.token]);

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
      slots: form.slots.map(slotToPayload)
    };

    try {
      const result = await createCourseOffering(session.token, payload);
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
    return <div className="offering-page"><Skeleton lines={5} label="Loading courses and terms…" /></div>;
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
        <div className="offering-actions">
          <button type="button" className="primary-button" onClick={startAnother}>
            Create another offering
          </button>
        </div>
      </div>
    );
  }

  // The server's validation messages, shown under their fields (display only).
  const fieldErrors = fieldErrorsFrom(submitError);

  return (
    <div className="offering-page">
      <header className="offering-page__header">
        <h1>Create course offering</h1>
        <p>Schedule a catalogue course for one academic term, with its lecture, tutorial and lab groups.</p>
      </header>

      <ErrorAlert error={submitError} placeFields />

      <form onSubmit={handleSubmit} className="offering-form">
        <section className="offering-section">
          <h2><span className="offering-step" aria-hidden="true">1</span>Course and term</h2>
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
          <h2><span className="offering-step" aria-hidden="true">2</span>Instructors</h2>
          <AnimatedList className="offering-rows">
          {form.instructors.map((instructor, index) => (
            <AnimatedItem className="offering-row" key={instructor.key}>
              <label className="offering-field offering-field--grow">
                <span className="visually-hidden">Instructor {index + 1}</span>
                <input
                  required
                  type="text"
                  placeholder="Instructor name"
                  aria-invalid={fieldErrors.instructors ? true : undefined}
                  aria-describedby={fieldErrors.instructors ? 'create-instructors-error' : undefined}
                  value={instructor.name}
                  onChange={(e) => updateListItem('instructors', instructor.key, 'name', e.target.value)}
                />
              </label>
              <RemoveButton
                label={`Remove instructor ${index + 1}`}
                disabled={form.instructors.length === 1}
                onClick={() => removeListItem('instructors', instructor.key)}
              />
            </AnimatedItem>
          ))}
          </AnimatedList>
          <FieldError id="create-instructors-error" message={fieldErrors.instructors} />
          <div className="offering-add-slot">
            <button
              type="button"
              className="offering-add"
              onClick={() => addListItem('instructors', emptyInstructor())}
            >
              Add instructor
            </button>
          </div>
        </section>

        <section className="offering-section">
          <h2><span className="offering-step" aria-hidden="true">3</span>Eligible groups</h2>
          <p className="offering-hint">Which major and semester groups can take this offering.</p>
          <AnimatedList className="offering-rows">
          {form.eligibleGroups.map((group, index) => (
            <AnimatedItem className="offering-row" key={group.key}>
              <label className="offering-field">
                <span>Major</span>
                <input
                  required
                  type="text"
                  placeholder="e.g. CS"
                  aria-invalid={fieldErrors[`eligibleGroups.${index}.major`] ? true : undefined}
                  aria-describedby={fieldErrors[`eligibleGroups.${index}.major`] ? `create-group-${index}-major-error` : undefined}
                  value={group.major}
                  onChange={(e) => updateListItem('eligibleGroups', group.key, 'major', e.target.value)}
                />
                <FieldError id={`create-group-${index}-major-error`} message={fieldErrors[`eligibleGroups.${index}.major`]} />
              </label>
              <label className="offering-field">
                <span>Semester</span>
                <input
                  required
                  type="number"
                  min="1"
                  max="10"
                  aria-invalid={fieldErrors[`eligibleGroups.${index}.semester`] ? true : undefined}
                  aria-describedby={fieldErrors[`eligibleGroups.${index}.semester`] ? `create-group-${index}-semester-error` : undefined}
                  value={group.semester}
                  onChange={(e) => updateListItem('eligibleGroups', group.key, 'semester', e.target.value)}
                />
                <FieldError id={`create-group-${index}-semester-error`} message={fieldErrors[`eligibleGroups.${index}.semester`]} />
              </label>
              <RemoveButton
                label={`Remove group ${index + 1}`}
                disabled={form.eligibleGroups.length === 1}
                onClick={() => removeListItem('eligibleGroups', group.key)}
              />
            </AnimatedItem>
          ))}
          </AnimatedList>
          <div className="offering-add-slot">
            <button
              type="button"
              className="offering-add"
              onClick={() => addListItem('eligibleGroups', emptyGroup())}
            >
              Add group
            </button>
          </div>
        </section>

        <section className="offering-section">
          <h2><span className="offering-step" aria-hidden="true">4</span>Lecture, tutorial and lab groups</h2>
          <p className="offering-hint">
            Each group is one weekly slot. Two groups cannot use the same room at overlapping times.
          </p>
          <AnimatedList className="offering-slots">
            {form.slots.map((slot, index) => (
              <AnimatedItem key={slot.key}>
              <SlotEditor
                key={slot.key}
                slot={slot}
                title={`${SLOT_TYPES.find((t) => t.value === slot.type).label} ${slot.groupNumber || `#${index + 1}`}`}
                errors={slotErrorsFrom(fieldErrors, `slots.${index}`)}
                onChange={(field, value) => updateListItem('slots', slot.key, field, value)}
              >
                <RemoveButton
                  label="Remove this group"
                  disabled={form.slots.length === 1}
                  onClick={() => removeListItem('slots', slot.key)}
                />
              </SlotEditor>
              </AnimatedItem>
            ))}
          </AnimatedList>
          <div className="offering-add-slot">
            {SLOT_TYPES.map((type) => (
              <button
                key={type.value}
                type="button"
                className="offering-add"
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
          <BusyButton type="submit" busy={isSubmitting} busyLabel="Creating offering…">
            Create offering
          </BusyButton>
        </div>
      </form>
    </div>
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

        <SlotsTable slots={offering.slots} />
      </section>
    </div>
  );
}
