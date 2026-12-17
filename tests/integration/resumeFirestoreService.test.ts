import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  reload: vi.fn(),
  collection: vi.fn((_db: unknown, uCol: string, uid: string, subCol: string) => ({
    path: `${uCol}/${uid}/${subCol}`,
  })),
  doc: vi.fn((colRef: { path: string }) => ({
    id: 'generatedDocId001',
    path: `${colRef.path}/generatedDocId001`,
  })),
  setDoc: vi.fn(),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  query: vi.fn((colRef: unknown) => colRef),
  where: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  auth: { currentUser: null as unknown },
  db: { __mockDb: true },
}));

vi.mock('firebase/auth', async () => {
  const actual = await vi.importActual<typeof import('firebase/auth')>('firebase/auth');
  return {
    ...actual,
    getAuth: vi.fn(() => fsMocks.auth),
    setPersistence: vi.fn().mockResolvedValue(undefined),
    reload: fsMocks.reload,
  };
});

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    collection: fsMocks.collection,
    doc: fsMocks.doc,
    setDoc: fsMocks.setDoc,
    getDocs: fsMocks.getDocs,
    deleteDoc: fsMocks.deleteDoc,
    query: fsMocks.query,
    where: fsMocks.where,
    limit: fsMocks.limit,
    serverTimestamp: fsMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>('../../src/firebase');
  return {
    ...actual,
    auth: fsMocks.auth,
    db: fsMocks.db,
    firebaseConfigError: null,
  };
});

import { resumeService } from '../../src/services/resumeService';
import { SYNTHETIC_STUDENT_UID, createMockFirebaseUser } from '../fixtures/syntheticAuthFixtures';
import {
  PII_HEAVY_RESUME_TEXT,
  SYNTHETIC_GEMINI_ANALYSIS_RESULT,
} from '../fixtures/syntheticResumeFixtures';

