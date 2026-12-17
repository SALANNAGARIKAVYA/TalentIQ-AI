# Contributing to TalentIQ AI

Thank you for contributing to TalentIQ AI!

## Development Principles

1. **Preserve Existing Modules & Data Integrity**
   - Do not modify existing Firebase project/database identifiers in `firebase-applet-config.json`.
   - Never fabricate metrics, job listings, or test outputs. All student readiness, coding, assessment, and recruiter analytics must derive from actual persisted records.
2. **Schema-First Validation**
   - Define shared TypeScript & Zod schemas in `src/schemas/` and enforce them consistently on both client inputs and Express API routes (`server.ts`, `server/*`).
   - Keep `firestore.rules` and `firebase-blueprint.json` synchronized with any schema or collection changes.
3. **Security & Privacy**
   - Never commit `.env.local`, service account JSON keys, or API secrets.
   - Keep server secrets strictly inside Node.js (`server.ts`, `server/*`).
   - Always validate `firestore.rules` with `npx eslint firestore.rules` before deploying.

## Verification Checklist Before Submitting Changes

Run these commands locally and verify all pass:

```bash
npx eslint firestore.rules
npm run lint
npm test
npm run build
```

When modifying UI flows or backend endpoints, add matching Vitest unit/integration tests under `tests/unit/` or `tests/integration/`.
