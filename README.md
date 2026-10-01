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

