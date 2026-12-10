import { FirebaseError } from 'firebase/app';
import { Timestamp } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const roadmapFsMocks = vi.hoisted(() => {
  const batchSet = vi.fn();
  const batchCommit = vi.fn().mockResolvedValue(undefined);
  let docSeq = 0;

  return {
    reload: vi.fn(),
    collection: vi.fn((_db: unknown, uCol: string, uid: string, subCol: string) => ({
      path: `${uCol}/${uid}/${subCol}`,
      subCol,
    })),
    doc: vi.fn((arg1: unknown, arg2?: unknown, arg3?: unknown, arg4?: unknown, arg5?: unknown) => {
      if (typeof arg2 === 'string' && typeof arg3 === 'string' && typeof arg4 === 'string' && typeof arg5 === 'string') {
        return {
          id: arg5,
          path: `${arg2}/${arg3}/${arg4}/${arg5}`,
        };
      }
      const colRef = arg1 as { path: string };
      if (typeof arg2 === 'string' && arg3 === undefined) {
        return {
          id: arg2,
          path: `${colRef.path}/${arg2}`,
        };
      }
      docSeq += 1;
      const id = `roadmapDoc${docSeq}`;
      return {
        id,
        path: `${colRef.path}/${id}`,
      };
    }),
    getDoc: vi.fn(),
    getDocs: vi.fn(),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),
    writeBatch: vi.fn(() => ({
      set: batchSet,
      commit: batchCommit,
    })),
    batchSet,
    batchCommit,
    query: vi.fn((colRef: unknown) => colRef),
    where: vi.fn(),
    limit: vi.fn(),
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    auth: { currentUser: null as unknown },
    db: { __mockDb: true },
  };
});

vi.mock('firebase/auth', async () => {
  const actual = await vi.importActual<typeof import('firebase/auth')>('firebase/auth');
  return {
    ...actual,
    getAuth: vi.fn(() => roadmapFsMocks.auth),
    setPersistence: vi.fn().mockResolvedValue(undefined),
    reload: roadmapFsMocks.reload,
  };
});

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    collection: roadmapFsMocks.collection,
    doc: roadmapFsMocks.doc,
    getDoc: roadmapFsMocks.getDoc,
    getDocs: roadmapFsMocks.getDocs,
    setDoc: roadmapFsMocks.setDoc,
    updateDoc: roadmapFsMocks.updateDoc,
    deleteDoc: roadmapFsMocks.deleteDoc,
    writeBatch: roadmapFsMocks.writeBatch,
    query: roadmapFsMocks.query,
    where: roadmapFsMocks.where,
    limit: roadmapFsMocks.limit,
    serverTimestamp: roadmapFsMocks.serverTimestamp,
  };
});

vi.mock('../../src/firebase', async () => {
  const actual = await vi.importActual<typeof import('../../src/firebase')>('../../src/firebase');
  return {
    ...actual,
    auth: roadmapFsMocks.auth,
    db: roadmapFsMocks.db,
    firebaseConfigError: null,
  };
});

