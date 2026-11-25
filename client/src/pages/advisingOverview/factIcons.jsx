import React from 'react';

// Small line icons for the three fact boxes of the advising overview (UI guide, Area F:
// "fact tiles with icons"). Decorative: the box label says the same thing in words.
const PATHS = {
  // Allowed hours: a clock.
  hours: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  // Bachelor project: a graduation cap.
  project: (
    <>
      <path d="m3 9.5 9-4.5 9 4.5-9 4.5z" />
      <path d="M7 11.7V16c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4.3" />
      <path d="M21 9.5V14" />
    </>
  ),
  // Exit exam: a clipboard with a tick.
  exam: (
    <>
      <rect x="5.5" y="4.5" width="13" height="16" rx="2" />
      <path d="M9.5 4.5V3.5h5v1" />
      <path d="m9 13 2 2 4-4.5" />
    </>
  )
};

export function FactIcon({ name }) {
  return (
    <span className={`fact-icon is-${name}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" focusable="false">
        {PATHS[name]}
      </svg>
    </span>
  );
}
