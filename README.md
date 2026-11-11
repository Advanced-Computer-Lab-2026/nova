# Nova

A University Schedule Management System.

## Getting Started

### 1. Prerequisites

Make sure you have installed:
- [Node.js](https://nodejs.org/) and npm
- [Git](https://git-scm.com/)
- [MongoDB Atlas](https://www.mongodb.com/atlas) (when working on database functionality)

### 2. Clone the Repository

Open a terminal and run:

```bash
git clone https://github.com/Advanced-Computer-Lab-2026/nova.git
cd nova
```

### 3. Switch to Main and Get the Latest Changes

Before starting any work, always make sure your local `main` branch is up to date:

```bash
git switch main
git pull origin main
```

### 4. Install Dependencies

Install the frontend and backend dependencies separately:

**Backend:**
```bash
cd server
npm install
```

**Frontend:**
```bash
cd ../client
npm install
```

### 5. Environment Setup

When working on database functionality, create a `.env` file inside the `server` folder:

```env
PORT=5000
MONGO_URI=<your_mongodb_uri>
```

Use your own MongoDB connection URI. Never commit or share your `.env` file.

### 6. Run the Project

Open two separate terminals from the project root.

**Backend:**
```bash
cd server
npm run dev
```

**Frontend:**
```bash
cd client
npm run dev
```

The frontend will be available at the local URL shown by Vite in the terminal. The backend runs on port `5000` by default.

### Google Calendar and advising notifications

To enable calendar connection, configure these server environment variables:

```env
GOOGLE_CLIENT_ID=<Google OAuth client ID>
GOOGLE_CLIENT_SECRET=<Google OAuth client secret>
GOOGLE_REDIRECT_URI=http://localhost:5000/api/calendar/google/callback
CALENDAR_TOKEN_ENCRYPTION_KEY=<base64-encoded 32-byte key>
CLIENT_URL=http://localhost:5173
UNIVERSITY_TIMEZONE=Africa/Cairo
```

Register the redirect URI in the Google OAuth client and enable the Google Calendar API. The app requests the calendar events scope only. Generate the encryption key with `openssl rand -base64 32`; keep it private and stable so stored refresh tokens remain readable. Users connect from their account’s Calendar sync section. NOVA synchronizes the latest processed schedule and uses the teaching dates stored on its academic term.

The backend creates advising deadline notifications seven, three, and one day before the deadline by default. Override those intervals with `ADVISING_REMINDER_DAYS`, for example `14,7,2,1`. The job checks every 30 minutes and de-duplicates each reminder for each schedule and recipient.

An administrator can record semester standing with `POST /api/academic-standing` using `{ "studentId": "64-12345", "termId": "<academic-term-id>", "standing": "probation" }`. When the recorded term and the immediately preceding academic term both show probation, NOVA sends the student a warning email through the configured SendGrid account (`SENDGRID_API_KEY` and `SENDER_EMAIL`). This endpoint expects official per-semester standings; it does not infer probation from GPA or course grades.

Coordinators can view the pending-work dashboard at `GET /api/coordinator/pending-work`. It includes students, system-derived schedule status, blocking step, advisor, and filters for student type, advisor, request type, and student search.

## Git Workflow

To keep the project organized and reduce merge conflicts, follow these rules:

### 1. Create a Branch for Every Feature

- Always create a new branch for each feature or task, not one branch per team member.
- Never work directly on `main`.
- Use clear branch names, such as:
  - `feature/user-authentication`
  - `feature/course-management`
  - `feature/schedule-view`

Create your branch from the latest `main`:

```bash
git switch main
git pull origin main
git switch -c feature/your-feature-name
```

### 2. Commit Your Changes

After completing a meaningful part of your feature:

```bash
git add .
git commit -m "Describe your changes"
```

Use clear commit messages that explain what you changed.

### 3. Update Your Branch Before Pushing

Before pushing your work, get the latest changes from `main` and merge them into your feature branch:

```bash
git fetch origin
git merge origin/main
```

If there are merge conflicts, resolve them and test your changes before continuing.

### 4. Push Your Feature Branch

For the first push of a new branch:

```bash
git push -u origin feature/your-feature-name
```

For later pushes to the same branch:

```bash
git push
```

### 5. Create a Pull Request

- Open the repository on GitHub.
- Create a Pull Request from your feature branch into `main`.
- Review your changes and resolve any requested updates.
- Merge the Pull Request once it is approved.

Do not push directly to `main.

### 6. Start the Next Feature

After your Pull Request has been merged, update your local `main` before creating another feature branch:

```bash
git switch main
git pull origin main
git switch -c feature/next-feature-name
```

## Important Notes

- Always pull the latest changes from `main` before starting new work.
- Always sync your feature branch with the latest `main` before pushing.
- Create a separate branch for every feature or task.
- Do not commit `.env`, `node_modules`, or build output files.
- Test your changes before creating a Pull Request.


## Schedule Features (Requirements 31, 32, 33, 49)

Every request below needs a login token. Log in with `POST /api/auth/login` (body: `{ "email": "...", "password": "..." }`), then send the token in the `Authorization` header as `Bearer <token>` (in Postman: Authorization tab, type **Bearer Token**). Test accounts come from `server/src/data/seed.js`, which also holds their password.

### Requirement 31: View a Student's Weekly Schedule

Shows the current weekly schedule as a calendar from Saturday to Thursday. Each class shows the course code, course name, lecture/tutorial/lab group, time and room, and days without classes are marked as days off. The current schedule is the one for the term running today, or the most recent term if no term is running.

| Request | Who can use it | Notes |
|---|---|---|
| `GET /api/schedules/me` | Normal and advising students | The student's own schedule |
| `GET /api/schedules/students/:studentId` | Advisors, coordinators, administrators | `:studentId` is the GUC student ID, e.g. `61-2001` |

Who sees what:

- **Normal students** see only their processed schedule.
- **Advising students** see their processed schedule, or a complete draft once an Advisor or Coordinator marks it Ready for Student Review. A draft is complete when every course has its lecture, tutorial and lab slots (for the types the course offers) and no classes clash. Incomplete drafts stay hidden.
- **Advisors** can look up advising students only, and see their draft, review-ready or processed schedule. The answer includes `isComplete` and an `issues` list explaining what makes a draft incomplete.
- **Coordinators and administrators** can look up any student. All views are read-only.

Answers: `200` with a `schedule`, `404` when there is nothing to show, `403` for the wrong role, `401` when not logged in.

On the website: **My Schedule**.

### Requirement 32: View Registered Courses and Credit Hours

| Request | Who can use it |
|---|---|
| `GET /api/schedules/me/courses` | Normal and advising students |

Returns the courses of the student's processed schedule, each with its `creditHours`, plus `totalCreditHours`. Until the schedule is processed it answers `404` with "You do not have any registered courses yet."

On the website: the **My registered courses** table under the weekly schedule.

### Requirement 33: View a Registered Course's Lecture, Tutorial and Lab

| Request | Who can use it |
|---|---|
| `GET /api/schedules/me/courses/:courseId` | Normal and advising students |

Use a `courseId` from requirement 32. Returns the course with its instructors and three lists, `lectures`, `tutorials` and `labs`, each class with its group, day, start and end time, and room. They are lists because a course can meet more than once a week; an empty list means the course has none of that type. Answers `400` for an invalid ID and `404` when the course is not one of the student's registered courses.

On the website: click a course in the registered courses table.

### Requirement 49: Download or Print the Processed Schedule

| Request | Who can use it |
|---|---|
| `GET /api/schedules/me/download` | Normal and advising students |

Returns the processed weekly schedule as a one-page A4 PDF (`application/pdf`). In Postman, use **Send and Download** (the arrow next to Send) to save it as a file. Until the schedule is processed it answers `404`.

On the website: **Download PDF** and **Print** appear on My Schedule once the schedule is processed. Print shows only the schedule, on one landscape page.

Known limitation: the PDF uses a built-in font, so names written in Arabic do not display correctly in the PDF. The website shows them correctly.
