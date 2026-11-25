import React, { useState } from 'react';
import AcademicHistory from './AcademicHistory.jsx';
import Transcript from './Transcript.jsx';
import MyExitExams from '../exitExams/MyExitExams.jsx';
import MyGraduationPlan from '../graduation/MyGraduationPlan.jsx';
import './academic.css';

const TABS = [
  { id: 'history', label: 'Academic history' }, // req 54
  { id: 'transcript', label: 'Transcript' } // req 55
];

// One place for a student's academic record, used by every role:
// - an advising student's own record:  <AcademicRecordPanel token card title="My academic history" />
// - inside the coordinator's student details (req 9) and the advisor's details (req 53):
//   <AcademicRecordPanel token studentId onBack? />
// The server decides who may see what; this component only displays it.
function AcademicRecordPanel({ token, studentId = null, title, onBack, backLabel = '← Back', card = false }) {
  const [tab, setTab] = useState('history');

  const content = (
    <>
      {onBack && (
        <button type="button" className="secondary-button academic-back-button" onClick={onBack}>{backLabel}</button>
      )}
      {title && <h2 className="academic-title">{title}</h2>}
      {/* Req 115: the advising student's own exit-exam requests (own record only; hidden when none). */}
      {card && !studentId && <MyExitExams token={token} />}
      {/* Req 114: the advising student's accepted graduation plan (own record only). */}
      {card && !studentId && <MyGraduationPlan token={token} />}
      <div className="academic-tabs" role="tablist" aria-label="Academic record">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? 'is-active' : undefined}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'history'
        ? <AcademicHistory token={token} studentId={studentId} />
        : <Transcript token={token} studentId={studentId} />}
    </>
  );

  return card
    ? <section className="auth-card academic-card">{content}</section>
    : <div className="academic-panel">{content}</div>;
}

export default AcademicRecordPanel;