describe('Resume Service Persistence & API Client Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fsMocks.auth.currentUser = createMockFirebaseUser({ emailVerified: true });
    fsMocks.reload.mockResolvedValue(undefined);
  });

  it('sanitizes PII before calling /api/resume/analyze and validates response payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          targetRole: 'Data Analyst',
          analysis: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await resumeService.analyzeResumeWithAI({
      resumeText: PII_HEAVY_RESUME_TEXT,
      targetRole: 'Data Analyst',
      consentConfirmed: true,
    });

    expect(response.targetRole).toBe('Data Analyst');
    expect(response.analysis.overallScore).toBe(79);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(String(init.body)) as { resumeText: string };
    expect(sentBody.resumeText).not.toContain('alex.candidate@example.com');
    expect(sentBody.resumeText).toContain('[EMAIL_REDACTED]');
    expect(sentBody.resumeText).toContain('2021 - 2025');
  });

  it('persists validated resume report to Firestore under users/{uid}/resumeAnalyses', async () => {
    fsMocks.setDoc.mockResolvedValue(undefined);

    const saved = await resumeService.saveResumeAnalysis(SYNTHETIC_STUDENT_UID, {
      fileName: 'synthetic-resume.pdf',
      targetRole: 'Software Developer',
      results: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
    });

    expect(saved.analysisId).toBe('generatedDocId001');
    expect(saved.uid).toBe(SYNTHETIC_STUDENT_UID);
    expect(fsMocks.setDoc).toHaveBeenCalledTimes(1);

    const payload = fsMocks.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.analysisId).toBe('generatedDocId001');
    expect(payload.uid).toBe(SYNTHETIC_STUDENT_UID);
    expect(payload.createdAt).toBe('SERVER_TIMESTAMP');
  });

  it('refuses saving malformed resume analysis objects before hitting Firestore', async () => {
    await expect(
      resumeService.saveResumeAnalysis(SYNTHETIC_STUDENT_UID, {
        fileName: 'synthetic-resume.pdf',
        targetRole: 'Software Developer',
        results: {
          ...SYNTHETIC_GEMINI_ANALYSIS_RESULT,
          overallScore: 150, // out of [0, 100] bounds
        },
      }),
    ).rejects.toThrow(/incomplete analysis report/i);

    expect(fsMocks.setDoc).not.toHaveBeenCalled();
  });

  it('retrieves and sorts saved resume analysis history newest-first while skipping corrupted docs', async () => {
    fsMocks.getDocs.mockResolvedValue({
      docs: [
        {
          id: 'older-doc',
          data: () => ({
            analysisId: 'older-doc',
            uid: SYNTHETIC_STUDENT_UID,
            fileName: 'older.pdf',
            targetRole: 'Data Analyst',
            results: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
            createdAt: Timestamp.fromMillis(1700000000000),
          }),
        },
        {
          id: 'corrupt-doc',
          data: () => ({
            analysisId: 'corrupt-doc',
            uid: SYNTHETIC_STUDENT_UID,
            results: { broken: true },
          }),
        },
        {
          id: 'newer-doc',
          data: () => ({
            analysisId: 'newer-doc',
            uid: SYNTHETIC_STUDENT_UID,
            fileName: 'newer.pdf',
            targetRole: 'Software Developer',
            results: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
            createdAt: Timestamp.fromMillis(1735000000000),
          }),
        },
      ],
    });

    const history = await resumeService.getResumeAnalysisHistory(SYNTHETIC_STUDENT_UID);

    expect(history).toHaveLength(2);
    expect(history[0].analysisId).toBe('newer-doc');
    expect(history[1].analysisId).toBe('older-doc');
  });

  it('blocks unverified users from running AI resume analysis or saving reports', async () => {
    fsMocks.auth.currentUser = createMockFirebaseUser({ emailVerified: false });

    await expect(
      resumeService.analyzeResumeWithAI({
        resumeText: PII_HEAVY_RESUME_TEXT,
        targetRole: 'Software Developer',
        consentConfirmed: true,
      }),
    ).rejects.toThrow(/Email verification is required/i);
  });

  it('saves distinct domain reports with unique document IDs and recovers older serialized/oversized saved records', async () => {
    let seq = 0;
    fsMocks.doc.mockImplementation((colRef: { path: string }) => {
      seq += 1;
      const id = `uniqueDoc00${seq}`;
      return { id, path: `${colRef.path}/${id}` };
    });
    fsMocks.setDoc.mockResolvedValue(undefined);

    const fullStackSaved = await resumeService.saveResumeAnalysis(SYNTHETIC_STUDENT_UID, {
      fileName: 'Kavya_FullStack.pdf',
      targetRole: 'Full Stack Developer',
      results: { ...SYNTHETIC_GEMINI_ANALYSIS_RESULT, overallScore: 72 },
      idempotencyKey: 'run-fullstack-1',
    });

    const healthcareSaved = await resumeService.saveResumeAnalysis(SYNTHETIC_STUDENT_UID, {
      fileName: 'Kavya_Healthcare.pdf',
      targetRole: 'Healthcare',
      results: { ...SYNTHETIC_GEMINI_ANALYSIS_RESULT, overallScore: 75 },
      idempotencyKey: 'run-healthcare-2',
    });

    // Duplicate retry with the same idempotencyKey returns the cached record without overwriting or duplicating.
    const duplicateRetry = await resumeService.saveResumeAnalysis(SYNTHETIC_STUDENT_UID, {
      fileName: 'Kavya_Healthcare.pdf',
      targetRole: 'Healthcare',
      results: { ...SYNTHETIC_GEMINI_ANALYSIS_RESULT, overallScore: 75 },
      idempotencyKey: 'run-healthcare-2',
    });

    expect(fullStackSaved.analysisId).toBe('uniqueDoc001');
    expect(healthcareSaved.analysisId).toBe('uniqueDoc002');
    expect(duplicateRetry.analysisId).toBe('uniqueDoc002');
    expect(fsMocks.setDoc).toHaveBeenCalledTimes(2);

    const dec10Millis = Date.UTC(2026, 11, 10, 12, 0, 0);
    const dec13Millis = Date.UTC(2026, 11, 13, 12, 0, 0);

    fsMocks.getDocs.mockResolvedValue({
      docs: [
        {
          id: 'dec10-fullstack',
          data: () => ({
            analysisId: 'dec10-fullstack',
            uid: SYNTHETIC_STUDENT_UID,
            fileName: 'Kavya Salannagari FullStack Developer.pdf',
            targetRole: 'Full Stack Developer',
            results: {
              overallScore: 72,
              roleRelevanceScore: 74,
              resumeStructureScore: 70,
              projectExperienceScore: 72,
              technicalSkills: ['React', 'Node.js'],
              projectExperience: [
                'Full-stack career platform exceeding the legacy 320-character limit: ' +
                  'Built with TypeScript, Express, and Firestore using isolated per-user collections and deterministic validation rules across modules. '.repeat(3),
              ],
            },
            createdAt: { seconds: Math.floor(dec10Millis / 1000), nanoseconds: 0 },
          }),
        },
        {
          id: 'dec13-healthcare',
          data: () => ({
            analysisId: 'dec13-healthcare',
            uid: SYNTHETIC_STUDENT_UID,
            fileName: 'Healthcare_Resume.pdf',
            targetRole: 'Healthcare',
            results: { ...SYNTHETIC_GEMINI_ANALYSIS_RESULT, overallScore: 75 },
            createdAt: Timestamp.fromMillis(dec13Millis),
          }),
        },
      ],
    });

    const loaded = await resumeService.getResumeAnalysisHistory(SYNTHETIC_STUDENT_UID);
    expect(loaded).toHaveLength(2);
    expect(loaded[0].analysisId).toBe('dec13-healthcare');
    expect(loaded[0].results.overallScore).toBe(75);
    expect(loaded[1].analysisId).toBe('dec10-fullstack');
    expect(loaded[1].results.overallScore).toBe(72);
    expect(loaded[1].createdAt?.toMillis()).toBe(dec10Millis);
  });
});
