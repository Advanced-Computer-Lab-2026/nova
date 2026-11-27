import React from 'react';
import { CalendarSync, ClipboardList, History } from 'lucide-react';
import { FilterBar, FilterField } from '../../AdvisorStudents.jsx';
import './dashboard.css';

// Student types as stored (the filter value) with sentence-case labels.
const STUDENT_TYPES = [['Normal Student', 'Normal student'], ['Advising Student', 'Advising student']];

const meterWidth = (value, max) => `${max ? Math.max(4, Math.round((value / max) * 100)) : 0}%`;

function CalendarPanel({ status, busy, message, error, onConnect, onSync, onDisconnect }) {
  return (
    <section className="dashboard-section" aria-labelledby="calendar-title">
      <div className="calendar-card">
        <span className="calendar-card-icon" aria-hidden="true"><CalendarSync size={24} strokeWidth={1.6} /></span>
        <div>
          <h2 id="calendar-title">Calendar sync</h2>
          <p className="section-hint">Connect Google Calendar with OAuth. NOVA never asks for your calendar password. Only your processed schedule is synced as recurring events during the teaching period.</p>
          {message && <div className="notice success" role="status">{message}</div>}
          {error && <div className="notice error" role="alert">{error}</div>}
          {!status && <div className="profile-skeleton" aria-label="Checking calendar connection"><span /><span /></div>}
          {status && !status.configured && <p className="calendar-card-status"><span className="nb-pill is-warning">Not configured</span>Google Calendar connection is not configured for this NOVA deployment.</p>}
          {status?.configured && status.connected && <p className="calendar-card-status"><span className="nb-pill is-success">Connected</span>Google Calendar{status.lastSyncedAt ? ` · Last synced ${new Date(status.lastSyncedAt).toLocaleString()}` : ''}</p>}
          {status?.configured && !status.connected && <p className="calendar-card-status"><span className="nb-pill">Not connected</span></p>}
          {status?.configured && <div className="calendar-actions">
            {!status.connected && <button type="button" className="primary-button" onClick={onConnect} disabled={busy}>{busy && <span className="orbit-spinner" aria-hidden="true" />}{busy ? 'Opening Google…' : 'Connect Google Calendar'}</button>}
            {status.connected && <><button type="button" className="primary-button" onClick={onSync} disabled={busy}>{busy && <span className="orbit-spinner" aria-hidden="true" />}{busy ? 'Syncing…' : 'Sync processed schedule'}</button><button type="button" className="text-button" onClick={onDisconnect} disabled={busy}>Disconnect</button></>}
          </div>}
        </div>
      </div>
    </section>
  );
}

function GroupMeters({ title, groups }) {
  const max = Math.max(0, ...groups.map((group) => group.count));
  return (
    <div>
      <h3>{title}</h3>
      <ul>{groups.map((group) => (
        <li key={group.name}><span>{group.name}</span><strong>{group.count}</strong><span className="meter-bar" aria-hidden="true"><i style={{ width: meterWidth(group.count, max) }} /></span></li>
      ))}</ul>
    </div>
  );
}

