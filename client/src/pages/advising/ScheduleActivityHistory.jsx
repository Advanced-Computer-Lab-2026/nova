import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';

export default function ScheduleActivityHistory({ token }) {
  const [studentId, setStudentId] = useState('');
  const [activities, setActivities] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function load(event, requestedPage = 1, append = false) {
    event?.preventDefault(); setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ page: String(requestedPage) });
      if (studentId.trim()) params.set('studentId', studentId.trim());
      const result = await apiRequest(`/schedule-activity?${params.toString()}`, { token });
      setActivities(current => append ? [...current, ...(result.activities || [])] : (result.activities || []));
      setPage(result.page || requestedPage);
      setHasMore(Boolean(result.hasMore));
    }
    catch (loadError) { setError(loadError.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [token]);
  return <section className="advising-panel schedule-activity-history" aria-labelledby="schedule-activity-title">
    <p className="requirement-label">Audit history</p><h2 id="schedule-activity-title">Schedule activity history</h2>
    <p>Review processing and reopening history across advising schedules.</p>
    <form className="lookup-form" onSubmit={load}><label className="visually-hidden" htmlFor="history-student-id">Filter by advising student ID</label><input id="history-student-id" value={studentId} onChange={e => setStudentId(e.target.value)} placeholder="Advising student ID, or leave blank for all"/><button className="primary-button" disabled={loading}>{loading ? 'Loading…' : 'View history'}</button></form>
    {error && <div className="notice error" role="alert">{error}</div>}
    {activities.length ? <><div className="schedule-activity-list">{activities.map(item => <article key={item._id}><div><strong>{item.action === 'processed' ? 'Schedule processed' : 'Schedule reopened'}</strong><span>Student {item.studentId} · Version {item.scheduleVersion}</span></div><p>{item.staffFullName} · {item.staffEmail} · {item.staffRole.replaceAll('_', ' ')}</p><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleString()}</time>{item.reopeningReason && <p>Reason: {item.reopeningReason}</p>}</article>)}</div>{hasMore && <button className="secondary-button" type="button" disabled={loading} onClick={() => load(undefined, page + 1, true)}>{loading ? 'Loading…' : 'Load more history'}</button>}</> : !loading && <p className="empty-state">No schedule activity has been recorded yet.</p>}
  </section>;
}
