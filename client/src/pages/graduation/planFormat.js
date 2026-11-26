// Display helpers shared by the graduation-plan pages.

export const COURSE_STATUS = {
  failed: { label: 'Failed', tone: 'warning' },
  unattended: { label: 'Unattended', tone: 'warning' },
  not_taken: { label: 'Not taken yet', tone: 'muted' }
};

export const PLAN_STATUS = {
  draft: { label: 'Private draft', tone: 'muted' },
  submitted: { label: 'Awaiting Coordinator decision', tone: 'info' },
  accepted: { label: 'Accepted', tone: 'success' }
};

export const seasonsText = (seasons = []) =>
  seasons.map((season) => season.charAt(0).toUpperCase() + season.slice(1)).join(', ') || 'Not offered';

// { courseId: termKey } -> [{ academicYear, season, courses: [courseId] }] in upcoming-term order.
export function assignmentsToTerms(assignments, upcomingTerms) {
  return upcomingTerms
    .map((term) => ({
      academicYear: term.academicYear,
      season: term.season,
      courses: Object.keys(assignments).filter((courseId) => assignments[courseId] === term.key)
    }))
    .filter((term) => term.courses.length > 0);
}

// A saved plan's terms -> { courseId: termKey }.
export function termsToAssignments(terms = []) {
  const assignments = {};
  terms.forEach((term) => {
    term.courses.forEach((course) => {
      assignments[course.courseId ?? course] = `${term.academicYear}|${term.season}`;
    });
  });
  return assignments;
}
