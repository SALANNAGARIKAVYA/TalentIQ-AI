# TalentIQ AI — System Architecture

## 1. Unified Full-Stack Runtime (`server.ts`)

TalentIQ AI runs as a unified Express + React SPA server on `0.0.0.0:${PORT:-3000}`:

- **API Layer (`/api/*`)**:
  - Health endpoint: `GET /api/health`
  - AI diagnostics & career coaching: `/api/resume/analyze`, `/api/skill-gap/analyze`, `/api/learning-roadmap/generate`, `/api/career-assistant/chat`, `/api/career-assistant/study-plan`
  - Assessments & Interviews: `/api/mock-interview/*`, `/api/assessments/*`
  - Interactive Coding Platform: `/api/coding/*` (`server/coding/registerCodingRoutes.ts`)
  - Recruitment & Job Aggregation: `/api/jobs/*`, `/api/applications/*`, `/api/admin/jobs/*`, `/api/campus-drives/*`
  - Unmatched `/api/*` routes hit a strict JSON 404 handler (`{ error: ... }`) before SPA history fallback so frontend HTML never masks backend routing failures.
- **Frontend Layer (`src/`)**:
  - Development: Vite middlewares mounted cleanly inside Express (`server.ts`).
  - Production (`NODE_ENV=production`): Express serves prebuilt static assets from `dist/` with SPA fallback.

## 2. Authentication & Cloud Firestore Data Model

- **Firebase Project:** `talentiq-ai-9837e`
- **Firestore Named Database:** `ai-studio-talentiqai-1b281cae-34d8-402d-a86c-25eebae0b3af`

### Primary Collections & Subcollections

- `users/{uid}`: Base profile with immutable `role` (`student` | `recruiter`), institution/company info, and timestamps.
  - Student private subcollections:
    - `resumeAnalyses`, `skillGapAnalyses`, `learningRoadmaps`, `placementReadinessSnapshots`
    - `mockInterviews`, `assessmentSessions` (with nested `responses`), `careerAssistantThreads`
    - `codingSubmissions`, `codingProgress`, `codingDrafts`, `codingAssessmentSessions`, `codingStudyPlans`, `codingIssues`
    - `savedJobs`, `savedExternalJobs`, `externalApplications`
    - Singleton documents (`allow list: if false`): `universalProfile/default`, `jobPreferences/default`
  - Recruiter subcollections:
    - Singleton documents (`allow list: if false`): `recruiterProfile/company`, `recruiterSettings/default`
- `jobs/{jobId}` & `jobs/{jobId}/private/compensation`: Recruiter job requisitions and isolated compensation data.
- `applications/{applicationId}` & `applications/{applicationId}/private/resume`: Deterministic `${studentId}__${jobId}` application documents and private PDF attachments.
- `externalJobs/{jobId}`, `jobSources/{sourceId}`, `jobSyncLogs/{logId}`: External job aggregation pipeline.
- `campusDrives/{driveId}` & `placementCoordinators/{uid}`: Campus placement workflows.
- `codingProblems/{problemId}` & `notifications/{notificationId}`: Published coding challenges and targeted user alerts.

## 3. Code Execution & AI Safety

- **Coding Sandbox (`server/coding/`)**: Supports `local_isolated_sandbox` (per-run temp directory + `prlimit`/timeout isolation) as well as optional remote Judge0/Piston adapters configured via environment variables. SQL challenges run safely via `sql.js` in-memory SQLite.
- **Gemini Integration**: Uses `@google/genai` server-side with Zod validation and schema-enforced fallbacks; AI responses are explicitly labeled as advisory across resume, match, interview, coding review, and career assistant screens.
