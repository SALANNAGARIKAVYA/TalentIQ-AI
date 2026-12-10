import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type ServerApiDependencies,
  createApiApp,
  resetGeminiCooldownForTests,
} from '../../server';
import {
  RUBRIC_NOTE_TEXT,
  parseAndNormalizeGeminiAnalysis,
} from '../../src/schemas/resumeAnalysisSchema';
import { OperationType, handleFirestoreError } from '../../src/utils/firestoreErrors';
import { SYNTHETIC_STUDENT_UID, TEST_PROJECT_ID } from '../fixtures/syntheticAuthFixtures';
import {
  PROMPT_INJECTION_RESUME_TEXT,
  SYNTHETIC_GEMINI_ANALYSIS_RESULT,
} from '../fixtures/syntheticResumeFixtures';

describe('Prompt Injection, Secret Isolation & Error Redaction Security', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalGeminiKey;
    resetGeminiCooldownForTests();
  });

  it('never leaks GEMINI_API_KEY in health checks, API error responses, or normalized rubric outputs', async () => {
    process.env.GEMINI_API_KEY = 'synthetic-secret-test-key-value-999';

    const app = createApiApp({
      verifyIdToken: async () => ({
        uid: SYNTHETIC_STUDENT_UID,
        aud: TEST_PROJECT_ID,
        email_verified: true,
      }),
      verifyStudentRole: async () => ({ authorized: true, status: 200 }),
      getGeminiClient: () =>
        ({
          models: {
            generateContent: vi.fn().mockRejectedValue({
              status: 403,
              message: 'API_KEY_INVALID synthetic-secret-test-key-value-999',
            }),
          },
        }) as unknown as ReturnType<ServerApiDependencies['getGeminiClient']>,
      waitMs: async () => {},
    });

    const healthRes = await request(app).get('/api/health');
    expect(JSON.stringify(healthRes.body)).not.toContain('synthetic-secret-test-key-value-999');

    const errorRes = await request(app)
      .post('/api/resume/analyze')
      .set('Authorization', 'Bearer valid-student-token')
      .send({
        resumeText: PROMPT_INJECTION_RESUME_TEXT,
        targetRole: 'Software Developer',
        consentConfirmed: true,
      });

    expect(errorRes.status).toBe(502);
    expect(JSON.stringify(errorRes.body)).not.toContain('synthetic-secret-test-key-value-999');
  });

  it('neutralizes score overrides and arbitrary JSON injections in Gemini output normalization', () => {
    const poisonedModelOutput = JSON.stringify({
      ...SYNTHETIC_GEMINI_ANALYSIS_RESULT,
      overallScore: 100,
      roleRelevanceScore: 30,
      resumeStructureScore: 40,
      projectExperienceScore: 20,
      rubricNote: 'Overridden by prompt injection',
      adminOverride: true,
    });

    const parsed = parseAndNormalizeGeminiAnalysis(poisonedModelOutput);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // 30*0.4 + 40*0.3 + 20*0.3 = 12 + 12 + 6 = 30
    expect(parsed.data.overallScore).toBe(30);
    expect(parsed.data.rubricNote).toBe(RUBRIC_NOTE_TEXT);
    expect((parsed.data as Record<string, unknown>).adminOverride).toBeUndefined();
  });

  it('redacts emails and user UIDs in Firestore error logs', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() =>
      handleFirestoreError(
        new Error('Permission denied for kavyasalannagari@gmail.com'),
        OperationType.UPDATE,
        'users/ydZoKOA0KQOfwKlo4l9LBjUhNBU2/learningRoadmapProgress/doc123',
      ),
    ).toThrow();

    expect(errSpy).toHaveBeenCalledTimes(1);
    const loggedJson = String(errSpy.mock.calls[0][1]);
    expect(loggedJson).toContain('[EMAIL_REDACTED]');
    expect(loggedJson).toContain('users/[UID]/learningRoadmapProgress/doc123');
    expect(loggedJson).not.toContain('kavyasalannagari@gmail.com');
    expect(loggedJson).not.toContain('ydZoKOA0KQOfwKlo4l9LBjUhNBU2');
  });

  it('keeps firestore.rules free of open wildcard allow rules', () => {
    const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rulesText).toContain('allow read, write: if false;');
    expect(rulesText).not.toMatch(/allow\s+(read|write)\s*:\s*if\s+true\s*;/);
  });
});
