import React from 'react';
import AcademicHistory from './AcademicHistory.jsx';
import './academic.css';

// One place for a student's academic record, used by every role:
// - an advising student's own record:  <AcademicRecordPanel token card title="My academic history" />
// - inside the coordinator's student details (req 9) and the advisor's details (req 53):
//   <AcademicRecordPanel token studentId onBack? />
// The server decides who may see what; this component only displays it.
// Req 55 (transcript) will be added here next to the history.
function AcademicRecordPanel({ token, studentId = null, title, onBack, backLabel = '← Back', card = false }) {
  const content = (
    <>
      {onBack && (
        <button type="button" className="academic-back-button" onClick={onBack}>{backLabel}</button>
      )}
      {title && <h2 className="academic-title">{title}</h2>}
      <AcademicHistory token={token} studentId={studentId} />
    </>
  );

  return card
    ? <section className="auth-card academic-card">{content}</section>
    : <div className="academic-panel">{content}</div>;
}

export default AcademicRecordPanel;