import {
  formatRoadmapFirestoreError,
  learningRoadmapService,
} from '../../src/services/learningRoadmapService';
import {
  LearningRoadmapGenerateApiSuccessSchema,
  LearningRoadmapProgressPayloadSchema,
  buildMilestoneSchedule,
} from '../../src/schemas/learningRoadmapSchema';
import {
  SYNTHETIC_STUDENT_UID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';
import {
  SYNTHETIC_SKILL_GAP_RECORD,
  createSyntheticRoadmapData,
  createSyntheticRoadmapRecord,
} from '../fixtures/syntheticCareerChainFixtures';

describe('Learning Roadmap Service, Schemas & Progress Persistence Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    roadmapFsMocks.auth.currentUser = createMockFirebaseUser({ emailVerified: true });
    roadmapFsMocks.reload.mockResolvedValue(undefined);
    roadmapFsMocks.batchCommit.mockResolvedValue(undefined);
  });

  it('validates 15, 30, 60, and 90-day roadmap schemas and enforces daily study hour caps', () => {
    for (const days of [15, 30, 60, 90] as const) {
      const roadmap = createSyntheticRoadmapData(days);
      const parsed = LearningRoadmapGenerateApiSuccessSchema.safeParse({
        sourceSkillGapAnalysisId: SYNTHETIC_SKILL_GAP_RECORD.analysisId,
        targetRole: 'Software Developer',
        preferences: {
          durationDays: days,
          dailyHours: 2,
          learningLevel: 'Intermediate',
          learningStyle: 'Balanced',
        },
        roadmap,
      });
      expect(parsed.success).toBe(true);
      expect(buildMilestoneSchedule(days).length).toBeGreaterThanOrEqual(3);
    }

    const violatingRoadmap = createSyntheticRoadmapData(15);
    violatingRoadmap.days[0].estimatedMinutes = 180; // > 2 hrs * 60 = 120 mins cap
    const failed = LearningRoadmapGenerateApiSuccessSchema.safeParse({
      sourceSkillGapAnalysisId: SYNTHETIC_SKILL_GAP_RECORD.analysisId,
      targetRole: 'Software Developer',
      preferences: {
        durationDays: 15,
        dailyHours: 2,
        learningLevel: 'Intermediate',
        learningStyle: 'Balanced',
      },
      roadmap: violatingRoadmap,
    });
    expect(failed.success).toBe(false);
  });

  it('saves roadmap and initial canonical progress document atomically via writeBatch', async () => {
    roadmapFsMocks.getDoc.mockResolvedValue({ exists: () => false });
    const roadmap = createSyntheticRoadmapData(15);

    const saved = await learningRoadmapService.saveRoadmap(SYNTHETIC_STUDENT_UID, {
      roadmapId: 'rm15001',
      sourceSkillGapAnalysisId: SYNTHETIC_SKILL_GAP_RECORD.analysisId,
      sourceFileName: 'resume.pdf',
      targetRole: 'Software Developer',
      preferences: {
        durationDays: 15,
        dailyHours: 2,
        learningLevel: 'Intermediate',
        learningStyle: 'Balanced',
      },
      roadmap,
    });

    expect(saved.roadmapRecord.roadmapId).toBe('rm15001');
    expect(saved.progressRecord.roadmapId).toBe('rm15001');
    expect(saved.progressRecord.uid).toBe(SYNTHETIC_STUDENT_UID);
    expect(saved.progressRecord.currentDay).toBe(1);

    expect(roadmapFsMocks.writeBatch).toHaveBeenCalledTimes(1);
    expect(roadmapFsMocks.batchSet).toHaveBeenCalledTimes(2);
    expect(roadmapFsMocks.batchCommit).toHaveBeenCalledTimes(1);

    const progressWrite = roadmapFsMocks.batchSet.mock.calls[1][1] as Record<string, unknown>;
    expect(Object.keys(progressWrite).sort()).toEqual([
      'completedCapstoneItemIds',
      'completedMilestoneIds',
      'completedTaskIds',
      'currentDay',
      'roadmapId',
      'uid',
      'updatedAt',
    ]);
  });

  it('updates canonical existing progress documents via updateDoc without extra fields', async () => {
    const parentSnap = { exists: () => true, data: () => ({ uid: SYNTHETIC_STUDENT_UID }) };
    const existingProgressSnap = {
      exists: () => true,
      data: () => ({
        roadmapId: 'rm15001',
        uid: SYNTHETIC_STUDENT_UID,
        completedTaskIds: [],
        completedMilestoneIds: [],
        completedCapstoneItemIds: [],
        currentDay: 1,
        updatedAt: Timestamp.now(),
      }),
    };
    roadmapFsMocks.getDoc
      .mockResolvedValueOnce(parentSnap)
      .mockResolvedValueOnce(existingProgressSnap);
    roadmapFsMocks.updateDoc.mockResolvedValue(undefined);

    const persisted = await learningRoadmapService.saveRoadmapProgress(SYNTHETIC_STUDENT_UID, {
      roadmapId: 'rm15001',
      uid: SYNTHETIC_STUDENT_UID,
      completedTaskIds: ['day-1'],
      completedMilestoneIds: [],
      completedCapstoneItemIds: [],
      currentDay: 2,
    });

    expect(persisted.completedTaskIds).toEqual(['day-1']);
    expect(persisted.currentDay).toBe(2);
    expect(roadmapFsMocks.updateDoc).toHaveBeenCalledTimes(1);
    expect(roadmapFsMocks.setDoc).not.toHaveBeenCalled();

    const updatedFields = roadmapFsMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(Object.keys(updatedFields).sort()).toEqual([
      'completedCapstoneItemIds',
      'completedMilestoneIds',
      'completedTaskIds',
      'currentDay',
      'updatedAt',
    ]);
  });

  it('recreates non-canonical legacy progress documents cleanly when unexpected keys exist', async () => {
    const parentSnap = { exists: () => true, data: () => ({ uid: SYNTHETIC_STUDENT_UID }) };
    const legacyProgressSnap = {
      exists: () => true,
      data: () => ({
        roadmapId: 'rm15001',
        uid: SYNTHETIC_STUDENT_UID,
        completedTaskIds: [],
        completedMilestoneIds: [],
        completedCapstoneItemIds: [],
        currentDay: 1,
        createdAt: Timestamp.now(), // unexpected legacy field
        updatedAt: Timestamp.now(),
      }),
    };
    roadmapFsMocks.getDoc
      .mockResolvedValueOnce(parentSnap)
      .mockResolvedValueOnce(legacyProgressSnap);
    roadmapFsMocks.deleteDoc.mockResolvedValue(undefined);
    roadmapFsMocks.setDoc.mockResolvedValue(undefined);

    const persisted = await learningRoadmapService.saveRoadmapProgress(SYNTHETIC_STUDENT_UID, {
      roadmapId: 'rm15001',
      uid: SYNTHETIC_STUDENT_UID,
      completedTaskIds: ['day-1'],
      completedMilestoneIds: [],
      completedCapstoneItemIds: ['cap-1'],
      currentDay: 2,
    });

    expect(persisted.completedTaskIds).toEqual(['day-1']);
    expect(roadmapFsMocks.deleteDoc).toHaveBeenCalledTimes(1);
    expect(roadmapFsMocks.setDoc).toHaveBeenCalledTimes(1);
    const recreatedDoc = roadmapFsMocks.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect('createdAt' in recreatedDoc).toBe(false);
    expect(
      LearningRoadmapProgressPayloadSchema.safeParse({
        ...recreatedDoc,
        updatedAt: undefined,
      }).success,
    ).toBe(true);
  });

  it('refuses orphaned progress writes when parent learningRoadmaps document is missing', async () => {
    roadmapFsMocks.getDoc.mockResolvedValueOnce({ exists: () => false });

    await expect(
      learningRoadmapService.saveRoadmapProgress(SYNTHETIC_STUDENT_UID, {
        roadmapId: 'missingRoadmap001',
        uid: SYNTHETIC_STUDENT_UID,
        completedTaskIds: ['day-1'],
        completedMilestoneIds: [],
        completedCapstoneItemIds: [],
        currentDay: 2,
      }),
    ).rejects.toThrow(/Save your learning roadmap before persisting/i);
    expect(roadmapFsMocks.updateDoc).not.toHaveBeenCalled();
    expect(roadmapFsMocks.setDoc).not.toHaveBeenCalled();
  });

  it('restores multiple saved roadmaps and independent progress records across refresh/reauth', async () => {
    const rm15 = createSyntheticRoadmapRecord(15);
    const rm30 = createSyntheticRoadmapRecord(30);

    roadmapFsMocks.getDocs
      .mockResolvedValueOnce({
        docs: [
          {
            id: rm15.roadmapId,
            data: () => ({
              ...rm15,
              createdAt: Timestamp.fromMillis(1735948800000),
            }),
          },
          {
            id: rm30.roadmapId,
            data: () => ({
              ...rm30,
              targetRole: 'Business Analyst',
              createdAt: Timestamp.fromMillis(1736035200000),
            }),
          },
        ],
      })
      .mockResolvedValueOnce({
        docs: [
          {
            id: rm15.roadmapId,
            data: () => ({
              roadmapId: rm15.roadmapId,
              uid: SYNTHETIC_STUDENT_UID,
              completedTaskIds: ['day-1', 'day-2'],
              completedMilestoneIds: [],
              completedCapstoneItemIds: ['cap-1'],
              currentDay: 3,
              updatedAt: Timestamp.fromMillis(1736100000000),
            }),
          },
          {
            id: rm30.roadmapId,
            data: () => ({
              roadmapId: rm30.roadmapId,
              uid: SYNTHETIC_STUDENT_UID,
              completedTaskIds: [],
              completedMilestoneIds: [],
              completedCapstoneItemIds: [],
              currentDay: 1,
              updatedAt: Timestamp.fromMillis(1736100000000),
            }),
          },
        ],
      });

    const roadmaps = await learningRoadmapService.getSavedRoadmaps(SYNTHETIC_STUDENT_UID);
    const progressMap = await learningRoadmapService.getAllRoadmapProgress(SYNTHETIC_STUDENT_UID);

    expect(roadmaps).toHaveLength(2);
    expect(roadmaps[0].targetRole).toBe('Business Analyst');
    expect(progressMap[rm15.roadmapId].completedTaskIds).toEqual(['day-1', 'day-2']);
    expect(progressMap[rm15.roadmapId].completedCapstoneItemIds).toEqual(['cap-1']);
    expect(progressMap[rm30.roadmapId].completedTaskIds).toEqual([]);
  });

  it('formats Firestore permission errors clearly for progress tracking diagnostics', () => {
    const permErr = new FirebaseError('permission-denied', 'Missing or insufficient permissions.');
    const formatted = formatRoadmapFirestoreError(permErr);
    expect(formatted.isPermissionDenied).toBe(true);
    expect(formatted.message).toMatch(/email is verified/i);
    expect(formatted.message).toMatch(/learningRoadmaps/i);
  });
});
