import React from 'react';

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function formatHour(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:00`;
}

// Sessions that overlap in time (possible in a draft) are placed side by side.
function assignLanes(sessions) {
  const laneEnds = [];
  const placed = sessions.map((session) => {
    const start = toMinutes(session.startTime);
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = toMinutes(session.endTime);
    return { ...session, lane };
  });
  return placed.map((session) => ({ ...session, lanes: laneEnds.length }));
}

// Req 31: the weekly calendar. Each day is a column, classes are placed by their
// start and end times, and days without classes are marked as days off.
function WeeklyCalendar({ days }) {
  const sessions = days.flatMap((day) => day.sessions);
  const earliest = sessions.length ? Math.min(...sessions.map((s) => toMinutes(s.startTime))) : 8 * 60;
  const latest = sessions.length ? Math.max(...sessions.map((s) => toMinutes(s.endTime))) : 17 * 60;
  const rangeStart = Math.floor(earliest / 60) * 60;
  const rangeEnd = Math.ceil(latest / 60) * 60;

  const hours = [];
  for (let minute = rangeStart; minute <= rangeEnd; minute += 60) hours.push(minute);

  return (
    <div
      className="week"
      style={{
        '--week-days': days.length,
        '--week-minutes': rangeEnd - rangeStart,
        // Scale used when printing, so the whole week fits on one landscape page (req 49).
        '--print-ppm': `${Math.min(1.2, 460 / (rangeEnd - rangeStart)).toFixed(3)}px`
      }}
    >
      <div className="week-axis" aria-hidden="true">
        {hours.map((minute) => (
          <span key={minute} style={{ '--at': minute - rangeStart }}>{formatHour(minute)}</span>
        ))}
      </div>

      {days.map((day) => (
        <section className={day.isDayOff ? 'week-day is-off' : 'week-day'} key={day.day}>
          <h3 className="week-day-name">{day.day}</h3>
          <div className="week-day-body">
            {day.isDayOff ? (
              <p className="week-off">Day off</p>
            ) : (
              assignLanes(day.sessions).map((session) => (
                <article
                  className={`week-session is-${session.type}`}
                  key={session.slotId}
                  style={{
                    '--start': toMinutes(session.startTime) - rangeStart,
                    '--length': toMinutes(session.endTime) - toMinutes(session.startTime),
                    '--lane': session.lane,
                    '--lanes': session.lanes
                  }}
                  title={`${session.courseCode} ${session.courseName}`}
                >
                  <strong className="week-session-code">{session.courseCode}</strong>
                  <span className="week-session-name">{session.courseName}</span>
                  <span className="week-session-kind">
                    {TYPE_LABELS[session.type] || session.type} {session.groupNumber}
                  </span>
                  <span className="week-session-when">
                    <time>{session.startTime}</time> to <time>{session.endTime}</time>
                  </span>
                  <span className="week-session-room">Room {session.room}</span>
                </article>
              ))
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

export default WeeklyCalendar;
