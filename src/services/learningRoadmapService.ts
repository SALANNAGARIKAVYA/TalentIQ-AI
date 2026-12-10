import { FirebaseError } from 'firebase/app';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { reload } from 'firebase/auth';
import { auth, db, firebaseConfigError, mapFirebaseError } from '../firebase';
import {
  LearningPreferences,
  LearningRoadmapData,
  LearningRoadmapProgressPayload,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  SkillGapAnalysisRecord,
} from '../types';
import {
  ResumeAnalyzeApiErrorSchema,
  formatZodIssuePaths,
} from '../schemas/resumeAnalysisSchema';
import {
  LearningPreferencesSchema,
  LearningRoadmapDataSchema,
  LearningRoadmapGenerateApiSuccessSchema,
  LearningRoadmapProgressPayloadSchema,
} from '../schemas/learningRoadmapSchema';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const ROADMAPS_SUBCOLLECTION = 'learningRoadmaps';
const ROADMAP_PROGRESS_SUBCOLLECTION = 'learningRoadmapProgress';
const MAX_FIRESTORE_DOC_BYTES = 900_000;

export type LearningRoadmapErrorSource =
  | 'gemini'
  | 'firestore'
  | 'auth'
  | 'network'
  | 'validation';

export class LearningRoadmapServiceError extends Error {
  readonly source: LearningRoadmapErrorSource;
  readonly stage?: string;
  readonly status?: number;
  readonly isPermissionDenied: boolean;

  constructor(
    message: string,
    options: {
      source: LearningRoadmapErrorSource;
      stage?: string;
      status?: number;
      isPermissionDenied?: boolean;
    },
  ) {
    super(message);
    this.name = 'LearningRoadmapServiceError';
    this.source = options.source;
    this.stage = options.stage;
    this.status = options.status;
    this.isPermissionDenied = Boolean(options.isPermissionDenied);
  }
}

export function isRoadmapFirestorePermissionError(error: unknown): boolean {
  if (error instanceof LearningRoadmapServiceError) {
    return error.source === 'firestore' && error.isPermissionDenied;
  }
  if (error instanceof FirebaseError) {
    return (
      error.code === 'permission-denied' ||
      error.code === 'firestore/permission-denied'
    );
  }
  if (error instanceof Error) {
    const lower = error.message.toLowerCase();
    return (
      lower.includes('permission-denied') ||
      lower.includes('missing or insufficient permissions') ||
      lower.includes('permission denied by firestore')
    );
  }
  return false;
}

export function formatRoadmapFirestoreError(error: unknown): {
  isPermissionDenied: boolean;
  message: string;
} {
  const permissionDenied = isRoadmapFirestorePermissionError(error);
  const mapped = mapFirebaseError(error);
  if (permissionDenied) {
    return {
      isPermissionDenied: true,
      message: `${mapped} Ensure your email is verified, your user role is student, and the updated Firestore rules for learningRoadmaps and learningRoadmapProgress are published.`,
    };
  }
  return {
    isPermissionDenied: false,
    message: mapped,
  };
}

function ensureDb() {
  if (!db) {
    throw new LearningRoadmapServiceError(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
      { source: 'firestore' },
    );
  }
  return db;
}

async function getFreshVerifiedIdToken(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new LearningRoadmapServiceError(
      'You must be signed in to perform this action.',
      { source: 'auth', status: 401 },
    );
  }

  await reload(currentUser);
  if (!currentUser.emailVerified) {
    throw new LearningRoadmapServiceError(
      'Email verification is required before using Personalized Learning Roadmaps.',
      { source: 'auth', status: 403 },
    );
  }

  return currentUser.getIdToken(true);
}

export function doPreferencesMatch(
  a: LearningPreferences,
  b: LearningPreferences,
): boolean {
  return (
    a.durationDays === b.durationDays &&
    a.dailyHours === b.dailyHours &&
    a.learningLevel === b.learningLevel &&
    a.learningStyle === b.learningStyle
  );
}