// Coordinator: pending work. The four totals are shown in the dashboard's stat row; here the search,
// one "Filters (n)" button (same four filters, same setters, same values) and the table.
export function PendingWorkPanel({ data, search, setSearch, studentType, setStudentType, requestType, setRequestType, advisor, setAdvisor, loading, error }) {
  const chips = [
    studentType && { name: 'studentType', text: `Student type: ${STUDENT_TYPES.find(([value]) => value === studentType)?.[1] ?? studentType}` },
    requestType && { name: 'requestType', text: `Request type: ${requestType}` },
    advisor && { name: 'advisor', text: `Advisor: ${advisor}` }
  ].filter(Boolean);
  const setters = { studentType: setStudentType, requestType: setRequestType, advisor: setAdvisor };
  function clearAll() { setSearch(''); setStudentType(''); setRequestType(''); setAdvisor(''); }
  return (
    <section className="dashboard-section pending-work-panel" aria-labelledby="pending-work-title">
      <h2 id="pending-work-title"><ClipboardList size={22} strokeWidth={1.6} aria-hidden="true" />Pending work <span className="count-pill">{data?.summary?.pending ?? '—'} open</span></h2>
      <p className="section-hint">Student workflow status is derived from saved schedule and request activity.</p>
      {error && <div className="notice error" role="alert">{error}</div>}
      <FilterBar
        id="pending-work-filters" label="Search and filters" panelTitle="Filter pending work"
        searchLabel="Search students" searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search student ID, name or email"
        activeCount={chips.length} chips={chips} onRemoveChip={name => setters[name]('')}
        onClearAll={clearAll} canClear={Boolean(search || studentType || requestType || advisor)}
      >
        <FilterField id="pending-student-type" label="Student type" active={Boolean(studentType)}>
          <select id="pending-student-type" value={studentType} onChange={event => setStudentType(event.target.value)}><option value="">All student types</option>{STUDENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </FilterField>
        <FilterField id="pending-request-type" label="Request type" active={Boolean(requestType)}>
          <select id="pending-request-type" value={requestType} onChange={event => setRequestType(event.target.value)}><option value="">All request types</option>{data?.groups?.requestType?.map(group => <option key={group.name} value={group.name}>{group.name}</option>)}</select>
        </FilterField>
        <FilterField id="pending-advisor" label="Advisor" active={Boolean(advisor)}>
          <select id="pending-advisor" value={advisor} onChange={event => setAdvisor(event.target.value)}><option value="">All advisors</option>{data?.groups?.advisor?.filter(group => group.name !== 'Unassigned').map(group => <option key={group.name} value={group.name}>{group.name}</option>)}</select>
        </FilterField>
      </FilterBar>
      {loading && !data && <div className="profile-skeleton" aria-label="Loading pending work"><span /><span /><span /></div>}
      {data?.students?.length ? <div className="pending-table-wrap"><table className="pending-table"><thead><tr><th>Student</th><th>Type</th><th>Advisor</th><th>Workflow</th><th>Blocking step / requests</th><th>Updated</th></tr></thead><tbody>{data.students.map(item => <tr key={item.id}><td className="pending-student-cell"><strong>{item.fullName}</strong><small className="pending-email" title={item.email}>{item.studentId} · {item.email}</small></td><td data-label="Type" className="pending-nowrap">{item.studentType}</td><td data-label="Advisor" className="pending-nowrap">{item.advisor?.fullName || 'Unassigned'}</td><td data-label="Workflow" className="pending-nowrap">{item.status}</td><td data-label="Blocking step / requests">{item.blockingStep || '—'}{item.awaitingRequests?.map(request => <small key={request.id}>{request.type}{request.courseCode ? ` · ${request.courseCode}${request.courseName ? ` — ${request.courseName}` : ''}` : ''} · {request.status}</small>)}</td><td data-label="Updated" className="pending-nowrap">{item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div> : data && <p className="empty-state">No students match these filters.</p>}
      {data && <div className="group-meters"><GroupMeters title="By student type" groups={data.groups.studentType} /><GroupMeters title="By request type" groups={data.groups.requestType} /><GroupMeters title="By Advisor" groups={data.groups.advisor} /></div>}
    </section>
  );
}

export function ActivityPanel({ activities, studentId, setStudentId, cursor, hasMore, loading, error, onLoad }) {
  return (
    <section className="dashboard-section" aria-labelledby="schedule-activity-title">
      <h2 id="schedule-activity-title"><History size={22} strokeWidth={1.6} aria-hidden="true" />Schedule activity history</h2>
      <p className="section-hint">Processing and reopening actions are recorded with the schedule version and staff member.</p>
      {error && <div className="notice error" role="alert">{error}</div>}
      <form className="lookup-form activity-lookup" onSubmit={onLoad}>
        <label className="visually-hidden" htmlFor="activity-student-id">Filter by advising student ID</label>
        <input id="activity-student-id" value={studentId} onChange={event => setStudentId(event.target.value)} placeholder="Student ID, or leave blank for all" />
        <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Loading…' : 'View history'}</button>
      </form>
      {activities.length ? <ol className="activity-timeline">{activities.map(item => <li className={item.action === 'processed' ? 'is-processed' : 'is-reopened'} key={item._id}>
        <div className="activity-head"><strong>{item.action === 'processed' ? 'Schedule processed' : 'Schedule reopened'}</strong><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleString()}</time></div>
        <span>Student {item.studentId} · Version {item.scheduleVersion}</span>
        <p>{item.staffFullName} · {item.staffEmail} · {item.staffRole.replaceAll('_', ' ')}</p>
        {item.reopeningReason && <p className="activity-reason">Reason: {item.reopeningReason}</p>}
      </li>)}</ol> : !loading && <p className="empty-state">No processing or reopening activity has been recorded yet.</p>}
      {hasMore && <button className="text-button" type="button" onClick={() => onLoad(undefined, cursor)} disabled={loading}>{loading ? 'Loading…' : 'Load more history'}</button>}
    </section>
  );
}

// Under the student dashboard: calendar sync. Staff panels (pending work, schedule activity) are now
// placed inside the staff dashboard layout (WorkspaceDashboard), with the same role rules.
export default function MemberOnePanels(props) {
  const role = props.session.user.role;
  if (!['normal_student', 'advising_student'].includes(role)) return null;
  return <div className="member-one-panels">
    <CalendarPanel {...props.calendar} />
  </div>;
}
