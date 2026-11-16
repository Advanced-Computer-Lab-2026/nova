import React from 'react';
import WeeklyCalendar from './WeeklyCalendar.jsx';

const STATUS_LABELS = {
  draft: 'Draft',
  ready_for_student_review: 'Ready for student review',
  processed: 'Processed'
};

function formatTerm(term) {
  if (!term) return 'Unknown term';
  const season = term.season.charAt(0).toUpperCase() + term.season.slice(1);
  return `${season} ${term.academicYear}`;
}

// Shows one schedule: its term, group and status, the weekly calendar and the days off.
// `showStudent` adds the student's details (used when staff look a student up).
// `printStudent` adds them, and a list of course names, to the printed page only (req 49).
function ScheduleView({ schedule, showStudent = false, printStudent = false, onRemoveSlot, onChangeSlot, onRemoveCourse, mandatoryCourseIds = [] }) {
  const { student, daysOff } = schedule;

  return (
    <div className="schedule-view">
      {(showStudent || printStudent) && (
        <p className={showStudent ? 'schedule-student' : 'schedule-student print-only'}>
          <strong>{student.fullName}</strong>
          <span>ID {student.studentId}</span>
          <span>{student.major}, semester {student.currentSemester}</span>
          <span>{student.role === 'advising_student' ? 'Advising student' : 'Normal student'}</span>
        </p>
      )}

      <dl className="schedule-facts">
        <div><dt>Term</dt><dd>{formatTerm(schedule.term)}</dd></div>
        {schedule.groupNumber && <div><dt>Group</dt><dd>{schedule.groupNumber}</dd></div>}
        <div>
          <dt>Status</dt>
          <dd><span className={`status-pill is-${schedule.status}`}>{STATUS_LABELS[schedule.status] || schedule.status}</span></dd>
        </div>
        <div>
          <dt>Days off</dt>
          <dd>{daysOff.length ? daysOff.join(', ') : 'None'}</dd>
        </div>
      </dl>

      {schedule.issues?.length > 0 && (
        <div className="schedule-issues" role="note">
          <strong>
            {schedule.status === 'processed'
              ? 'This schedule has problems that need attention.'
              : 'This schedule is not complete yet, so the student cannot see it.'}
          </strong>
          <ul>{schedule.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
        </div>
      )}

      {schedule.courses.length > 0 ? (
        <>
          <WeeklyCalendar days={schedule.days} />
          {(onRemoveSlot || onChangeSlot || onRemoveCourse) && (
            <section className="assigned-slots" aria-label="Assigned course slots">
              <h3>{onRemoveCourse ? 'Courses and assigned slots' : 'Assigned slots'}</h3>
              {schedule.courses.map((course) => (
                <div className="assigned-course" key={course.courseId || course.code}>
                  <div className="assigned-course-heading">
                    <h4><span>{course.code}</span> {course.name}</h4>
                    {onRemoveCourse && mandatoryCourseIds.includes(String(course.courseId)) && (
                      <span className="mandatory-tag" title="Failed or unattended courses are mandatory">Mandatory</span>
                    )}
                    {onRemoveCourse && !mandatoryCourseIds.includes(String(course.courseId)) && (
                      <button type="button" className="remove-course-button" onClick={() => onRemoveCourse(course)}>
                        Remove course
                      </button>
                    )}
                  </div>
                  {course.slots.length ? course.slots.map((slot) => (
                    <div className="assigned-slot" key={slot.slotId}>
                      <p><strong>{slot.type}</strong><span>Group {slot.groupNumber}</span><span>{slot.day}, {slot.startTime}–{slot.endTime}</span><span>{slot.room}</span></p>
                      {(onChangeSlot || onRemoveSlot) && <div className="assigned-slot-actions">
                        {onChangeSlot && <button type="button" className="change-slot-button" onClick={() => onChangeSlot(course, slot)}>
                          Change slot
                        </button>}
                        {onRemoveSlot && <button type="button" className="remove-slot-button" onClick={() => onRemoveSlot(course, slot)}>
                          Remove slot
                        </button>}
                      </div>}
                    </div>
                  )) : <p className="empty-state">No slots are assigned to this course.</p>}
                </div>
              ))}
            </section>
          )}
          <ul className="week-legend" aria-label="Class types">
            <li className="is-lecture">Lecture</li>
            <li className="is-tutorial">Tutorial</li>
            <li className="is-lab">Lab</li>
          </ul>
          {printStudent && (
            <ul className="course-key print-only" aria-label="Courses">
              {schedule.courses.map((course) => (
                <li key={course.courseId || course.code}><strong>{course.code}</strong> {course.name}</li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <><p className="empty-state">Your draft is empty. Add courses and assign their slots to fill this calendar.</p><WeeklyCalendar days={schedule.days.map(day => ({ ...day, isDayOff: false }))} /></>
      )}
    </div>
  );
}

export default ScheduleView;
