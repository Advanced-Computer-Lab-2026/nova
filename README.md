# NOVA University Schedule Management System

NOVA is a role-based web application for managing university schedules at the German University in Cairo (GUC). It supports normal students, advising students, advisors, coordinators, and administrators across scheduling, course administration, advising, payments, academic records, and graduation workflows.

## Motivation

Advising schedules involve many connected decisions: course eligibility, prerequisites, credit-hour limits, component groups, classroom capacity, student preferences, and approval deadlines. NOVA brings those tasks into one system so students and staff can view and update the same schedule data, while the backend enforces permissions, deadlines, validation rules, and seat reservations.

## Build Status

The project builds locally. Current verification and known limitations are listed here so users can distinguish working paths from optional integrations and work still needed.

- Backend unit tests run with `cd server && npm test`. This command covers the Node.js test suite; it does not run the database-backed integration tests.
- The client production build runs with `cd client && npm run build`. Vite currently warns that some generated JavaScript chunks exceed 500 kB. The build completes, but code splitting would reduce initial download size.
- The client package has no automated test suite configured yet. Its `npm test` script is still a placeholder and exits with an error.
- The database-backed schedule integration tests require an API server and a MongoDB replica set. They create test records, so run them only against a disposable development/test database.
- Google Calendar sync and email delivery require the corresponding Google OAuth and SendGrid credentials. Extra-hours card payments use NOVA's sandbox gateway and do not charge a real card.
- The development seed script uses a shared demo password defined in `server/src/data/seed.js`. Use seeded accounts only with an isolated development database. Change the seed credentials before any deployment and never use them for real accounts.
- Schedule PDFs use PDFKit's built-in Helvetica font. Arabic names may not render correctly in the PDF; they remain visible in the website.
- This repository does not currently contain a `LICENSE` file. See [License](#license) before reusing or distributing the code.
- The source attribution for the bundled campus hero image is not recorded in the repository. Verify its origin and usage rights before redistributing it outside this academic project.

## Code Style

The project uses JavaScript ES modules. React screens are function components. React component files and component names use PascalCase, while variables, functions, services, and utilities use camelCase. Backend services and controllers are separated by responsibility. CSS uses kebab-case class names and shared design tokens. Backend tests use Node's built-in `node:test` runner and are named `*.test.js`.

There is no configured ESLint or Prettier command in the package scripts. Keep changes consistent with the surrounding file and add or update a backend test for backend behavior.

## Screenshots

These screenshots use development/demo data and show representative user journeys. They are stored in [`docs/screenshots`](docs/screenshots/).

### Student and advising workflows

![Processed student weekly schedule](docs/screenshots/student-weekly-schedule.png)

![Advisor draft checks, credit-hour summary and slot assignment](docs/screenshots/advisor-draft-workflow.png)

![Eligible course with lecture, tutorial and lab availability](docs/screenshots/eligible-course-availability.png)

![Eligible course lookup in the student schedule workspace](docs/screenshots/eligible-course-lookup.png)

![Normal-student whole-schedule swap page](docs/screenshots/whole-schedule-swaps.png)

![Student transcript](docs/screenshots/transcript.png)

### Coordinator and administrator workflows

![Coordinator dashboard and pending work](docs/screenshots/coordinator-dashboard.png)

![Standard schedule templates](docs/screenshots/schedule-templates.png)

![Assign students to standard schedule groups](docs/screenshots/group-assignments.png)

![Course catalogue](docs/screenshots/course-catalogue.png)

![Course offerings by academic term](docs/screenshots/course-offerings.png)

![Exit-exam requests](docs/screenshots/exit-exam-requests.png)

### Payments and finance

![Student wallet and transaction history](docs/screenshots/student-wallet.png)

![Coordinator extra-hours financial records](docs/screenshots/extra-hours-finance.png)

## Tech and Frameworks

| Area | Technologies |
| --- | --- |
| Frontend | React 19, Vite 8, JavaScript ES modules, CSS |
| Backend | Node.js, Express 5 |
| Database | MongoDB with Mongoose 9 |
| Authentication and security | JSON Web Tokens, bcryptjs, role-based middleware |
| UI and visualization | Motion, Three.js, React Three Fiber, Lucide React, Fontsource Manrope and Sora |
| Documents and data | PDFKit, CSV parsing |
| Email and calendar integrations | SendGrid, Google Calendar API with OAuth |
| Testing | Node.js built-in test runner (`node:test`) |

## Features

The following feature groups cover the system requirements in `acl project data.xlsx` (Req1-Req128). Availability depends on the user's role and, for external services, their local configuration.

### Accounts, access and notifications (Req1-16)

- Sign in, one-time-password password reset, sign out, and view a role-specific profile.
- In-app notifications, read status, and notifications for advising, schedules, requests, payments, and decisions.
- Student directory with search, filters, student details, scheduling workflow status, and account activation controls.
- Coordinator management of advisors and student-advisor assignments. Students can view their assigned advisor.
- Advisor assignment and removal email notifications.

### Academic terms, courses and standard groups (Req17-31)

- Create and update academic terms, registration dates, advising deadlines, teaching windows, and whole-schedule swap deadlines.
- Create, view, update, delete, search, filter, and CSV-import courses in the catalogue.
- Create, view, duplicate, update, delete, publish, and unpublish course offerings, including instructors, eligible major/semester groups, component groups, rooms, times, and capacities.
- Review duplicated offerings as unpublished drafts; duplication avoids overwriting existing target offerings and copies no student assignments or seat counts.
- Create and update standard schedule templates. Assign or reassign normal students to a study group.
- Build a processed normal-student schedule from the assigned published template.

### Student schedules and whole-schedule swaps (Req32-39, Req49)

- View a weekly schedule, days off, registered courses, credit hours, and a selected course's lecture, tutorial, and lab details.
- Download or print the processed schedule.
- Browse eligible destination groups with complete weekly schedules, request a whole-schedule swap, view open and personal requests, complete an eligible request, and withdraw an open request.
- Swap completion rechecks eligibility and deadlines and exchanges the students' group assignments and slots atomically without changing their course sets.

### Slot-change requests (Req40-48)

- Advising students can request a change to an assigned slot, provide a preference note, view request status and staff responses, and withdraw a pending request.
- Advisors and Coordinators can search, filter, and review requests, compare alternatives, capacity and clashes, then approve or reject with a response note.

### Advising and academic records (Req50-69)

- Advisor student directory with search and filters; academic history, remaining and completed courses, transcript views and transcript PDF downloads.
- View advising preferences, advising reason, credit-hour allowance, schedule status, and bachelor-project eligibility.
- Create and save draft schedules, select mandatory courses, and add an eligible bachelor project for Winter or Spring when the student qualifies.
- Review failed/unattended mandatory-course candidates and submit, search, filter, inspect, approve, or reject mandatory-course removal requests.

### Draft course selection and schedule lifecycle (Req70-82)

- View eligible courses for a student and term, including published offering, major/semester, season, completion, and prerequisite rules; add or remove eligible non-mandatory courses.
- View selected, allowed, extra, and remaining credit hours. Approved extra hours affect the schedule allowance only when payment is complete or the student confirms deferral.
- Save an incomplete draft and continue editing it later.
- View lecture, tutorial, and lab groups, times, rooms, and remaining seats; assign, change, or remove component slots.
- Component assignment and replacement preserve one group per course component, check timetable clashes and capacity, and make seat-counter changes transactionally.
- Review validation issues, mark only a valid schedule Ready for Student Review, process a valid schedule, or reopen a processed schedule with a reason.

### Extra credit hours and payments (Req83-102)

- Advisors and Coordinators can create, search, filter, and review extra-hours requests, requested courses, hours, pricing, decisions, and settlement status.
- Students can view an approved request, pay using their wallet or the sandbox card gateway, choose to defer the amount to the next installment, retry a failed/cancelled sandbox payment, and download a receipt or deferral confirmation.
- Students can view wallet balance and transaction history, payment/deferred-charge history, and request status/decision history. Eligible requests can be withdrawn before approval.
- Coordinators and Administrators can search/filter financial records, view details, export filtered results, and refund an eligible paid charge or cancel an eligible unpaid deferred charge.

### Graduation and exit exams (Req103-115)

- Advising students can create, update, save, delete, and submit a graduation plan that assigns remaining courses to upcoming terms.
- Advisors and Coordinators can search, filter, review, accept, or reject submitted graduation plans with a response. Students can view an accepted plan.
- Advisors can request an exit exam for an eligible student. Coordinators can approve or reject it, and students can view its status and response.

### Calendar, reminders and system history (Req116-128)

- Connect a supported Google account with OAuth and synchronize a processed schedule to Google Calendar.
- Send workflow notifications and email reminders, including consecutive-probation warnings and advising-deadline reminders.
- Coordinator pending-work dashboard with workflow blockers, outstanding requests, and breakdowns by student type, request type, and advisor.
- Automatically record schedule processing/reopening history, filter and search the history, and export it as CSV.
- Export filtered extra-hours financial records and import multiple catalogue courses from CSV with validation before changes are applied.

## Code Examples

These short examples are taken from the backend. The linked files contain the full implementations.

### Detect timetable overlaps

From [`scheduleSlotValidationService.js`](server/src/services/scheduleSlotValidationService.js):

```js
export function timetableSlotsOverlap(a, b) {
  return String(a.day).toLowerCase() === String(b.day).toLowerCase()
    && toMinutes(a.startTime) < toMinutes(b.endTime)
    && toMinutes(b.startTime) < toMinutes(a.endTime);
}
```

### Enforce one group per course component

From [`scheduleSlotAssignmentService.js`](server/src/services/scheduleSlotAssignmentService.js):

```js
export function assertOneGroupPerType(assignedIds, selectedSlots, offering) {
  const groups = new Map();
  for (const slotId of [...assignedIds, ...selectedSlots.map(slot => String(slot._id))]) {
    const slot = offering.slots.id(slotId);
    if (!slot) throw fail(409, 'An assigned slot no longer exists in its offering.');
    const group = groups.get(slot.type) ?? new Set();
    group.add(String(slot.groupNumber).trim().toLocaleLowerCase());
    groups.set(slot.type, group);
  }
  for (const [type, numbers] of groups) {
    if (numbers.size > 1) throw fail(409, `A course can have only one ${type} group assigned for this term.`);
  }
}
```

### Reserve a seat conditionally

From [`scheduleCapacityService.js`](server/src/services/scheduleCapacityService.js):

```js
export async function reserveOfferingSlot({ offeringId, termId, slot, session }) {
  const updated = await CourseOffering.findOneAndUpdate(
    { _id: offeringId, term: termId, isPublished: true,
      slots: { $elemMatch: { _id: slot._id, assignedStudentCount: { $gte: 0, $lt: slot.maximumCapacity } } } },
    { $inc: { 'slots.$.assignedStudentCount': 1 } },
    { returnDocument: 'after', session }
  );
  if (!updated) throw capacityError('No seats remain, or the offering changed.');
  return updated;
}
```

### Count activated extra hours

From [`scheduleCreditHoursService.js`](server/src/services/scheduleCreditHoursService.js):

```js
export async function getActivatedExtraHours(studentId, termId) {
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(termId)) return 0;
  const approved = await ExtraHoursRequest.find({
    student: studentId, term: termId, active: true, decision: 'approved',
    settlementStatus: { $in: ['paid', 'deferred_to_next_installment'] }
  }).select('requestedHours').lean();
  return approved.reduce((sum, item) => sum + item.requestedHours, 0);
}
```

### Filter eligible course offerings

From [`eligibleCourseService.js`](server/src/services/eligibleCourseService.js):

```js
if (!c || completed.has(String(c._id)) || mandatory.has(String(c._id))
    || scheduledCourseIds.has(String(c._id))) return false;
if (!(c.offeringSeasons ?? []).includes(term.season)) return false;
if (!(c.prerequisites ?? []).every(p => p && completed.has(String(p._id ?? p)))) return false;
return (o.eligibleGroups ?? []).some(g =>
  majorKey(g.major) === majorKey(student.student?.major)
  && Number(g.semester) === Number(student.student?.currentSemester));
```

## Installation and Local Setup

### Requirements

- Node.js 22.12 or later (Node 24 LTS is recommended) and npm. Vite 8 requires Node.js 20.19+ or 22.12+.
- MongoDB Atlas, or a local MongoDB replica set. NOVA uses transactions for schedule and payment-related updates, so a standalone MongoDB server is not sufficient for those flows.
- Git.
- Google OAuth credentials and a SendGrid account only if you want to test calendar sync and email delivery.

### Configure MongoDB

1. Create a development database in MongoDB Atlas or a local replica set.
2. Copy `server/.env.example` to `server/.env`.
3. Set `MONGO_URI`, `DB_NAME`, and a strong `JWT_SECRET`. Keep this file private and do not commit it.
4. If you use a custom database name for seeding, set `MONGO_DB_NAME` to the same value as `DB_NAME`.
5. For an Atlas cluster, allow your development IP address in Atlas Network Access.

Example required settings:

```env
PORT=5000
MONGO_URI=<your MongoDB replica-set or Atlas URI>
DB_NAME=nova
MONGO_DB_NAME=nova
JWT_SECRET=<long random secret>
```

Optional integrations are configured with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `CALENDAR_TOKEN_ENCRYPTION_KEY`, `CLIENT_URL`, `UNIVERSITY_TIMEZONE`, `SENDGRID_API_KEY`, `SENDER_EMAIL`, and `ADVISING_REMINDER_DAYS`. See `server/.env.example` for the expected values. The calendar encryption key must be a base64-encoded 32-byte key. Keep it stable while encrypted calendar tokens exist.

### Install and seed development data

From the repository root, install each package separately:

```bash
cd server
npm install
node src/data/seed.js
```

The seed script populates the development database with courses, offerings, users, schedules, and other sample data. Run it only against a disposable development database. It is not a production migration.

In a second terminal:

```bash
cd client
npm install
```

### Start NOVA

Start the backend from `server`:

```bash
npm run dev
```

Start the frontend from `client` in another terminal:

```bash
npm run dev
```

Open <http://localhost:5173>. The Vite development server proxies `/api` to `http://localhost:5000`. Set `API_PROXY_TARGET` if the backend runs at a different address. The backend health endpoint is <http://localhost:5000/api/health>.

The system has no public sign-up page. Use the local development accounts created by the seed script, or accounts provisioned by a project administrator. Do not use seed credentials in a deployed environment.

## API References

All routes below are under `/api`. Except login and explicitly public callbacks, routes require a bearer token. Role restrictions are applied by the backend; the table describes the common intended role.

| Method and route | Purpose | Access |
| --- | --- | --- |
| `POST /auth/login` | Sign in and receive an access token | Public |
| `POST /auth/password-reset/request` | Request a one-time password reset code | Public |
| `GET /notifications` | List the signed-in user's notifications | Authenticated |
| `GET /students` | Search and filter the GUC student directory | Coordinator, Administrator |
| `GET /schedules/me` | View the signed-in student's visible schedule | Normal Student, Advising Student |
| `GET /schedules/me/courses` | View registered courses and credit hours | Normal Student, Advising Student |
| `GET /schedules/students/:studentId` | View a student's schedule | Advisor, Coordinator, Administrator |
| `POST /schedules/students/:studentId/draft` | Create an advising draft | Advisor, Coordinator |
| `GET /advising-course-eligibility/students/:studentId/courses?termId=:termId` | List other eligible courses for a student and term | Advisor, Coordinator |
| `GET /advising-course-eligibility/students/:studentId/offerings/:offeringId/slots?termId=:termId` | View eligible offering slot groups and capacity | Advisor, Coordinator |
| `POST /schedules/students/:studentId/:scheduleId/courses/:courseId/slots` | Assign course component slots to a draft | Advisor, Coordinator |
| `PUT /schedules/students/:studentId/:scheduleId/courses/:courseId/slots/:slotId` | Replace the assigned component group | Advisor, Coordinator |
| `GET /student/schedule/swap-requests/open` | List eligible open whole-schedule swaps | Normal Student |
| `GET /coordinator/pending-work` | View pending workflows and blockers | Coordinator |
| `POST /extra-hours-requests` | Submit an extra-hours request | Advisor, Coordinator |
| `POST /extra-hours-finance/requests/:requestId/gateway-payment` | Start a sandbox card payment | Advising Student |
| `GET /schedule-activity` | Search and filter schedule activity history | Coordinator, Administrator |

For full request and response behavior, see the corresponding route files under [`server/src/routes`](server/src/routes/) and the controller/service files under [`server/src/controllers`](server/src/controllers/) and [`server/src/services`](server/src/services/).

## Tests

The backend uses Node's built-in test runner. From `server`, run:

```bash
npm test
```

The default suite includes unit tests and in-process route checks. Representative tests include:

1. `finds no issues in a complete, valid schedule` and `reports prerequisites that were not completed` in `tests/unit/advisingDraftWorkflow.test.js`.
2. `blocks a draft that mixes groups for the same course component` in `tests/unit/advisingDraftWorkflow.test.js`.
3. `counts only approved hours that are paid or confirmed deferred` in `tests/unit/scheduleCreditHours.test.js`.
4. `rejects a second tutorial or lab group for the same course schedule` in `tests/unit/scheduleAssignmentGroupRules.test.js`.
5. `turns the decline and insufficient-funds test cards into failures` in `tests/unit/extraHoursPayments.test.js`.
6. `exchanges slots and reservation markers per course offering without changing any set of seats` in `tests/unit/wholeScheduleSwap.test.js`.
7. `registers the swap routes behind authentication and the normal-student check` in `tests/unit/wholeScheduleSwap.test.js`.

Database integration tests are separate from `npm test`. For example, the course slot assignment and capacity integration suite requires a running API and an isolated MongoDB replica set:

```bash
node --env-file=.env --test tests/scheduleSlotAssignmentRequirements.test.js
```

The integration suite creates and deletes database fixtures. Never point it at production or shared data.

## How to Use

- **Students:** Sign in to see your dashboard, schedule, preferences, calendar, requests, wallet, and payments allowed by your role.
- **Advising students:** Submit preferences and requests, review a schedule when it is ready, manage graduation plans, and settle approved extra-hours requests.
- **Advisors:** Open **Student schedule** or **Advising** to review assigned students, academic history, preferences, drafts, and requests.
- **Coordinators:** Use the pending-work dashboard, student directory, standard templates, group assignment, course removals, exit exams, extra-hours requests, and finance tools.
- **Administrators:** Manage user accounts, academic terms, catalogue courses, and course offerings.

Use the in-app navigation or the `Ctrl+K` / `Cmd+K` page search to move between available screens. The app shows only the sections permitted for the signed-in role.

## Contribute

1. Open an issue describing the affected workflow or requirement and the behavior you expect.
2. Create a feature branch from the current default branch.
3. Keep changes focused and follow the existing naming and service/controller structure.
4. Add or update backend tests, run `npm test` in `server`, and run `npm run build` in `client`.
5. Open a pull request with a summary, test results, and screenshots for visible UI changes.
6. Never include `.env` files, credentials, production student data, `node_modules`, or build output in a pull request.

## Credits

- The project is developed by the NOVA team for the GUC Advanced Computer Lab course.
- README section structure follows the [README guide linked by the course project brief](https://www.mygreatlearning.com/blog/readme-file/).
- The application uses and is built with the libraries listed in [Tech and Frameworks](#tech-and-frameworks). Their original authors retain their respective rights and licenses.
- Official implementation references include the [Node.js documentation](https://nodejs.org/docs/latest/api/), [React documentation](https://react.dev/), [Express documentation](https://expressjs.com/), [Mongoose documentation](https://mongoosejs.com/docs/), [MongoDB documentation](https://www.mongodb.com/docs/), [Vite documentation](https://vite.dev/), [Google Calendar API documentation](https://developers.google.com/calendar/api/guides/overview), and [SendGrid documentation](https://www.twilio.com/docs/sendgrid).
- The source repository does not record any additional YouTube videos or external tutorials used by the team. Add any such sources here before submission if they were used.
- The source or license for the bundled campus hero image is not recorded. Confirm its attribution before redistributing that asset.

## License

No project license has been selected and no `LICENSE` file is present. All rights remain with the project contributors. This repository does not grant permission to reuse or distribute NOVA code. Third-party dependencies remain under their own licenses.
