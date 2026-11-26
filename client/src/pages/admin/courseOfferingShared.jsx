// Pieces shared by the create and edit course offering pages.
import { useId } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ease } from '../../theme/nebulaMotion.jsx';
import { FieldError } from '../pageKit.jsx';

// The server's validation messages start with the field they are about, e.g.
// "instructors must be…", "eligibleGroups[0].major is required.", "slots[1].room is required."
// or "slot.endTime must be after startTime." These patterns only decide WHERE a message is shown
// (under its field); the messages and the validation are unchanged. Other messages (duplicates,
// room conflicts) stay in the summary at the top.
const FIELD_PATTERNS = [
  [/^instructors\b/, () => 'instructors'],
  [/^eligibleGroups\[(\d+)\]\.(major|semester)\b/, (match) => `eligibleGroups.${match[1]}.${match[2]}`],
  [/^slots\[(\d+)\]\.(type|groupNumber|day|startTime|endTime|room|maximumCapacity)\b/, (match) => `slots.${match[1]}.${match[2]}`],
  [/^slot\.(type|groupNumber|day|startTime|endTime|room|maximumCapacity)\b/, (match) => `slot.${match[1]}`]
];
const SLOT_FIELDS = ['type', 'groupNumber', 'day', 'startTime', 'endTime', 'room', 'maximumCapacity'];

function fieldKey(detail) {
  if (typeof detail !== 'string') return null;
  for (const [pattern, toKey] of FIELD_PATTERNS) {
    const match = detail.match(pattern);
    if (match) return toKey(match);
  }
  return null;
}

// { 'instructors': message, 'eligibleGroups.0.major': message, 'slots.1.room': message, … }
export function fieldErrorsFrom(error) {
  const byField = {};
  for (const detail of error?.details ?? []) {
    const key = fieldKey(detail);
    if (key) byField[key] = byField[key] ? `${byField[key]} ${detail}` : detail;
  }
  return byField;
}

// The messages for one slot editor: prefix "slots.0" (create page) or "slot" (edit page).
export function slotErrorsFrom(byField, prefix) {
  return Object.fromEntries(SLOT_FIELDS.filter((field) => byField[`${prefix}.${field}`]).map((field) => [field, byField[`${prefix}.${field}`]]));
}

// Rows that slide in when added and fade out when removed (transform + opacity only).
export function AnimatedList({ className, children }) {
  return <div className={className}><AnimatePresence initial={false}>{children}</AnimatePresence></div>;
}
export function AnimatedItem({ className, children }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      layout={!reduce}
      className={className}
      initial={reduce ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.2, ease } }}
      transition={{ duration: 0.28, ease }}
    >
      {children}
    </motion.div>
  );
}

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

// The summary at the top. With placeFields, messages that are shown under their field are left out
// here (a short line points to them instead).
export function ErrorAlert({ error, placeFields = false }) {
  if (!error) return null;
  const details = error.details ?? [];
  const shown = placeFields ? details.filter((detail) => !fieldKey(detail)) : details;
  const placedCount = details.length - shown.length;
  return (
    <div className="offering-alert offering-alert--error" role="alert">
      <p>{error.message}</p>
      {placedCount > 0 && <p>Check the {placedCount === 1 ? 'field' : 'fields'} marked below.</p>}
      {shown.length > 0 && (
        <ul>
          {shown.map((detail) => (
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
export function SlotEditor({ slot, title, assignedCount, onChange, children, errors = {} }) {
  const ids = useId();
  // Server messages for this slot, shown under the matching field (aria-invalid + described by).
  const invalid = (field) => (errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${ids}-${field}` } : {});
  const message = (field) => <FieldError id={`${ids}-${field}`} message={errors[field]} />;
  const typeInfo = SLOT_TYPES.find((t) => t.value === slot.type) ?? SLOT_TYPES[0];
  const minCapacity = Math.max(1, assignedCount ?? 0);

  return (
    <fieldset className={`offering-slot offering-slot--${slot.type}`}>
      <legend>{title ?? `${typeInfo.label} ${slot.groupNumber}`}</legend>
      <div className="offering-grid offering-grid--slot">
        <label className="offering-field">
          <span>Type</span>
          <select {...invalid('type')} value={slot.type} onChange={(e) => onChange('type', e.target.value)}>
            {SLOT_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
          {message('type')}
        </label>
        <label className="offering-field">
          <span>Group number</span>
          <input
            {...invalid('groupNumber')}
            required
            type="text"
            placeholder={`e.g. ${typeInfo.prefix}1`}
            value={slot.groupNumber}
            onChange={(e) => onChange('groupNumber', e.target.value)}
          />
          {message('groupNumber')}
        </label>
        <label className="offering-field">
          <span>Day</span>
          <select {...invalid('day')} value={slot.day} onChange={(e) => onChange('day', e.target.value)}>
            {DAYS.map((day) => (
              <option key={day} value={day}>
                {day}
              </option>
            ))}
          </select>
          {message('day')}
        </label>
        <label className="offering-field">
          <span>Starts</span>
          <input
            {...invalid('startTime')}
            required
            type="time"
            value={slot.startTime}
            onChange={(e) => onChange('startTime', e.target.value)}
          />
          {message('startTime')}
        </label>
        <label className="offering-field">
          <span>Ends</span>
          <input
            {...invalid('endTime')}
            required
            type="time"
            value={slot.endTime}
            onChange={(e) => onChange('endTime', e.target.value)}
          />
          {message('endTime')}
        </label>
        <label className="offering-field">
          <span>Room</span>
          <input
            {...invalid('room')}
            required
            type="text"
            placeholder="e.g. C7.301"
            value={slot.room}
            onChange={(e) => onChange('room', e.target.value)}
          />
          {message('room')}
        </label>
        <label className="offering-field">
          <span>Max capacity</span>
          <input
            {...invalid('maximumCapacity')}
            required
            type="number"
            min={minCapacity}
            value={slot.maximumCapacity}
            onChange={(e) => onChange('maximumCapacity', e.target.value)}
          />
          {message('maximumCapacity')}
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
            <th className="is-num">Capacity</th>
            <th className="is-num">Assigned</th>
            <th className="is-num">Remaining</th>
            {renderActions && <th aria-label="Actions" />}
          </tr>
        </thead>
        <tbody>
          {slots.map((slot) => (
            <tr key={slot._id}>
              <td data-label="Type">{capitalize(slot.type)}</td>
              <td data-label="Group">{slot.groupNumber}</td>
              <td data-label="Day">{slot.day}</td>
              <td data-label="Time">
                {slot.startTime}–{slot.endTime}
              </td>
              <td data-label="Room">{slot.room}</td>
              <td data-label="Capacity" className="is-num">{slot.maximumCapacity}</td>
              <td data-label="Assigned" className="is-num">{slot.assignedStudentCount}</td>
              <td data-label="Remaining" className="is-num">{slot.remainingCapacity}</td>
              {renderActions && <td className="offering-table__actions">{renderActions(slot)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
