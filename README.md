# TalentIQ AI

**AI-Powered Career Intelligence, Coding Practice, Interview Readiness & Recruitment Marketplace Platform**

- **Author & Maintainer:** Salannagari Kavya
- **Repository:** https://github.com/SALANNAGARIKAVYA/TalentIQ-AI
- **Contact:** kavyasalannagari@gmail.com
- **Firebase Project:** `talentiq-ai-9837e`
- **Firestore Named Database:** `ai-studio-talentiqai-1b281cae-34d8-402d-a86c-25eebae0b3af`

---

## Core Modules

1. **Authentication, RBAC & Account Lifecycle (`student` / `recruiter` / `admin` / `placementCoordinator`)**
   - Firebase Authentication with email verification enforcement, immutable user roles (`users/{uid}`), password reset, and self-service password-reauthenticated account deletion (`AccountDeletionSection`).
2. **AI Resume Analyzer, Skill Gap Intelligence & Learning Roadmaps**
   - Server-side Gemini AI PDF resume analysis (`/api/resume/analyze`), skill gap diagnostics (`/api/skill-gap/analyze`), personalized study roadmaps (`/api/learning-roadmap/generate`), and PDF summary export (`jspdf`).
   - Private resume artifacts remain stripped or isolated from recruiter access.
3. **AI Career Assistant, Placement Readiness Index & Unified Student Dashboard**
   - Context-aware career assistant (`/api/career-assistant/chat`), study planner, placement readiness analytics, interactive coding workspace (`/student/coding-practice` with Monaco editor, sandbox execution, AI hints/reviews, and timed assessments), mock interview studio (including localized Web Speech API voice dictation & readout), and aptitude assessments (`/student/assessments`).
4. **Internal Recruitment Marketplace, External Job Aggregation & Campus Drives**
   - Recruiter portal: company profile, job requisition CRUD (`draft`, `published`, `closed`, `expired`), private compensation subcollection (`jobs/{jobId}/private/compensation`), application pipeline & interview scheduling, candidate skill alignment directory (`/recruiter/candidates`), hiring funnel analytics (`/recruiter/analytics`), and workspace settings (`/recruiter/settings`).
   - Student marketplace: internal job discovery, deterministic compatibility scoring + AI match explanations, external job aggregation (Adzuna, Remotive, Greenhouse, Lever, and allowlisted company feeds), saved roles, application tracking, campus drives, and notification preferences.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, Monaco Editor, Lucide React
- **Backend:** Node.js, Express 4 (`server.ts` unified with `vite.middlewares` in dev and static `dist/` serving in production)
- **AI & Data:** `@google/genai`, Firebase Auth, Cloud Firestore (named database), Firebase Admin SDK, Zod
- **Testing & Quality:** Vitest, Testing Library, Supertest, Playwright, `@firebase/eslint-plugin-security-rules`

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env.local` and supply server secrets (`GEMINI_API_KEY`, optional Adzuna/SMTP/Firebase Admin settings). Never place `GEMINI_API_KEY` or server credentials in `VITE_*` variables.

3. **Run development server (Frontend + Express API on port 3000)**
   ```bash
   npm run dev
   ```

4. **Verify types, rules, tests, and production build**
   ```bash
   npx eslint firestore.rules
   npm run lint
   npm test
   npm run build
   ```

5. **Run production server**
   ```bash
   npm run start
   ```

---

## Scripts (`package.json`)

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Start unified Express + Vite dev server (`tsx server.ts`) |
| `npm run build` | Build production client bundle (`dist/`) via Vite |
| `npm run start` | Start Node production server (`node server.ts`) |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit, integration, security, and performance suites |
| `npm run test:e2e` | Run Playwright end-to-end suite (requires Playwright browser binaries) |
| `npm run admin:grant-claim` | Grant admin custom claim via Firebase Admin (`scripts/grant-admin-claim.ts`) |
