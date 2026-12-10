import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { studyGroups as api } from '../../api/sprint3.js';
import { BusyButton, EmptyState, FieldError, Pill, Skeleton } from '../pageKit.jsx';
import { FormDialog, Tabs, formatCampusDate, timeRange, todayInput } from '../sprint3Kit.jsx';

const EMPTY_FORM = { courseId: '', title: '', location: '', date: '', startTime: '', endTime: '' };

// Feature 3: study groups for the student's current courses, with a clash check against the
// student's schedule.
export default function StudyGroups({ session }) {
  const token = session.token;
  const [tab, setTab] = useState('browse');
  const [courses, setCourses] = useState([]);
  const [groups, setGroups] = useState([]);
  const [sessions, setSessions] = useState({ planned: [], skipped: [] });
  const [courseFilter, setCourseFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [clash, setClash] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, mine] = await Promise.all([api.list(token, courseFilter), api.mySessions(token)]);
      setGroups(list.groups);
      setCourses(list.courses);
      setSessions(mine);
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [token, courseFilter]);
  useEffect(() => { load(); }, [load]);

  async function join(group, skipSession = false) {
    setBusyId(group.id);
    try {
      const result = await api.join(token, group.id, skipSession);
      toast.success(result.message);
      setClash(null);
      await load();
    } catch (error) {
      if (error.status === 409 && error.response?.code === 'SCHEDULE_CLASH') setClash({ group, clashes: error.response.clashes });
      else toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSession(group, attend) {
    setBusyId(group.id);
    try {
      const result = attend ? await api.attend(token, group.id) : await api.skip(token, group.id);
      toast.success(result.message);
      await load();
    } catch (error) {
      if (error.response?.clashes?.length) setClash({ group, clashes: error.response.clashes, attendOnly: true });
      else toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  }

  const tabs = [
    { value: 'browse', label: 'Browse groups', count: groups.length },
    { value: 'mine', label: 'My sessions', count: sessions.planned.length + sessions.skipped.length }
  ];

  function renderGroup(group) {
    const member = group.membership;
    return (
      <article key={group.id} className="s3-card">
        <div className="s3-inline" style={{ justifyContent: 'space-between' }}>
          <Pill tone="info">{group.course?.code}</Pill>
          {member ? (member.attending ? <Pill tone="success">On my schedule</Pill> : <Pill tone="warning">Member · session skipped</Pill>) : null}
        </div>
        <h3>{group.title || `${group.course?.code} study group`}</h3>
        <p>{group.course?.name}</p>
        <dl className="s3-meta">
          <div><dt>Date</dt><dd>{formatCampusDate(group.date)}</dd></div>
          <div><dt>Time</dt><dd>{timeRange(group.startTime, group.endTime)}</dd></div>
          <div><dt>Place</dt><dd>{group.location}</dd></div>
          <div><dt>Organizer</dt><dd>{group.isOrganizer ? 'You' : group.organizer?.fullName}</dd></div>
          <div><dt>Members</dt><dd>{group.memberCount} ({group.attendingCount} attending)</dd></div>
        </dl>
        <div className="kit-actions">
          {group.started ? <Pill tone="muted">Started</Pill> : !member ? (
            <BusyButton type="button" busy={busyId === group.id} busyLabel="Checking" onClick={() => join(group)}>Join group</BusyButton>
          ) : member.attending ? (
            <button type="button" className="secondary-button" disabled={busyId === group.id} onClick={() => toggleSession(group, false)}>Skip this session</button>
          ) : (
            <button type="button" className="secondary-button" disabled={busyId === group.id} onClick={() => toggleSession(group, true)}>Add back to my schedule</button>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="kit-page s3-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Study groups</p>
          <h1>Study groups</h1>
          <p className="kit-hint">Meet classmates from your current courses. Joining checks your schedule first and adds the session when you are free.</p>
        </div>
        <div className="kit-header-actions">
          <button type="button" className="primary-button" onClick={() => setCreating(true)} disabled={courses.length === 0}>New study group</button>
        </div>
      </header>

      <div className="kit-toolbar s3-inline" style={{ justifyContent: 'space-between' }}>
        <Tabs tabs={tabs} value={tab} onChange={setTab} label="Study group views" />
        {tab === 'browse' && courses.length > 0 && (
          <div className="kit-field" style={{ minWidth: 240, margin: 0 }}>
            <label htmlFor="sg-course" className="visually-hidden">Course</label>
            <select id="sg-course" value={courseFilter} onChange={(event) => setCourseFilter(event.target.value)}>
              <option value="">All my courses</option>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}
            </select>
          </div>
        )}
      </div>

      {loadError && <div className="notice error" role="alert">Study groups could not be loaded: {loadError} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>}
      {loading && <section className="kit-card"><Skeleton rows lines={3} label="Loading study groups" /></section>}

      {!loading && !loadError && courses.length === 0 && (
        <section className="kit-card"><EmptyState title="No current courses">Study groups are available once you have a schedule for the current term.</EmptyState></section>
      )}

      {!loading && courses.length > 0 && tab === 'browse' && (
        <section className="kit-card" aria-labelledby="sg-browse-title">
          <div className="kit-card-heading"><h2 id="sg-browse-title">Upcoming groups for my courses</h2></div>
          {groups.length === 0
            ? <EmptyState title="No groups yet" action={<button type="button" className="primary-button" onClick={() => setCreating(true)}>Create the first one</button>}>Nobody has planned a session for these courses yet.</EmptyState>
            : <div className="s3-cards">{groups.map(renderGroup)}</div>}
        </section>
      )}

      {!loading && tab === 'mine' && (
        <>
          <section className="kit-card" aria-labelledby="sg-planned-title">
            <div className="kit-card-heading"><h2 id="sg-planned-title">On my schedule</h2></div>
            {sessions.planned.length === 0 ? <p className="s3-muted">No planned sessions.</p> : <div className="s3-cards">{sessions.planned.map(renderGroup)}</div>}
          </section>
          <section className="kit-card" aria-labelledby="sg-skipped-title">
            <div className="kit-card-heading"><h2 id="sg-skipped-title">Skipped sessions (still a member)</h2></div>
            {sessions.skipped.length === 0 ? <p className="s3-muted">You have not skipped any sessions.</p> : <div className="s3-cards">{sessions.skipped.map(renderGroup)}</div>}
          </section>
        </>
      )}

      {creating && <CreateGroupDialog token={token} courses={courses} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />}

      {clash && (
        <FormDialog title="This session clashes with your schedule" onClose={() => setClash(null)} busy={busyId === clash.group.id}>
          <p>{clash.group.title || clash.group.course?.code} on {formatCampusDate(clash.group.date)}, {timeRange(clash.group.startTime, clash.group.endTime)} overlaps:</p>
          <ul className="s3-clash-list">
            {clash.clashes.map((item) => <li key={`${item.label}-${item.startTime}`}><strong>{item.label}</strong> · {timeRange(item.startTime, item.endTime)}</li>)}
          </ul>
          <p className="s3-muted" style={{ marginTop: 12 }}>
            {clash.attendOnly ? 'Free that time first, then add the session back.' : 'You can still join the group and skip this session; it will not be added to your schedule.'}
          </p>
          <div className="kit-actions">
            <button type="button" className="secondary-button" onClick={() => setClash(null)}>{clash.attendOnly ? 'Close' : 'Cancel'}</button>
            {!clash.attendOnly && <BusyButton type="button" busy={busyId === clash.group.id} busyLabel="Joining" onClick={() => join(clash.group, true)}>Join and skip this session</BusyButton>}
          </div>
        </FormDialog>
      )}
    </div>
  );
}

function CreateGroupDialog({ token, courses, onClose, onCreated }) {
  const [form, setForm] = useState({ ...EMPTY_FORM, courseId: courses[0]?.id ?? '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const result = await api.create(token, form);
      if (result.clashes?.length) toast.warning(`Study group created. It clashes with ${result.clashes.map((item) => item.label).join(', ')}, so it was not added to your schedule. You are still a member.`);
      else toast.success(result.message);
      onCreated();
    } catch (error) {
      setErrors({ ...(error.response?.fields ?? {}), form: error.response?.fields ? '' : error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog title="New study group" onClose={onClose} busy={busy}>
      <form onSubmit={submit} noValidate>
        {errors.form && <div className="notice error" role="alert">{errors.form}</div>}
        <div className="kit-form-grid">
          <div className="kit-field">
            <label htmlFor="sg-new-course">Course</label>
            <select id="sg-new-course" value={form.courseId} onChange={set('courseId')}>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}
            </select>
            <FieldError message={errors.courseId} />
          </div>
          <div className="kit-field">
            <label htmlFor="sg-new-title">Title (optional)</label>
            <input id="sg-new-title" value={form.title} onChange={set('title')} maxLength={80} placeholder="e.g. Midterm revision" />
          </div>
          <div className="kit-field">
            <label htmlFor="sg-new-location">Location</label>
            <input id="sg-new-location" value={form.location} onChange={set('location')} maxLength={120} placeholder="e.g. Library, B2" aria-invalid={Boolean(errors.location)} />
            <FieldError message={errors.location} />
          </div>
          <div className="kit-field">
            <label htmlFor="sg-new-date">Date</label>
            <input id="sg-new-date" type="date" min={todayInput()} value={form.date} onChange={set('date')} aria-invalid={Boolean(errors.date)} />
            <FieldError message={errors.date} />
          </div>
          <div className="kit-field">
            <label htmlFor="sg-new-start">Start time</label>
            <input id="sg-new-start" type="time" value={form.startTime} onChange={set('startTime')} aria-invalid={Boolean(errors.startTime)} />
            <FieldError message={errors.startTime} />
          </div>
          <div className="kit-field">
            <label htmlFor="sg-new-end">End time</label>
            <input id="sg-new-end" type="time" value={form.endTime} onChange={set('endTime')} aria-invalid={Boolean(errors.endTime)} />
            <FieldError message={errors.endTime} />
          </div>
        </div>
        <div className="kit-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button>
          <BusyButton type="submit" busy={busy} busyLabel="Creating">Create group</BusyButton>
        </div>
      </form>
    </FormDialog>
  );
}
