# Extra-hours requests — requirements 83–88, 95 and 96

Open **Extra Hours** in the sidebar as an Advisor, Coordinator or Advising Student.
No existing screens, records or seed accounts are removed by this feature.

## Workflow

- **83:** An Advisor selects an assigned advising student, an academic term, courses and requested credit hours. The student must have a schedule for that term. Preview calculates eligibility and an itemized quote; submission recalculates it on the server.
- **84–86:** Coordinators see requests with student, requesting Advisor, term, courses, hours, eligibility, prices, decision, settlement and submission date. Search uses a full GUC student ID. Advisor, decision, settlement-option and settlement-status filters combine, with 25 requests per page.
- **87:** A Coordinator approves or rejects a pending request with a response note. Approval rechecks eligibility and prices. A changed price requires withdrawal and resubmission. Approval sets settlement to **Awaiting Payment Choice** and leaves schedules and usable hour allowances untouched.
- **88:** Students can inspect their approved requests, itemized course prices and totals.
- **95:** Students see their own requests, Advisors see requests they submitted, and Coordinators see all requests. Details include immutable submission/decision/withdrawal events, response notes, actor names and timestamps, plus the current settlement status.
- **96:** Only the requesting Advisor can withdraw a still-pending request. The record and history remain available. A conditional database update prevents withdrawal and approval from both succeeding.

## Rules and assumptions

The standard allowance and GPA-based probation rule reuse `advisingOverviewService`.
Unknown GPA or missing allowance prevents submission. Total load is the union of the current schedule's courses and requested courses, so a course already in the draft counts once. Non-graduating students may reach the smaller of standard allowance + 3 and 34. Students graduating within one year may reach 34. Requests within the standard allowance do not require extra hours.

Because the existing profile has no expected-graduation date, the larger limit requires a complete **accepted graduation plan** covering the remaining courses, with registered academic terms ending within twelve months. The plan may cover the student's single remaining failed course with its matching approved exit exam, following the existing graduation-plan rule. Missing evidence uses the standard + 3 limit. This is a conservative implementation assumption, not a new spreadsheet rule.

Prior failed or unattended attempts identify repeated courses (EGP 1,000/hour); other requested courses cost EGP 800/hour. Completed courses cannot be requested again. Clients cannot set prices, totals, eligibility, decisions or settlement values at creation. One active request per student and term prevents parallel requests bypassing limits. Rejected and withdrawn records release that slot without deleting history.

Settlement options and statuses are represented for filtering and display: Not chosen / Pay now / Next university installment, and Not available / Awaiting Payment Choice / Paid / Deferred to Next Installment / Failed / Cancelled / Refunded. Payment, deferral, cancellation, refund and schedule activation belong to other requirements and are not executed by these endpoints. A future settlement implementation must update the settlement state and append the corresponding history event atomically; it must also revalidate the current load before activation.

## API

All paths start with `/api/extra-hours-requests` and require a Bearer token.

| Method | Path | Role / purpose |
| --- | --- | --- |
| GET | `/options` | Advisor: assigned students, available terms and course catalogue |
| POST | `/preview` | Advisor: calculate eligibility and price |
| POST | `/` | Advisor: submit request |
| GET | `/` | Scoped list with `studentId`, `advisorId`, `decision`, `settlementOption`, `settlementStatus`, `page` |
| GET | `/:id` | Scoped details and history |
| PATCH | `/:id/decision` | Coordinator: `{ "decision": "approved" or "rejected", "note": "..." }` |
| PATCH | `/:id/withdraw` | Requesting Advisor: withdraw pending request |

Preview/create body:

```json
{
  "studentId": "61-1001",
  "termId": "<academic-term ObjectId>",
  "courseIds": ["<course ObjectId>"],
  "requestedHours": 3
}
```

The server registers the model and creates its indexes through the existing database startup flow. No database seeding or migration that changes existing records is needed.

## Validation

Run `npm test` from `server` and `npm run build` from `client`. The extra-hours tests cover caps, probation, pricing, duplicate counting, server-derived eligibility, request scoping, combined filters, role checks, withdrawal and conditional writes. These tests mock database queries and do not modify the team's database.
