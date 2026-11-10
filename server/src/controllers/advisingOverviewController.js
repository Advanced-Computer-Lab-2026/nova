import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import { buildAdvisingOverview, findAdvisingStudent } from '../services/advisingOverviewService.js';

// Req 59: an Advisor, Coordinator or Administrator views an advising student's advising
// reason, credit-hour allowance, schedule status and bachelor-project eligibility.
// :id is the student's account id or student ID (e.g. 61-1001).
export async function getAdvisingOverview(req, res, next) {
  try {
    const query = advisingStudentQuery(String(req.params.id ?? '').trim());

    if (!query) {
      return res.status(400).json({
        message: 'Invalid student identifier. Use the account id or a student ID such as 61-1001.'
      });
    }

    const student = await findAdvisingStudent(query);

    if (!student) {
      return res.status(404).json({ message: 'Advising student not found' });
    }

    return res.status(200).json(await buildAdvisingOverview(student));
  } catch (error) {
    return next(error);
  }
}
