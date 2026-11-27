import { useEffect, useState } from 'react';
import { Check, Clock } from 'lucide-react';
import { apiRequest } from '../../api/apiClient.js';
import { EmptyState, formatDateTime, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './eligibleGroups.css';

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
    <section className="eligible-groups card" aria-labelledby="eligible-groups-title">
      <div className="eg-heading">
        <div>
          <h2 id="eligible-groups-title">Groups you could swap into</h2>
          <p className="field-hint">Other groups this term with exactly the same courses as yours.</p>
        </div>
        {deadline && (
          <span className="eg-deadline"><Clock size={14} aria-hidden="true" /> Swap deadline {formatDateTime(deadline)}</span>
        )}
      </div>

      {loading && <Skeleton lines={3} label="Loading eligible groups" />}
      {error && <div className="notice error" role="alert">The groups could not be loaded: {error}</div>}

      {!loading && !error && (
        groups.length === 0 ? (
          <EmptyState title="No group has the same courses as yours">
            A whole-schedule swap is only possible between groups with identical courses, so there is nothing to swap into this term.
          </EmptyState>
        ) : (
          <div className="eg-list">
            {groups.map((group) => {
              const seats = Math.min(...group.courses.flatMap((course) => course.slots.map((slot) => slot.remainingCapacity)));
              return (
                <article className="eg-card" key={group.templateId}>
                  <header>
                    <h3>Group {group.groupNumber}</h3>
                    <span className="eg-meta">{group.major} · Semester {group.semester}</span>
                    <span className="eg-pills">
                      <span className="eg-pill is-match"><Check size={12} strokeWidth={3} aria-hidden="true" /> Same courses</span>
                      {Number.isFinite(seats) && (
                        <span className={`eg-pill ${seats <= 3 ? 'is-low' : 'is-ok'}`} title="The fewest seats left in any of this group's sessions">
                          {seats} seat{seats === 1 ? '' : 's'} left
                        </span>
                      )}
                    </span>
                  </header>
                  {[...group.courses].sort((a, b) => String(a.courseCode).localeCompare(String(b.courseCode))).map((course, index) => (
                    <div className="eg-course" key={`${group.templateId}-${course.courseCode}-${index}`}>
                      <strong>{course.courseCode}</strong>
                      <span>{course.courseName}</span>
                      <div className="eg-slots">
                        {course.slots.length
                          ? course.slots.map((slot) => (
                              <span key={`${course.courseCode}-${slot.type}-${slot.day}-${slot.startTime}`} className={`eg-slot is-${slot.type}`}>
                                <b>{slot.type}</b> {slot.day.slice(0, 3)} {slot.startTime}–{slot.endTime}
                              </span>
                            ))
                          : <span className="field-hint">No sessions available.</span>}
                      </div>
                    </div>
                  ))}
                </article>
              );
            })}
          </div>
        )
      )}
    </section>
  );
}

export default EligibleGroups;
