import { useEffect, useState } from 'react';
import {
  addCourseOfferingSlot,
  getCourseOffering,
  getCourseOfferingFormOptions,
  listCourseOfferings,
  updateCourseOffering,
  updateCourseOfferingSlot
} from '../../api/courseOfferings.js';
import {
  emptyGroup,
  emptyInstructor,
  emptySlot,
  ErrorAlert,
  newKey,
  RemoveButton,
  SlotEditor,
  SlotsTable,
  slotToPayload,
  SuccessAlert,
  termLabel
} from './courseOfferingShared.jsx';
import './CourseOffering.css';

// Copies an offering's instructors and groups into editable form state.
function detailsFromOffering(offering) {
  return {
    instructors: offering.instructors.map((name) => ({ key: newKey(), name })),
    eligibleGroups: offering.eligibleGroups.map((group) => ({
      key: newKey(),
      major: group.major,
      semester: String(group.semester)
    }))
  };
}

export default function EditCourseOfferingPage() {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [offeringId, setOfferingId] = useState('');
  const [offering, setOffering] = useState(null);

  const [details, setDetails] = useState(null);
  const [slotDraft, setSlotDraft] = useState(null); // the group being edited or added
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');

  useEffect(() => {
    getCourseOfferingFormOptions()
      .then((data) => setTerms(data.terms))
      .catch((err) => setError({ message: `Terms could not be loaded: ${err.message}` }));
  }, []);

  const clearMessages = () => {
    setError(null);
    setSuccess('');
  };

  const showOffering = (data) => {
    setOffering(data);
    setDetails(detailsFromOffering(data));
    setSlotDraft(null);
  };

  const handleTermChange = async (newTermId) => {
    clearMessages();
    setTermId(newTermId);
    setOfferingId('');
    setOffering(null);
    setOfferings([]);
    if (!newTermId) return;
    try {
      const data = await listCourseOfferings(newTermId);
      setOfferings(data.offerings);
    } catch (err) {
      setError({ message: `Offerings could not be loaded: ${err.message}` });
    }
  };

  const handleOfferingChange = async (newOfferingId) => {
    clearMessages();
    setOfferingId(newOfferingId);
    setOffering(null);
    if (!newOfferingId) return;
    try {
      const data = await getCourseOffering(newOfferingId);
      showOffering(data.data);
    } catch (err) {
      setError({ message: `The offering could not be loaded: ${err.message}` });
    }
  };

  // Runs a save request and shows the result.
  const save = async (request, successMessage) => {
    clearMessages();
    setIsSaving(true);
    try {
      const result = await request();
      showOffering(result.data);
      setSuccess(successMessage);
    } catch (err) {
      setError({ message: err.message, details: err.details });
    } finally {
      setIsSaving(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const updateDetailItem = (listName, key, field, value) =>
    setDetails((current) => ({
      ...current,
      [listName]: current[listName].map((item) =>
        item.key === key ? { ...item, [field]: value } : item
      )
    }));

  const addDetailItem = (listName, item) =>
    setDetails((current) => ({ ...current, [listName]: [...current[listName], item] }));

  const removeDetailItem = (listName, key) =>
    setDetails((current) => ({
      ...current,
      [listName]: current[listName].filter((item) => item.key !== key)
    }));

  const saveDetails = (event) => {
    event.preventDefault();
    const changes = {
      instructors: details.instructors.map((i) => i.name.trim()).filter(Boolean),
      eligibleGroups: details.eligibleGroups.map((g) => ({
        major: g.major.trim(),
        semester: Number(g.semester)
      }))
    };
    save(() => updateCourseOffering(offering._id, changes), 'Offering details saved.');
  };

  const startEditingSlot = (slot) => {
    clearMessages();
    setSlotDraft({
      key: newKey(),
      slotId: slot._id,
      assignedCount: slot.assignedStudentCount,
      type: slot.type,
      groupNumber: slot.groupNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      maximumCapacity: String(slot.maximumCapacity)
    });
  };

  const startAddingSlot = () => {
    clearMessages();
    setSlotDraft({ ...emptySlot('lecture'), slotId: null, assignedCount: 0 });
  };

  const saveSlot = (event) => {
    event.preventDefault();
    const payload = slotToPayload(slotDraft);
    if (slotDraft.slotId) {
      save(
        () => updateCourseOfferingSlot(offering._id, slotDraft.slotId, payload),
        `${payload.groupNumber} was updated.`
      );
    } else {
      save(() => addCourseOfferingSlot(offering._id, payload), `${payload.groupNumber} was added.`);
    }
  };

  return (
    <div className="offering-page">
      <header className="offering-page__header">
        <h1>Edit course offering</h1>
        <p>Change an offering's instructors, eligible groups, or its lecture, tutorial and lab groups.</p>
      </header>

      <ErrorAlert error={error} />
      <SuccessAlert message={success} />

      <section className="offering-section">
        <h2>Find the offering</h2>
        <div className="offering-grid offering-grid--two">
          <label className="offering-field">
            <span>Academic term</span>
            <select value={termId} onChange={(e) => handleTermChange(e.target.value)}>
              <option value="">Select a term</option>
              {terms.map((term) => (
                <option key={term._id} value={term._id}>
                  {termLabel(term)}
                </option>
              ))}
            </select>
          </label>
          <label className="offering-field">
            <span>Course offering</span>
            <select
              value={offeringId}
              disabled={!termId}
              onChange={(e) => handleOfferingChange(e.target.value)}
            >
              <option value="">{termId ? 'Select an offering' : 'Select a term first'}</option>
              {offerings.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.course?.code} – {item.course?.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {termId && offerings.length === 0 && (
          <p className="offering-hint offering-hint--inline">This term has no course offerings yet.</p>
        )}
      </section>

      {offering && details && (
        <>
          <form className="offering-section" onSubmit={saveDetails}>
            <h2>
              {offering.course.code} – {offering.course.name}, {termLabel(offering.term)}
            </h2>
            <p className="offering-hint">
              {offering.isPublished ? 'Published' : 'Unpublished draft'}. The course and term of an
              offering cannot be changed.
            </p>

            <h3 className="offering-subheading">Instructors</h3>
            {details.instructors.map((instructor, index) => (
              <div className="offering-row" key={instructor.key}>
                <label className="offering-field offering-field--grow">
                  <span className="visually-hidden">Instructor {index + 1}</span>
                  <input
                    required
                    type="text"
                    placeholder="Instructor name"
                    value={instructor.name}
                    onChange={(e) =>
                      updateDetailItem('instructors', instructor.key, 'name', e.target.value)
                    }
                  />
                </label>
                <RemoveButton
                  label={`Remove instructor ${index + 1}`}
                  disabled={details.instructors.length === 1}
                  onClick={() => removeDetailItem('instructors', instructor.key)}
                />
              </div>
            ))}
            <button
              type="button"
              className="offering-link-button"
              onClick={() => addDetailItem('instructors', emptyInstructor())}
            >
              Add instructor
            </button>

            <h3 className="offering-subheading">Eligible groups</h3>
            {details.eligibleGroups.map((group, index) => (
              <div className="offering-row" key={group.key}>
                <label className="offering-field">
                  <span>Major</span>
                  <input
                    required
                    type="text"
                    value={group.major}
                    onChange={(e) =>
                      updateDetailItem('eligibleGroups', group.key, 'major', e.target.value)
                    }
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
                    onChange={(e) =>
                      updateDetailItem('eligibleGroups', group.key, 'semester', e.target.value)
                    }
                  />
                </label>
                <RemoveButton
                  label={`Remove group ${index + 1}`}
                  disabled={details.eligibleGroups.length === 1}
                  onClick={() => removeDetailItem('eligibleGroups', group.key)}
                />
              </div>
            ))}
            <button
              type="button"
              className="offering-link-button"
              onClick={() => addDetailItem('eligibleGroups', emptyGroup())}
            >
              Add group
            </button>

            <div className="offering-actions">
              <button
                type="button"
                className="offering-secondary-button"
                onClick={() => setDetails(detailsFromOffering(offering))}
              >
                Discard changes
              </button>
              <button type="submit" className="offering-button" disabled={isSaving}>
                {isSaving ? 'Saving…' : 'Save details'}
              </button>
            </div>
          </form>

          <section className="offering-section">
            <h2>Lecture, tutorial and lab groups</h2>
            <SlotsTable
              slots={offering.slots}
              renderActions={(slot) => (
                <button
                  type="button"
                  className="offering-link-button"
                  onClick={() => startEditingSlot(slot)}
                  aria-label={`Edit ${slot.type} ${slot.groupNumber}`}
                >
                  Edit
                </button>
              )}
            />

            {slotDraft ? (
              <form className="offering-slot-form" onSubmit={saveSlot}>
                <SlotEditor
                  key={slotDraft.key}
                  slot={slotDraft}
                  title={slotDraft.slotId ? 'Edit group' : 'New group'}
                  assignedCount={slotDraft.assignedCount}
                  onChange={(field, value) =>
                    setSlotDraft((current) => ({ ...current, [field]: value }))
                  }
                >
                  <button
                    type="button"
                    className="offering-secondary-button"
                    onClick={() => setSlotDraft(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="offering-button" disabled={isSaving}>
                    {isSaving ? 'Saving…' : slotDraft.slotId ? 'Save group' : 'Add group'}
                  </button>
                </SlotEditor>
              </form>
            ) : (
              <div className="offering-add-slot">
                <button type="button" className="offering-link-button" onClick={startAddingSlot}>
                  Add a lecture, tutorial or lab group
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
