import { useEffect, useState } from 'react';
import {
  addCourseOfferingSlot,
  deleteCourseOffering,
  deleteCourseOfferingSlot,
  getCourseOffering,
  getCourseOfferingFormOptions,
  listCourseOfferings,
  updateCourseOffering,
  updateCourseOfferingSlot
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
  SlotEditor,
  SlotsTable,
  slotToPayload,
  SuccessAlert,
  termLabel
} from './courseOfferingShared.jsx';
import { BusyButton, FieldError } from '../pageKit.jsx';
import '../pageKit.css';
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

export default function EditCourseOfferingPage({ session }) {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [offeringId, setOfferingId] = useState('');
  const [offering, setOffering] = useState(null);

  const [details, setDetails] = useState(null);
  const [slotDraft, setSlotDraft] = useState(null); // the group being edited or added
  const [pendingDelete, setPendingDelete] = useState(null); // { type: 'slot', slot } or { type: 'offering' }
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');

  useEffect(() => {
    getCourseOfferingFormOptions(session.token)
      .then((data) => setTerms(data.terms))
      .catch((err) => setError({ message: `Terms could not be loaded: ${err.message}` }));
  }, [session.token]);

  const clearMessages = () => {
    setError(null);
    setSuccess('');
  };

  const showOffering = (data) => {
    setOffering(data);
    setDetails(detailsFromOffering(data));
    setSlotDraft(null);
    setPendingDelete(null);
  };

  const handleTermChange = async (newTermId) => {
    clearMessages();
    setTermId(newTermId);
    setOfferingId('');
    setOffering(null);
    setOfferings([]);
    if (!newTermId) return;
    try {
      const data = await listCourseOfferings(session.token, newTermId);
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
      const data = await getCourseOffering(session.token, newOfferingId);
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
    save(() => updateCourseOffering(session.token, offering._id, changes), 'Offering details saved.');
  };

  const confirmDelete = async () => {
    if (pendingDelete.type === 'slot') {
      const { slot } = pendingDelete;
      await save(
        () => deleteCourseOfferingSlot(session.token, offering._id, slot._id),
        `${slot.groupNumber} was deleted.`
      );
      return;
    }

    clearMessages();
    setIsSaving(true);
    try {
      const result = await deleteCourseOffering(session.token, offering._id);
      setOfferings((current) => current.filter((item) => item._id !== offering._id));
      setOfferingId('');
      setOffering(null);
      setPendingDelete(null);
      setSuccess(result.message);
    } catch (err) {
      setError({ message: err.message, details: err.details });
    } finally {
      setIsSaving(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const startEditingSlot = (slot) => {
    clearMessages();
    setPendingDelete(null);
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
    setPendingDelete(null);
    setSlotDraft({ ...emptySlot('lecture'), slotId: null, assignedCount: 0 });
  };

  const saveSlot = (event) => {
    event.preventDefault();
    const payload = slotToPayload(slotDraft);
    if (slotDraft.slotId) {
      save(
        () => updateCourseOfferingSlot(session.token, offering._id, slotDraft.slotId, payload),
        `${payload.groupNumber} was updated.`
      );
    } else {
      save(() => addCourseOfferingSlot(session.token, offering._id, payload), `${payload.groupNumber} was added.`);
    }
  };

  // The server's validation messages, shown under their fields (display only).
  const fieldErrors = fieldErrorsFrom(error);

  return (
    <div className="offering-page">
      <header className="offering-page__header">
        <h1>Manage course offerings</h1>
        <p>Edit or delete an offering, its instructors, eligible groups, and lecture, tutorial and lab groups.</p>
      </header>

      <ErrorAlert error={error} placeFields />
      <SuccessAlert message={success} />

      <section className="offering-section">
        <h2><span className="offering-step" aria-hidden="true">1</span>Find the offering</h2>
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
              <span className="offering-step" aria-hidden="true">2</span>
              {offering.course.code} – {offering.course.name}, {termLabel(offering.term)}
            </h2>
            <p className="offering-hint">
              {offering.isPublished ? 'Published' : 'Unpublished draft'}. The course and term of an
              offering cannot be changed.
            </p>

            <h3 className="offering-subheading">Instructors</h3>
            <AnimatedList className="offering-rows">
            {details.instructors.map((instructor, index) => (
              <AnimatedItem className="offering-row" key={instructor.key}>
                <label className="offering-field offering-field--grow">
                  <span className="visually-hidden">Instructor {index + 1}</span>
                  <input
                    required
                    type="text"
                    placeholder="Instructor name"
                    aria-invalid={fieldErrors.instructors ? true : undefined}
                    aria-describedby={fieldErrors.instructors ? 'edit-instructors-error' : undefined}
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
              </AnimatedItem>
            ))}
            </AnimatedList>
            <FieldError id="edit-instructors-error" message={fieldErrors.instructors} />
            <div className="offering-add-slot">
              <button
                type="button"
                className="offering-add"
                onClick={() => addDetailItem('instructors', emptyInstructor())}
              >
                Add instructor
              </button>
            </div>

            <h3 className="offering-subheading">Eligible groups</h3>
            <AnimatedList className="offering-rows">
            {details.eligibleGroups.map((group, index) => (
              <AnimatedItem className="offering-row" key={group.key}>
                <label className="offering-field">
                  <span>Major</span>
                  <input
                    required
                    type="text"
                    aria-invalid={fieldErrors[`eligibleGroups.${index}.major`] ? true : undefined}
                    aria-describedby={fieldErrors[`eligibleGroups.${index}.major`] ? `edit-group-${index}-major-error` : undefined}
                    value={group.major}
                    onChange={(e) =>
                      updateDetailItem('eligibleGroups', group.key, 'major', e.target.value)
                    }
                  />
                  <FieldError id={`edit-group-${index}-major-error`} message={fieldErrors[`eligibleGroups.${index}.major`]} />
                </label>
                <label className="offering-field">
                  <span>Semester</span>
                  <input
                    required
                    type="number"
                    min="1"
                    max="10"
                    aria-invalid={fieldErrors[`eligibleGroups.${index}.semester`] ? true : undefined}
                    aria-describedby={fieldErrors[`eligibleGroups.${index}.semester`] ? `edit-group-${index}-semester-error` : undefined}
                    value={group.semester}
                    onChange={(e) =>
                      updateDetailItem('eligibleGroups', group.key, 'semester', e.target.value)
                    }
                  />
                  <FieldError id={`edit-group-${index}-semester-error`} message={fieldErrors[`eligibleGroups.${index}.semester`]} />
                </label>
                <RemoveButton
                  label={`Remove group ${index + 1}`}
                  disabled={details.eligibleGroups.length === 1}
                  onClick={() => removeDetailItem('eligibleGroups', group.key)}
                />
              </AnimatedItem>
            ))}
            </AnimatedList>
            <div className="offering-add-slot">
              <button
                type="button"
                className="offering-add"
                onClick={() => addDetailItem('eligibleGroups', emptyGroup())}
              >
                Add group
              </button>
            </div>

            <div className="offering-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDetails(detailsFromOffering(offering))}
              >
                Discard changes
              </button>
              <BusyButton type="submit" busy={isSaving} busyLabel="Saving…">
                Save details
              </BusyButton>
            </div>
          </form>

          <section className="offering-section">
            <h2><span className="offering-step" aria-hidden="true">3</span>Lecture, tutorial and lab groups</h2>
            <p className="offering-hint">
              Groups with assigned students cannot be deleted until those students are moved.
            </p>
            <SlotsTable
              slots={offering.slots}
              renderActions={(slot) => (
                <span className="offering-row-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => startEditingSlot(slot)}
                    aria-label={`Edit ${slot.type} ${slot.groupNumber}`}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="offering-remove"
                    disabled={slot.assignedStudentCount > 0}
                    title={
                      slot.assignedStudentCount > 0
                        ? `${slot.assignedStudentCount} students are assigned to this group`
                        : undefined
                    }
                    onClick={() => {
                      clearMessages();
                      setSlotDraft(null);
                      setPendingDelete({ type: 'slot', slot });
                    }}
                    aria-label={`Delete ${slot.type} ${slot.groupNumber}`}
                  >
                    Delete
                  </button>
                </span>
              )}
            />

            {pendingDelete?.type === 'slot' && (
              <DeleteConfirmation
                message={`Delete ${pendingDelete.slot.type} ${pendingDelete.slot.groupNumber} (${pendingDelete.slot.day} ${pendingDelete.slot.startTime}–${pendingDelete.slot.endTime})? This cannot be undone.`}
                confirmLabel="Delete group"
                isWorking={isSaving}
                onCancel={() => setPendingDelete(null)}
                onConfirm={confirmDelete}
              />
            )}

            {slotDraft ? (
              <form className="offering-slot-form" onSubmit={saveSlot}>
                <SlotEditor
                  key={slotDraft.key}
                  slot={slotDraft}
                  title={slotDraft.slotId ? 'Edit group' : 'New group'}
                  assignedCount={slotDraft.assignedCount}
                  errors={slotErrorsFrom(fieldErrors, 'slot')}
                  onChange={(field, value) =>
                    setSlotDraft((current) => ({ ...current, [field]: value }))
                  }
                >
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setSlotDraft(null)}
                  >
                    Cancel
                  </button>
                  <BusyButton type="submit" busy={isSaving} busyLabel="Saving…">
                    {slotDraft.slotId ? 'Save group' : 'Add group'}
                  </BusyButton>
                </SlotEditor>
              </form>
            ) : (
              <div className="offering-add-slot">
                <button type="button" className="offering-add" onClick={startAddingSlot}>
                  Add a lecture, tutorial or lab group
                </button>
              </div>
            )}
          </section>

          <section className="offering-section offering-section--danger">
            <h2>Delete this offering</h2>
            <p className="offering-hint">
              Removes {offering.course.code} from {termLabel(offering.term)} with all of its groups. Not
              possible while students are assigned or the offering is used in a schedule.
            </p>
            {pendingDelete?.type === 'offering' ? (
              <DeleteConfirmation
                message={`Delete the ${offering.course.code} offering for ${termLabel(offering.term)}? This cannot be undone.`}
                confirmLabel="Delete offering"
                isWorking={isSaving}
                onCancel={() => setPendingDelete(null)}
                onConfirm={confirmDelete}
              />
            ) : (
              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  clearMessages();
                  setSlotDraft(null);
                  setPendingDelete({ type: 'offering' });
                }}
              >
                Delete offering
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function DeleteConfirmation({ message, confirmLabel, isWorking, onCancel, onConfirm }) {
  return (
    <div className="offering-confirm" role="alertdialog" aria-label="Confirm deletion">
      <p>{message}</p>
      <div className="offering-confirm__actions">
        <button type="button" className="secondary-button" onClick={onCancel}>
          Cancel
        </button>
        <BusyButton type="button" className="danger-button" busy={isWorking} busyLabel="Deleting…" onClick={onConfirm}>
          {confirmLabel}
        </BusyButton>
      </div>
    </div>
  );
}
