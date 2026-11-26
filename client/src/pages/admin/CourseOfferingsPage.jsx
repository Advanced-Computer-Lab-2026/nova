import React, { useState } from 'react';
import CourseOfferingsView from './CourseOfferingsView.jsx';
import { motion } from 'motion/react';
import DuplicateCourseOfferings from './DuplicateCourseOfferings.jsx';
import CourseOfferingPublication from './CourseOfferingPublication.jsx';
import './courseOfferingPublication.css';

const TABS = [
  { id: 'browse', label: 'All offerings' },
  { id: 'publish', label: 'Publish' }
];

// Administrator offerings browser: view a term's offerings and their details (req 23) and
// duplicate offerings from a previous term into a target term (req 24).
// Publishing / unpublishing (req 27) is the second tab, so each task gets the full page.
export default function CourseOfferingsPage({ session }) {
  const [terms, setTerms] = useState([]);
  const [currentTerm, setCurrentTerm] = useState(null);
  const [duplicating, setDuplicating] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tab, setTab] = useState('browse');

  return (
    <div className="kit-page">
      <div className="offer-tabs" role="tablist" aria-label="Course offerings">
        {TABS.map((item) => (
          <button key={item.id} type="button" role="tab" id={`offer-tab-${item.id}`} aria-selected={tab === item.id} aria-controls="offer-panel" onClick={() => setTab(item.id)}>
            {tab === item.id && <motion.span layoutId="offer-tab-pill" className="offer-tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="offer-tab-label">{item.label}</span>
          </button>
        ))}
      </div>
      <div id="offer-panel" role="tabpanel" aria-labelledby={`offer-tab-${tab}`} className="kit-page">
      {tab === 'publish' && <CourseOfferingPublication session={session} />}
      {tab === 'browse' && (
      <>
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
      </>
      )}
      </div>
    </div>
  );
}
