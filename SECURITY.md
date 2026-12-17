# Security Policy & Operational Hardening

## Maintainer & Vulnerability Disclosure

- **Maintainer:** Salannagari Kavya
- **Security Contact:** kavyasalannagari@gmail.com
- **Repository:** https://github.com/SALANNAGARIKAVYA/TalentIQ-AI

Please report security issues privately via `kavyasalannagari@gmail.com` with reproduction steps before opening public issues.

---

## Architectural Security Boundaries

1. **Server-Side AI & Provider Secrets**
   - `GEMINI_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `JOB_SYNC_CRON_SECRET`, `CODING_SEAL_SECRET`, `JUDGE0_API_KEY`, and `SMTP_PASS` are read strictly in Node/Express (`server.ts`, `server/*`) and **never** prefixed with `VITE_` or shipped to client bundles.
   - All AI, job sync orchestration, and code execution requests authenticate callers using verified Firebase ID tokens (`Authorization: Bearer <idToken>`) checked with Firebase Admin SDK.

2. **Firebase Web Configuration vs. Secret Keys**
   - `firebase-applet-config.json` contains standard public Firebase client configuration identifiers (`apiKey`, `authDomain`, `projectId`, `firestoreDatabaseId`) required by browser Firebase SDKs.
   - **Recommended Google Cloud Console Restrictions:** Restrict the Firebase Browser API Key in Google Cloud Console (`APIs & Services -> Credentials`) by **HTTP referrers** (allowlisting only your local dev origin and production Cloud Run / Hosting domains) and restrict allowed APIs to Identity Toolkit / Firebase Installations / Firestore client endpoints.

3. **Cloud Firestore Security Rules (`firestore.rules`)**
   - Validated cleanly using `@firebase/eslint-plugin-security-rules` (`npx eslint firestore.rules`).
   - **Role & Owner Isolation:** Student preparation subcollections (`resumeAnalyses`, `skillGapAnalyses`, `learningRoadmaps`, `mockInterviews`, `codingSubmissions`, `codingProgress`, `codingDrafts`, `assessmentSessions`, `careerAssistantThreads`, `universalProfile`, `jobPreferences`) are strictly isolated to verified student owners (`isVerifiedOwner(uid) && isStudentAccount(uid)`).
   - **Recruiter & Compensation Isolation:** Job salary/stipend details live in `jobs/{jobId}/private/compensation` unless marked `salaryVisible`; recruiter application access is scoped to `resource.data.recruiterId == request.auth.uid`.
   - **Sealed Exam & Sandbox Protections:** Placement assessment answer keys and timed coding exam state use HMAC-sealed payloads (`CODING_SEAL_SECRET` / `ASSESSMENT_SEAL_SECRET`) and isolated subprocess execution boundaries (`server/coding/`).

4. **Account & Workspace Deletion**
   - Self-service account deletion (`src/components/AccountDeletionSection.tsx`) requires fresh password re-authentication (`reauthenticateWithCredential`), removes user-owned Firestore subcollections and singletons first, closes active published recruiter jobs instead of stranding applicants, deletes `users/{uid}`, and deletes the Firebase Auth account.
