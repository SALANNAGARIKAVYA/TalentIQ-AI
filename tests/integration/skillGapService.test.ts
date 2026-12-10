import { FirebaseError } from 'firebase/app';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const skillGapFsMocks = vi.hoisted(() => ({
  reload: vi.fn(),
  collection: vi.fn((_db: unknown, uCol: string, uid: string, subCol: string) => ({
    path: `${uCol}/${uid}/${subCol}`,
  })),
  doc: vi.fn((colRef: { path: string }, docId?: string) => ({
    id: docId ?? 'gapGenerated001',
    path: `${colRef.path}/${docId ?? 'gapGenerated001'}`,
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
    getAuth: vi.fn(() => skillGapFsMocks.auth),
    setPersistence: vi.fn().mockResolvedValue(undefined),
    reload: skillGapFsMocks.reload,
  };
});

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    collection: skillGapFsMocks.collection,
    doc: skillGapFsMocks.doc,
    setDoc: skillGapFsMocks.setDoc,
    getDocs: skillGapFsMocks.getDocs,
    deleteDoc: skillGapFsMocks.deleteDoc,
    query: skillGapFsMocks.query,
    where: skillGapFsMocks.where,
    limit: skillGapFsMocks.limit,
    serverTimestamp: skillGapFsMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>('../../src/firebase');
  return {
    ...actual,
    auth: skillGapFsMocks.auth,
    db: skillGapFsMocks.db,
    firebaseConfigError: null,
  };
});

import {
  formatFirestoreActionError,
  skillGapService,
} from '../../src/services/skillGapService';
import { parseAndNormalizeSkillGapEvaluation } from '../../src/schemas/skillGapSchema';
import {
  SYNTHETIC_STUDENT_UID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';
import {
  SYNTHETIC_RESUME_RECORD,
  SYNTHETIC_SKILL_GAP_RECORD,
} from '../fixtures/syntheticCareerChainFixtures';

describe('Skill Gap Service, Schema Normalization & Firestore Persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    skillGapFsMocks.auth.currentUser = createMockFirebaseUser({ emailVerified: true });
    skillGapFsMocks.reload.mockResolvedValue(undefined);
  });

  it('normalizes markdown-fenced Gemini skill gap JSON and deduplicates repeated skills', () => {
    const raw = [
      '```json',
      JSON.stringify({
        summary: 'Candidate needs Kubernetes and GraphQL depth.',
        skillEvaluations: [
          {
            skillName: 'Kubernetes',
            skillCategory: 'DevOps',
            importance: 'critical',
            learningPriority: 'high',
            whyRelevant: 'Container orchestration',
            recommendedTopics: ['Pods', 'Services', 'Pods'],
            practicalExercise: 'Deploy pod',
            estimatedDuration: '1 week',
          },
          {
            skillName: 'kubernetes',
            skillCategory: 'DevOps',
            importance: 'high',
            learningPriority: 'low',
            whyRelevant: 'Duplicate entry should be stripped',
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseAndNormalizeSkillGapEvaluation(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.skillEvaluations).toHaveLength(1);
      expect(parsed.data.skillEvaluations[0].importance).toBe('Critical');
      expect(parsed.data.skillEvaluations[0].learningPriority).toBe('High');
      expect(parsed.data.skillEvaluations[0].recommendedTopics).toEqual(['Pods', 'Services']);
      expect(parsed.data.verificationDisclaimer).toMatch(/not explicitly evidenced/i);
    }
  });

  it('calls /api/skill-gap/analyze with Bearer token and validates API response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          sourceResumeAnalysisId: SYNTHETIC_RESUME_RECORD.analysisId,
          targetRole: 'Software Developer',
          evaluation: SYNTHETIC_SKILL_GAP_RECORD.evaluation,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const evaluation = await skillGapService.evaluateSkillGapsWithAI(SYNTHETIC_RESUME_RECORD);
    expect(evaluation.skillEvaluations).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/skill-gap/analyze');
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer /);
  });

  it('persists and loads sorted Skill Gap evaluations under users/{uid}/skillGapAnalyses', async () => {
    skillGapFsMocks.setDoc.mockResolvedValue(undefined);
    const saved = await skillGapService.saveSkillGapAnalysis(SYNTHETIC_STUDENT_UID, {
      sourceResumeAnalysisId: SYNTHETIC_RESUME_RECORD.analysisId,
      sourceFileName: SYNTHETIC_RESUME_RECORD.fileName,
      targetRole: 'Software Developer',
      coverageMetrics: SYNTHETIC_SKILL_GAP_RECORD.coverageMetrics,
      evaluation: SYNTHETIC_SKILL_GAP_RECORD.evaluation,
    });
    expect(saved.analysisId).toBe('gapGenerated001');
    expect(skillGapFsMocks.setDoc).toHaveBeenCalledTimes(1);

    skillGapFsMocks.getDocs.mockResolvedValue({
      docs: [
        {
          id: 'olderGap',
          data: () => ({
            ...SYNTHETIC_SKILL_GAP_RECORD,
            analysisId: 'olderGap',
            createdAt: Timestamp.fromMillis(1700000000000),
          }),
        },
        {
          id: 'newerGap',
          data: () => ({
            ...SYNTHETIC_SKILL_GAP_RECORD,
            analysisId: 'newerGap',
            createdAt: Timestamp.fromMillis(1740000000000),
          }),
        },
      ],
    });

    const history = await skillGapService.getSkillGapHistory(SYNTHETIC_STUDENT_UID);
    expect(history).toHaveLength(2);
    expect(history[0].analysisId).toBe('newerGap');
    expect(history[1].analysisId).toBe('olderGap');
  });

  it('formats permission-denied Firestore errors clearly', () => {
    const err = new FirebaseError('permission-denied', 'Missing or insufficient permissions.');
    const formatted = formatFirestoreActionError(err);
    expect(formatted.isPermissionDenied).toBe(true);
    expect(formatted.message).toMatch(/skillGapAnalyses/i);
  });
});
