import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { CountUp } from '../../theme/nebulaMotion.jsx';
import '../dashboard/dashboard.css';

const meterWidth = (value, max) => `${max ? Math.max(4, Math.round((value / max) * 100)) : 0}%`;

function GroupList({ title, groups }) {
  return <section className="pending-work-group"><h3>{title}</h3>{groups?.length ? <ul>{groups.map(group => <li key={group.name}><span>{group.name}</span><strong>{group.pending} pending / {group.count}</strong><span className="meter-bar" aria-hidden="true"><i style={{ width: meterWidth(group.pending, group.count) }} /></span></li>)}</ul> : <p className="empty-state">No records.</p>}</section>;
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
    {loading && <div className="profile-skeleton" role="status" aria-label="Loading student workflows"><span /><span /><span /></div>}
    {data && <>
      <div className="work-meters"><div className="work-meter"><strong><CountUp value={data.summary.totalStudents} /></strong><span>students</span></div><div className="work-meter"><strong><CountUp value={data.summary.pending} /></strong><span>open workflows</span><span className="meter-bar" aria-hidden="true"><i style={{ width: meterWidth(data.summary.pending, data.summary.totalStudents) }} /></span></div><div className="work-meter"><strong><CountUp value={data.summary.awaitingStudentReview} /></strong><span>awaiting review</span><span className="meter-bar" aria-hidden="true"><i style={{ width: meterWidth(data.summary.awaitingStudentReview, data.summary.totalStudents) }} /></span></div><div className="work-meter"><strong><CountUp value={data.summary.awaitingRequests} /></strong><span>awaiting requests</span><span className="meter-bar" aria-hidden="true"><i style={{ width: meterWidth(data.summary.awaitingRequests, data.summary.totalStudents) }} /></span></div></div>
      <div className="pending-work-groups group-meters"><GroupList title="By student type" groups={data.groups.studentType}/><GroupList title="By request type" groups={data.groups.requestType}/><GroupList title="By Advisor" groups={data.groups.advisor}/></div>
      {data.students?.length ? <div className="pending-work-table-wrap"><table className="pending-work-table"><thead><tr><th>Student</th><th>Type</th><th>Advisor</th><th>Workflow status</th><th>Blocking step / request</th><th>Last update</th></tr></thead><tbody>{data.students.map(student => <tr key={student.id}><td className="pending-student-cell"><strong>{student.fullName}</strong><small>{student.studentId || 'No student ID'} · {student.email}</small></td><td data-label="Type" className="pending-nowrap">{student.studentType}</td><td data-label="Advisor">{student.advisor?.fullName || 'Unassigned'}</td><td data-label="Workflow status" className="pending-nowrap">{student.status}</td><td data-label="Blocking step / request">{[student.blockingStep, student.requestType !== 'Schedule' ? student.requestType : null, ...(student.awaitingRequests || []).map(request => `${request.type}${request.courseCode ? ` · ${request.courseCode}` : ''} · ${request.status}`)].filter(Boolean).join(' · ') || '—'}</td><td data-label="Last update">{student.updatedAt ? new Date(student.updatedAt).toLocaleString() : '—'}</td></tr>)}</tbody></table></div> : <p className="empty-state">No student workflows are available.</p>}
    </>}
  </section>;
}
