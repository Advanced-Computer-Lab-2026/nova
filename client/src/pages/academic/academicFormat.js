// Small display helpers for the academic history and transcript.

export const EMPTY = '—';

const SEASON_LABELS = {
  winter: 'Winter',
  spring: 'Spring',
  summer: 'Summer',
  first_makeup: 'First makeup',
  second_makeup: 'Second makeup'
};

export function seasonLabel(season) {
  return season ? SEASON_LABELS[season] ?? season : EMPTY;
}

// e.g. ['winter', 'spring'] -> "Winter, Spring"
export function seasonList(seasons) {
  return seasons?.length ? seasons.map(seasonLabel).join(', ') : EMPTY;
}

export function hoursLabel(hours) {
  return `${hours} credit hour${hours === 1 ? '' : 's'}`;
}

// The tag shown on a remaining course.
export const REMAINING_STATUS = {
  failed: { label: 'Failed – must retake', className: 'academic-tag is-failed' },
  unattended: { label: 'Not attended', className: 'academic-tag is-unattended' },
  not_taken: { label: 'Not taken yet', className: 'academic-tag is-not-taken' }
};
