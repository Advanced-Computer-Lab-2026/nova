export function buildMandatoryCourseCandidates(records, removedCourseIds = new Set()) {
  const candidates = new Map();
  const completedCourseIds = new Set();

  for (const record of records) {
    for (const attempt of record.courses || []) {
      if (!attempt.course) continue;
      const courseId = String(attempt.course._id);
      if (attempt.status === 'completed') completedCourseIds.add(courseId);
      if (!['failed', 'unattended'].includes(attempt.status) || removedCourseIds.has(courseId)) continue;

      if (!candidates.has(courseId)) {
        candidates.set(courseId, {
          course: attempt.course,
          mandatory: true,
          reason: 'Failed or unattended course',
          attempts: []
        });
      }
      candidates.get(courseId).attempts.push({
        status: attempt.status,
        academicYear: record.academicYear,
        season: attempt.season || null,
        grade: attempt.grade || null
      });
    }
  }

  for (const courseId of completedCourseIds) candidates.delete(courseId);
  return [...candidates.values()].sort((a, b) => String(a.course.code).localeCompare(String(b.course.code)));
}
