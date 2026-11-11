import React from 'react';

function CalendarPanel({ status, busy, message, error, onConnect, onSync, onDisconnect }) {
  return (
    <section className="dashboard-section" aria-labelledby="calendar-title">
      <h2 id="calendar-title">Calendar sync</h2>
      <p className="section-hint">Connect Google Calendar with OAuth. NOVA never asks for your calendar password. Only your processed schedule is synced as recurring events during the teaching period.</p>
      {message && <div className="notice success" role="status">{message}</div>}
      {error && <div className="notice error" role="alert">{error}</div>}
      {!status && <div className="profile-skeleton" aria-label="Checking calendar connection"><span /><span /></div>}
      {status && !status.configured && <p className="empty-state">Google Calendar connection is not configured for this NOVA deployment.</p>}
      {status?.connected && <p className="connection-status"><i className="status-dot" aria-hidden="true" />Connected to Google Calendar{status.lastSyncedAt ? ` · Last synced ${new Date(status.lastSyncedAt).toLocaleString()}` : ''}</p>}
      {status?.configured && <div className="calendar-actions">
        {!status.connected && <button type="button" className="primary-button" onClick={onConnect} disabled={busy}>{busy ? 'Opening Google…' : 'Connect Google Calendar'}</button>}
        {status.connected && <><button type="button" className="primary-button" onClick={onSync} disabled={busy}>{busy ? 'Syncing…' : 'Sync processed schedule'}</button><button type="button" className="text-button" onClick={onDisconnect} disabled={busy}>Disconnect</button></>}
      </div>}
    </section>
  );
}

function PendingWorkPanel({ data, search, setSearch, studentType, setStudentType, requestType, setRequestType, advisor, setAdvisor, loading, error }) {
  return (
    <section className="dashboard-section" aria-labelledby="pending-work-title">
      <h2 id="pending-work-title">Pending work <span className="count-pill">{data?.summary?.pending ?? '—'} open</span></h2>
      <p className="section-hint">Student workflow status is derived from saved schedule and request activity.</p>
      {error && <div className="notice error" role="alert">{error}</div>}
      <div className="pending-filters">
        <label><span className="visually-hidden">Search students</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search student ID, name, or email" /></label>
        <label><span className="visually-hidden">Filter by student type</span><select value={studentType} onChange={event => setStudentType(event.target.value)}><option value="">All student types</option><option>Normal Student</option><option>Advising Student</option></select></label>
        <label><span className="visually-hidden">Filter by request type</span><select value={requestType} onChange={event => setRequestType(event.target.value)}><option value="">All request types</option>{data?.groups?.requestType?.map(group => <option key={group.name}>{group.name}</option>)}</select></label>
        <label><span className="visually-hidden">Filter by Advisor</span><select value={advisor} onChange={event => setAdvisor(event.target.value)}><option value="">All Advisors</option>{data?.groups?.advisor?.filter(group => group.name !== 'Unassigned').map(group => <option key={group.name} value={group.name}>{group.name}</option>)}</select></label>
      </div>
      {data && <div className="work-summary" aria-label="Pending work totals"><span><strong>{data.summary.totalStudents}</strong> students</span><span><strong>{data.summary.pending}</strong> open workflows</span><span><strong>{data.summary.awaitingStudentReview}</strong> ready for review</span><span><strong>{data.summary.awaitingRequests}</strong> requests awaiting action</span></div>}
      {loading && !data && <div className="profile-skeleton" aria-label="Loading pending work"><span /><span /><span /></div>}
      {data?.students?.length ? <div className="pending-table-wrap"><table className="pending-table"><thead><tr><th>Student</th><th>Type</th><th>Advisor</th><th>Workflow</th><th>Blocking step / requests</th><th>Updated</th></tr></thead><tbody>{data.students.map(item => <tr key={item.id}><td><strong>{item.fullName}</strong><small>{item.studentId} · {item.email}</small></td><td>{item.studentType}</td><td>{item.advisor?.fullName || 'Unassigned'}</td><td>{item.status}</td><td>{item.blockingStep || '—'}{item.awaitingRequests?.map(request => <small key={request.id}>{request.type}{request.courseCode ? ` · ${request.courseCode}${request.courseName ? ` — ${request.courseName}` : ''}` : ''} · {request.status}</small>)}</td><td>{item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div> : data && <p className="empty-state">No students match these filters.</p>}
      {data && <div className="pending-groups"><div><h3>By student type</h3>{data.groups.studentType.map(group => <p key={group.name}>{group.name}<strong>{group.count}</strong></p>)}</div><div><h3>By request type</h3>{data.groups.requestType.map(group => <p key={group.name}>{group.name}<strong>{group.count}</strong></p>)}</div><div><h3>By Advisor</h3>{data.groups.advisor.map(group => <p key={group.name}>{group.name}<strong>{group.count}</strong></p>)}</div></div>}
    </section>
  );
}

function ActivityPanel({ activities, studentId, setStudentId, cursor, hasMore, loading, error, onLoad }) {
  return (
    <section className="dashboard-section" aria-labelledby="schedule-activity-title">
      <h2 id="schedule-activity-title">Schedule activity history</h2>
      <p className="section-hint">Processing and reopening actions are recorded with the schedule version and staff member.</p>
      {error && <div className="notice error" role="alert">{error}</div>}
      <form className="lookup-form activity-lookup" onSubmit={onLoad}>
        <label className="visually-hidden" htmlFor="activity-student-id">Filter by advising student ID</label>
        <input id="activity-student-id" value={studentId} onChange={event => setStudentId(event.target.value)} placeholder="Student ID, or leave blank for all" />
        <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Loading…' : 'View history'}</button>
      </form>
      {activities.length ? <div className="activity-list">{activities.map(item => <article className="activity-item" key={item._id}><div><strong>{item.action === 'processed' ? 'Schedule processed' : 'Schedule reopened'}</strong><span>Student {item.studentId} · Version {item.scheduleVersion}</span></div><p>{item.staffFullName} · {item.staffEmail} · {item.staffRole.replaceAll('_', ' ')}</p><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleString()}</time>{item.reopeningReason && <p className="activity-reason">Reason: {item.reopeningReason}</p>}</article>)}</div> : !loading && <p className="empty-state">No processing or reopening activity has been recorded yet.</p>}
      {hasMore && <button className="text-button" type="button" onClick={() => onLoad(undefined, cursor)} disabled={loading}>{loading ? 'Loading…' : 'Load more history'}</button>}
    </section>
  );
}

export default function MemberOnePanels(props) {
  const role = props.session.user.role;
  return <div className="member-one-panels">
    {['normal_student', 'advising_student'].includes(role) && <CalendarPanel {...props.calendar} />}
    {role === 'coordinator' && <PendingWorkPanel {...props.pending} />}
    {['coordinator', 'administrator'].includes(role) && <ActivityPanel {...props.activity} />}
  </div>;
}
