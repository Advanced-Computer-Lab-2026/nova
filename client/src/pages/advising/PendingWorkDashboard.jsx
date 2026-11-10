import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';

function GroupList({ title, groups }) {
  return <section className="pending-work-group"><h4>{title}</h4>{groups?.length ? <ul>{groups.map(group => <li key={group.name}><span>{group.name}</span><strong>{group.pending} pending / {group.count}</strong></li>)}</ul> : <p className="empty-state">No records.</p>}</section>;
}

export default function PendingWorkDashboard({ token }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    apiRequest('/coordinator/pending-work', { token })
      .then(result => { if (active) { setData(result); setError(''); } })
      .catch(fetchError => { if (active) setError(fetchError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);
  return <section className="advising-panel pending-work-dashboard" aria-labelledby="pending-work-title">
    <p className="requirement-label">Coordinator overview</p>
    <h3 id="pending-work-title">Pending work</h3>
    <p>See each student’s next step and requests awaiting a decision.</p>
    {error && <div className="notice error" role="alert">{error}</div>}
    {loading && <p role="status">Loading student workflows…</p>}
    {data && <>
      <div className="pending-work-summary"><span><strong>{data.summary.totalStudents}</strong> students</span><span><strong>{data.summary.pending}</strong> open workflows</span><span><strong>{data.summary.awaitingStudentReview}</strong> awaiting review</span><span><strong>{data.summary.awaitingRequests}</strong> awaiting requests</span></div>
      <div className="pending-work-groups"><GroupList title="By student type" groups={data.groups.studentType}/><GroupList title="By request type" groups={data.groups.requestType}/><GroupList title="By Advisor" groups={data.groups.advisor}/></div>
      {data.students?.length ? <div className="pending-work-table-wrap"><table className="pending-work-table"><thead><tr><th>Student</th><th>Type</th><th>Advisor</th><th>Workflow status</th><th>Blocking step / request</th><th>Last update</th></tr></thead><tbody>{data.students.map(student => <tr key={student.id}><td><strong>{student.fullName}</strong><small>{student.studentId || 'No student ID'} · {student.email}</small></td><td>{student.studentType}</td><td>{student.advisor?.fullName || 'Unassigned'}</td><td>{student.status}</td><td>{[student.blockingStep, student.requestType !== 'Schedule' ? student.requestType : null, ...(student.awaitingRequests || []).map(request => `${request.type}${request.courseCode ? ` · ${request.courseCode}` : ''} · ${request.status}`)].filter(Boolean).join(' · ') || '—'}</td><td>{student.updatedAt ? new Date(student.updatedAt).toLocaleString() : '—'}</td></tr>)}</tbody></table></div> : <p className="empty-state">No student workflows are available.</p>}
    </>}
  </section>;
}
