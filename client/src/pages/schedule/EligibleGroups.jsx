import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';

function EligibleGroups({ token }) {
  const [groups, setGroups] = useState([]);
  const [deadline, setDeadline] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function loadGroups() {
      setLoading(true);
      setError('');

      try {
        const result = await apiRequest('/student/schedule/eligible-groups', { token });
        if (!cancelled) {
          setGroups(result.groups || []);
          setDeadline(result.swapDeadline || '');
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadGroups();
    return () => { cancelled = true; };
  }, [token]);

  return (
    <section className="eligible-groups card">
      <div className="section-heading">
        <div>
          <p className="requirement-label">Requirement 34</p>
          <h2>Eligible groups</h2>
        </div>
        <span className="section-badge">Normal student</span>
      </div>

      {deadline && <p className="field-hint">Whole schedule swap deadline: {new Date(deadline).toLocaleString()}</p>}
      {loading && <p className="empty-state">Loading eligible groups…</p>}
      {error && <div className="notice error" role="alert">{error}</div>}

      {!loading && !error && (
        groups.length === 0 ? (
          <p className="empty-state">No other groups in this term have exactly the same courses.</p>
        ) : (
          <div className="group-list">
            {groups.map((group) => (
              <article className="group-card" key={group.templateId}>
                <header>
                  <h3>Group {group.groupNumber}</h3>
                  <span>{group.major} · Semester {group.semester}</span>
                </header>
                {group.courses.map((course, index) => (
                  <div className="course-header" key={`${group.templateId}-${course.courseCode}-${index}`}>
                    <strong>{course.courseCode}</strong>
                    <span>{course.courseName}</span>
                    <div className="slot-summary">
                      {course.slots.length
                        ? course.slots.map((slot) => (
                            <span key={`${course.courseCode}-${slot.type}-${slot.day}-${slot.startTime}`} className="slot-pill">
                              {slot.type} · {slot.day} · {slot.startTime}-{slot.endTime} · {slot.remainingCapacity} seats
                            </span>
                          ))
                        : <span>No slots available.</span>}
                    </div>
                  </div>
                ))}
              </article>
            ))}
          </div>
        )
      )}
    </section>
  );
}

export default EligibleGroups;
