// Pieces shared by the create and edit course offering pages.

export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
export const SLOT_TYPES = [
  { value: 'lecture', label: 'Lecture', prefix: 'L' },
  { value: 'tutorial', label: 'Tutorial', prefix: 'T' },
  { value: 'lab', label: 'Lab', prefix: 'P' }
];

let lastKey = 0;
export function newKey() {
  lastKey += 1;
  return lastKey;
}

export const emptyInstructor = () => ({ key: newKey(), name: '' });
export const emptyGroup = () => ({ key: newKey(), major: '', semester: '' });
export const emptySlot = (type = 'lecture') => ({
  key: newKey(),
  type,
  groupNumber: '',
  day: 'Saturday',
  startTime: '08:15',
  endTime: '09:45',
  room: '',
  maximumCapacity: ''
});

export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function termLabel(term) {
  return `${capitalize(term.season)} ${term.academicYear}`;
}

// Turns a slot from the form into what the API expects.
export function slotToPayload(slot) {
  return {
    type: slot.type,
    groupNumber: slot.groupNumber.trim(),
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room.trim(),
    maximumCapacity: Number(slot.maximumCapacity)
  };
}

export function ErrorAlert({ error }) {
  if (!error) return null;
  return (
    <div className="offering-alert offering-alert--error" role="alert">
      <p>{error.message}</p>
      {error.details?.length > 0 && (
        <ul>
          {error.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SuccessAlert({ message }) {
  if (!message) return null;
  return (
    <div className="offering-alert offering-alert--success" role="status">
      <p>{message}</p>
    </div>
  );
}

export function RemoveButton({ label, disabled, onClick }) {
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

// Inputs for one lecture/tutorial/lab group.
// `assignedCount` is shown when editing an existing group; capacity cannot go below it.
export function SlotEditor({ slot, title, assignedCount, onChange, children }) {
  const typeInfo = SLOT_TYPES.find((t) => t.value === slot.type) ?? SLOT_TYPES[0];
  const minCapacity = Math.max(1, assignedCount ?? 0);

  return (
    <fieldset className={`offering-slot offering-slot--${slot.type}`}>
      <legend>{title ?? `${typeInfo.label} ${slot.groupNumber}`}</legend>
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
            min={minCapacity}
            value={slot.maximumCapacity}
            onChange={(e) => onChange('maximumCapacity', e.target.value)}
          />
        </label>
      </div>
      {assignedCount > 0 && (
        <p className="offering-hint offering-hint--inline">
          {assignedCount} students are assigned to this group, so capacity cannot go below {assignedCount}.
        </p>
      )}
      {children && <div className="offering-slot__actions">{children}</div>}
    </fieldset>
  );
}

// Read-only table of an offering's groups. `renderActions(slot)` adds buttons in a last column.
export function SlotsTable({ slots, renderActions }) {
  return (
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
            {renderActions && <th aria-label="Actions" />}
          </tr>
        </thead>
        <tbody>
          {slots.map((slot) => (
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
              {renderActions && <td className="offering-table__actions">{renderActions(slot)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
