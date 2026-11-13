import React, { useState } from 'react';
import CourseOfferingsView from './CourseOfferingsView.jsx';
import DuplicateCourseOfferings from './DuplicateCourseOfferings.jsx';

// Administrator offerings browser: view a term's offerings and their details (req 23) and
// duplicate offerings from a previous term into a target term (req 24).
// Publishing / unpublishing (req 27) is the CourseOfferingPublication page shown below it.
export default function CourseOfferingsPage({ session }) {
  const [terms, setTerms] = useState([]);
  const [currentTerm, setCurrentTerm] = useState(null);
  const [duplicating, setDuplicating] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="kit-page">
      {duplicating && (
        <DuplicateCourseOfferings
          session={session}
          terms={terms}
          initialTargetId={currentTerm?._id}
          onDone={() => setRefreshKey((key) => key + 1)}
          onClose={() => setDuplicating(false)}
        />
      )}
      <CourseOfferingsView
        session={session}
        refreshKey={refreshKey}
        onTermsLoaded={setTerms}
        onTermChange={setCurrentTerm}
        headerAction={!duplicating && (
          <button type="button" className="secondary-button" onClick={() => setDuplicating(true)}>Duplicate from previous term</button>
        )}
      />
    </div>
  );
}