export const learningRoadmapService = {
  async generateRoadmapWithAI(
    skillGapRecord: SkillGapAnalysisRecord,
    preferences: LearningPreferences,
  ): Promise<{
    sourceSkillGapAnalysisId: string;
    targetRole: string;
    preferences: LearningPreferences;
    roadmap: LearningRoadmapData;
  }> {
    const prefsCheck = LearningPreferencesSchema.safeParse(preferences);
    if (!prefsCheck.success) {
      const fields = formatZodIssuePaths(prefsCheck.error);
      throw new LearningRoadmapServiceError(
        `Invalid learning preferences (${fields.join(', ')}).`,
        { source: 'validation' },
      );
    }

    const idToken = await getFreshVerifiedIdToken();

    let response: globalThis.Response;
    try {
      response = await fetch('/api/learning-roadmap/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          sourceSkillGapAnalysisId: skillGapRecord.analysisId,
          targetRole: skillGapRecord.targetRole,
          preferences: prefsCheck.data,
          coveragePercentage: skillGapRecord.coverageMetrics.coveragePercentage,
          skillGapSummary: skillGapRecord.evaluation.summary.slice(0, 800),
          skillEvaluations: skillGapRecord.evaluation.skillEvaluations.map(
            (item) => ({
              skillName: item.skillName,
              skillCategory: item.skillCategory,
              importance: item.importance,
              learningPriority: item.learningPriority,
              recommendedTopics: item.recommendedTopics,
              practicalExercise: item.practicalExercise,
              estimatedDuration: item.estimatedDuration,
            }),
          ),
        }),
      });
    } catch {
      throw new LearningRoadmapServiceError(
        'Network error while contacting the TalentIQ AI server. Check your connection and try again.',
        { source: 'network' },
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    const rawBody = await response.text();
    let payload: unknown = null;
    let jsonParseFailed = false;

    if (rawBody.trim()) {
      try {
        payload = JSON.parse(rawBody);
      } catch {
        jsonParseFailed = true;
        payload = null;
      }
    }

    if (!response.ok) {
      const parsedError = ResumeAnalyzeApiErrorSchema.safeParse(payload);
      if (parsedError.success) {
        const stage = parsedError.data.stage;
        const source: LearningRoadmapErrorSource =
          stage === 'firebase_auth' ||
          stage === 'email_verification' ||
          stage === 'student_role'
            ? stage === 'student_role' &&
              parsedError.data.error.includes('Firestore')
              ? 'firestore'
              : 'auth'
            : stage === 'validation'
              ? 'validation'
              : 'gemini';

        throw new LearningRoadmapServiceError(parsedError.data.error, {
          source,
          stage,
          status: response.status,
          isPermissionDenied:
            source === 'firestore' ||
            parsedError.data.error.includes('Firestore security rules'),
        });
      }

      const fallbackDetail = rawBody
        ? rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
        : '';
      throw new LearningRoadmapServiceError(
        fallbackDetail
          ? `Roadmap generation failed (HTTP ${response.status}): ${fallbackDetail}`
          : `Roadmap generation failed (HTTP ${response.status}).`,
        { source: 'gemini', status: response.status },
      );
    }

    if (!rawBody.trim()) {
      throw new LearningRoadmapServiceError(
        `Roadmap server returned an empty response (HTTP ${response.status}). Please try again.`,
        { source: 'gemini', status: response.status },
      );
    }

    if (jsonParseFailed) {
      const isHtml =
        contentType.includes('text/html') || /^\s*</.test(rawBody);
      throw new LearningRoadmapServiceError(
        isHtml
          ? `Roadmap endpoint returned HTML instead of JSON (HTTP ${response.status}). Refresh the page or verify the backend server is running.`
          : `Roadmap server returned malformed JSON (HTTP ${response.status}). Please try again.`,
        { source: 'gemini', status: response.status },
      );
    }

    const validation =
      LearningRoadmapGenerateApiSuccessSchema.safeParse(payload);
    if (!validation.success) {
      const invalidFields = formatZodIssuePaths(validation.error);
      throw new LearningRoadmapServiceError(
        `Generated roadmap did not match the expected structure (fields: ${invalidFields.join(', ')}).`,
        { source: 'validation', status: response.status },
      );
    }

    return validation.data;
  },

  createDraftRoadmapId(uid: string): string {
    if (!db || !uid) {
      return `roadmap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    }
    const collectionRef = collection(
      db,
      USERS_COLLECTION,
      uid,
      ROADMAPS_SUBCOLLECTION,
    );
    return doc(collectionRef).id;
  },

  async saveRoadmap(
    uid: string,
    input: {
      roadmapId?: string;
      sourceSkillGapAnalysisId: string;
      sourceFileName: string;
      targetRole: string;
      preferences: LearningPreferences;
      roadmap: LearningRoadmapData;
      initialProgress?: Pick<
        LearningRoadmapProgressPayload,
        | 'completedTaskIds'
        | 'completedMilestoneIds'
        | 'completedCapstoneItemIds'
        | 'currentDay'
      >;
    },
  ): Promise<{
    roadmapRecord: LearningRoadmapRecord;
    progressRecord: LearningRoadmapProgressRecord;
  }> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const prefsCheck = LearningPreferencesSchema.safeParse(input.preferences);
    if (!prefsCheck.success) {
      const fields = formatZodIssuePaths(prefsCheck.error);
      throw new LearningRoadmapServiceError(
        `Invalid learning preferences (${fields.join(', ')}).`,
        { source: 'validation' },
      );
    }

    const roadmapCheck = LearningRoadmapDataSchema.safeParse(input.roadmap);
    if (!roadmapCheck.success) {
      const fields = formatZodIssuePaths(roadmapCheck.error);
      throw new LearningRoadmapServiceError(
        `Refused to save invalid learning roadmap (${fields.join(', ')}).`,
        { source: 'validation' },
      );
    }

    const collectionRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      ROADMAPS_SUBCOLLECTION,
    );

    const requestedId =
      typeof input.roadmapId === 'string' &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(input.roadmapId.trim())
        ? input.roadmapId.trim()
        : null;

    const roadmapDocRef = requestedId
      ? doc(collectionRef, requestedId)
      : doc(collectionRef);
    const roadmapPath = `${USERS_COLLECTION}/${uid}/${ROADMAPS_SUBCOLLECTION}/${roadmapDocRef.id}`;
    const progressDocRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      ROADMAP_PROGRESS_SUBCOLLECTION,
      roadmapDocRef.id,
    );

    const initialProgressCheck = input.initialProgress
      ? LearningRoadmapProgressPayloadSchema.safeParse({
          roadmapId: roadmapDocRef.id,
          uid,
          completedTaskIds: input.initialProgress.completedTaskIds,
          completedMilestoneIds: input.initialProgress.completedMilestoneIds,
          completedCapstoneItemIds: input.initialProgress.completedCapstoneItemIds,
          currentDay: input.initialProgress.currentDay,
        })
      : null;

    const validatedInitialProgress = initialProgressCheck?.success
      ? initialProgressCheck.data
      : {
          roadmapId: roadmapDocRef.id,
          uid,
          completedTaskIds: [] as string[],
          completedMilestoneIds: [] as string[],
          completedCapstoneItemIds: [] as string[],
          currentDay: 1,
        };

    // If retrying a deterministic ID that already exists in Firestore, return it idempotently
    // without creating a duplicate document.
    if (requestedId) {
      try {
        const existingSnap = await getDoc(roadmapDocRef);
        if (existingSnap.exists()) {
          const existingData = existingSnap.data();
          const existingProgress = await this.getRoadmapProgress(
            uid,
            roadmapDocRef.id,
          );
          const progressRecord: LearningRoadmapProgressRecord = existingProgress ?? {
            ...validatedInitialProgress,
            updatedAt: Timestamp.now(),
          };
          if (!existingProgress) {
            const progressPath = `${USERS_COLLECTION}/${uid}/${ROADMAP_PROGRESS_SUBCOLLECTION}/${roadmapDocRef.id}`;
            try {
              await setDoc(progressDocRef, {
                roadmapId: progressRecord.roadmapId,
                uid: progressRecord.uid,
                completedTaskIds: progressRecord.completedTaskIds,
                completedMilestoneIds: progressRecord.completedMilestoneIds,
                completedCapstoneItemIds: progressRecord.completedCapstoneItemIds,
                currentDay: progressRecord.currentDay,
                updatedAt: serverTimestamp(),
              });
            } catch (progressCreateError) {
              handleFirestoreError(
                progressCreateError,
                OperationType.CREATE,
                progressPath,
              );
            }
          }
          return {
            roadmapRecord: {
              roadmapId: roadmapDocRef.id,
              uid,
              sourceSkillGapAnalysisId:
                typeof existingData.sourceSkillGapAnalysisId === 'string'
                  ? existingData.sourceSkillGapAnalysisId
                  : input.sourceSkillGapAnalysisId,
              sourceFileName:
                typeof existingData.sourceFileName === 'string'
                  ? existingData.sourceFileName
                  : input.sourceFileName,
              targetRole:
                typeof existingData.targetRole === 'string'
                  ? existingData.targetRole
                  : input.targetRole,
              preferences: prefsCheck.data,
              roadmap: roadmapCheck.data,
              createdAt:
                existingData.createdAt instanceof Timestamp
                  ? existingData.createdAt
                  : Timestamp.now(),
            },
            progressRecord,
          };
        }
      } catch (lookupError) {
        // Ignore non-existent or transient read; proceed to atomic create which enforces rules.
        if (isRoadmapFirestorePermissionError(lookupError)) {
          handleFirestoreError(lookupError, OperationType.GET, roadmapPath);
        }
      }
    }

    const record = {
      roadmapId: roadmapDocRef.id,
      uid,
      sourceSkillGapAnalysisId: input.sourceSkillGapAnalysisId.trim().slice(0, 128),
      sourceFileName: input.sourceFileName.trim().slice(0, 180) || 'Resume.pdf',
      targetRole: input.targetRole.trim().slice(0, 120),
      preferences: prefsCheck.data,
      roadmap: roadmapCheck.data,
      createdAt: serverTimestamp(),
    };

    const estimatedBytes = new TextEncoder().encode(
      JSON.stringify({ ...record, createdAt: null }),
    ).length;
    if (estimatedBytes > MAX_FIRESTORE_DOC_BYTES) {
      throw new LearningRoadmapServiceError(
        'Generated roadmap exceeds the Firestore document size limit. Try a shorter duration or regenerate.',
        { source: 'validation' },
      );
    }

    const initialProgress = {
      roadmapId: validatedInitialProgress.roadmapId,
      uid: validatedInitialProgress.uid,
      completedTaskIds: validatedInitialProgress.completedTaskIds,
      completedMilestoneIds: validatedInitialProgress.completedMilestoneIds,
      completedCapstoneItemIds: validatedInitialProgress.completedCapstoneItemIds,
      currentDay: validatedInitialProgress.currentDay,
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(firestore);
      batch.set(roadmapDocRef, record);
      batch.set(progressDocRef, initialProgress);
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, roadmapPath);
    }

    return {
      roadmapRecord: {
        roadmapId: record.roadmapId,
        uid: record.uid,
        sourceSkillGapAnalysisId: record.sourceSkillGapAnalysisId,
        sourceFileName: record.sourceFileName,
        targetRole: record.targetRole,
        preferences: record.preferences,
        roadmap: record.roadmap,
        createdAt: Timestamp.now(),
      },
      progressRecord: {
        roadmapId: initialProgress.roadmapId,
        uid: initialProgress.uid,
        completedTaskIds: initialProgress.completedTaskIds,
        completedMilestoneIds: initialProgress.completedMilestoneIds,
        completedCapstoneItemIds: initialProgress.completedCapstoneItemIds,
        currentDay: initialProgress.currentDay,
        updatedAt: Timestamp.now(),
      },
    };
  },

  async getSavedRoadmaps(uid: string): Promise<LearningRoadmapRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${ROADMAPS_SUBCOLLECTION}`;
    const collectionRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      ROADMAPS_SUBCOLLECTION,
    );

    try {
      const q = query(collectionRef, where('uid', '==', uid), limit(25));
      const snapshot = await getDocs(q);

      const records: LearningRoadmapRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        const parsedPrefs = LearningPreferencesSchema.safeParse(data.preferences);
        const parsedRoadmap = LearningRoadmapDataSchema.safeParse(data.roadmap);

        if (!parsedPrefs.success || !parsedRoadmap.success) {
          continue;
        }

        records.push({
          roadmapId:
            typeof data.roadmapId === 'string' ? data.roadmapId : docSnap.id,
          uid: typeof data.uid === 'string' ? data.uid : uid,
          sourceSkillGapAnalysisId:
            typeof data.sourceSkillGapAnalysisId === 'string'
              ? data.sourceSkillGapAnalysisId
              : '',
          sourceFileName:
            typeof data.sourceFileName === 'string'
              ? data.sourceFileName
              : 'Resume.pdf',
          targetRole:
            typeof data.targetRole === 'string'
              ? data.targetRole
              : 'Target Role',
          preferences: parsedPrefs.data,
          roadmap: parsedRoadmap.data,
          createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
        });
      }

      return records.sort((a, b) => {
        const aTime = a.createdAt ? a.createdAt.toMillis() : 0;
        const bTime = b.createdAt ? b.createdAt.toMillis() : 0;
        return bTime - aTime;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getAllRoadmapProgress(
    uid: string,
  ): Promise<Record<string, LearningRoadmapProgressRecord>> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${ROADMAP_PROGRESS_SUBCOLLECTION}`;
    const collectionRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      ROADMAP_PROGRESS_SUBCOLLECTION,
    );

    try {
      const q = query(collectionRef, where('uid', '==', uid), limit(25));
      const snapshot = await getDocs(q);

      const map: Record<string, LearningRoadmapProgressRecord> = {};
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        const roadmapId =
          typeof data.roadmapId === 'string' ? data.roadmapId : docSnap.id;

        map[roadmapId] = {
          roadmapId,
          uid: typeof data.uid === 'string' ? data.uid : uid,
          completedTaskIds: Array.isArray(data.completedTaskIds)
            ? data.completedTaskIds.filter(
                (v): v is string => typeof v === 'string',
              )
            : [],
          completedMilestoneIds: Array.isArray(data.completedMilestoneIds)
            ? data.completedMilestoneIds.filter(
                (v): v is string => typeof v === 'string',
              )
            : [],
          completedCapstoneItemIds: Array.isArray(data.completedCapstoneItemIds)
            ? data.completedCapstoneItemIds.filter(
                (v): v is string => typeof v === 'string',
              )
            : [],
          currentDay:
            typeof data.currentDay === 'number' && Number.isInteger(data.currentDay)
              ? data.currentDay
              : 1,
          updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
        };
      }

      return map;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getRoadmapProgress(
    uid: string,
    roadmapId: string,
  ): Promise<LearningRoadmapProgressRecord | null> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${ROADMAP_PROGRESS_SUBCOLLECTION}/${roadmapId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      ROADMAP_PROGRESS_SUBCOLLECTION,
      roadmapId,
    );

    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) return null;
      const data = snap.data();
      return {
        roadmapId,
        uid: typeof data.uid === 'string' ? data.uid : uid,
        completedTaskIds: Array.isArray(data.completedTaskIds)
          ? data.completedTaskIds.filter((v): v is string => typeof v === 'string')
          : [],
        completedMilestoneIds: Array.isArray(data.completedMilestoneIds)
          ? data.completedMilestoneIds.filter(
              (v): v is string => typeof v === 'string',
            )
          : [],
        completedCapstoneItemIds: Array.isArray(data.completedCapstoneItemIds)
          ? data.completedCapstoneItemIds.filter(
              (v): v is string => typeof v === 'string',
            )
          : [],
        currentDay:
          typeof data.currentDay === 'number' && Number.isInteger(data.currentDay)
            ? data.currentDay
            : 1,
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveRoadmapProgress(
    uid: string,
    payload: LearningRoadmapProgressPayload,
  ): Promise<LearningRoadmapProgressRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const validated = LearningRoadmapProgressPayloadSchema.safeParse({
      ...payload,
      uid,
    });
    if (!validated.success) {
      const fields = formatZodIssuePaths(validated.error);
      throw new LearningRoadmapServiceError(
        `Invalid progress payload (${fields.join(', ')}).`,
        { source: 'validation' },
      );
    }

    const parentRoadmapPath = `${USERS_COLLECTION}/${uid}/${ROADMAPS_SUBCOLLECTION}/${validated.data.roadmapId}`;
    const parentRoadmapRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      ROADMAPS_SUBCOLLECTION,
      validated.data.roadmapId,
    );

    let parentExists = false;
    try {
      const parentSnap = await getDoc(parentRoadmapRef);
      parentExists = parentSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, parentRoadmapPath);
    }

    if (!parentExists) {
      throw new LearningRoadmapServiceError(
        'Save your learning roadmap before persisting completion progress.',
        { source: 'validation' },
      );
    }

    const path = `${USERS_COLLECTION}/${uid}/${ROADMAP_PROGRESS_SUBCOLLECTION}/${validated.data.roadmapId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      ROADMAP_PROGRESS_SUBCOLLECTION,
      validated.data.roadmapId,
    );

    const ALLOWED_PROGRESS_KEYS = new Set([
      'roadmapId',
      'uid',
      'completedTaskIds',
      'completedMilestoneIds',
      'completedCapstoneItemIds',
      'currentDay',
      'updatedAt',
    ]);

    let existsAlready = false;
    let hasCanonicalShape = false;
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        existsAlready = true;
        const existingData = existingSnap.data();
        const keys = Object.keys(existingData);
        hasCanonicalShape =
          existingData.roadmapId === validated.data.roadmapId &&
          existingData.uid === validated.data.uid &&
          keys.length === ALLOWED_PROGRESS_KEYS.size &&
          keys.every((k) => ALLOWED_PROGRESS_KEYS.has(k));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    if (existsAlready && hasCanonicalShape) {
      try {
        await updateDoc(docRef, {
          completedTaskIds: validated.data.completedTaskIds,
          completedMilestoneIds: validated.data.completedMilestoneIds,
          completedCapstoneItemIds: validated.data.completedCapstoneItemIds,
          currentDay: validated.data.currentDay,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    } else {
      if (existsAlready && !hasCanonicalShape) {
        try {
          await deleteDoc(docRef);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
      try {
        await setDoc(docRef, {
          roadmapId: validated.data.roadmapId,
          uid: validated.data.uid,
          completedTaskIds: validated.data.completedTaskIds,
          completedMilestoneIds: validated.data.completedMilestoneIds,
          completedCapstoneItemIds: validated.data.completedCapstoneItemIds,
          currentDay: validated.data.currentDay,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }

    return {
      ...validated.data,
      updatedAt: Timestamp.now(),
    };
  },

  async deleteRoadmap(uid: string, roadmapId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const roadmapPath = `${USERS_COLLECTION}/${uid}/${ROADMAPS_SUBCOLLECTION}/${roadmapId}`;
    const progressPath = `${USERS_COLLECTION}/${uid}/${ROADMAP_PROGRESS_SUBCOLLECTION}/${roadmapId}`;

    try {
      await deleteDoc(
        doc(
          firestore,
          USERS_COLLECTION,
          uid,
          ROADMAP_PROGRESS_SUBCOLLECTION,
          roadmapId,
        ),
      );
    } catch (error) {
      // Ignore if progress doc wasn't created yet; still enforce permission failures.
      if (isRoadmapFirestorePermissionError(error)) {
        handleFirestoreError(error, OperationType.DELETE, progressPath);
      }
    }

    try {
      await deleteDoc(
        doc(firestore, USERS_COLLECTION, uid, ROADMAPS_SUBCOLLECTION, roadmapId),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, roadmapPath);
    }
  },
};
