import { FirebaseError } from 'firebase/app';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { reload } from 'firebase/auth';
import { auth, db, firebaseConfigError, mapFirebaseError } from '../firebase';
import {
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
  SkillGapEvaluationResult,
} from '../types';
import {
  ResumeAnalyzeApiErrorSchema,
  formatZodIssuePaths,
} from '../schemas/resumeAnalysisSchema';
import {
  SkillCoverageMetricsSchema,
  SkillGapAnalyzeApiSuccessSchema,
  SkillGapEvaluationResultSchema,
} from '../schemas/skillGapSchema';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import {
  SkillCoverageMetrics,
  canonicalizeSkillCompetency,
  computeSkillInventory,
  deduplicateAndMergeSkillEvaluations,
  reconcileSkillGapForReport,
} from '../utils/skillCoverage';

const USERS_COLLECTION = 'users';
const SKILL_GAP_SUBCOLLECTION = 'skillGapAnalyses';

export type SkillGapErrorSource =
  | 'gemini'
  | 'firestore'
  | 'auth'
  | 'network'
  | 'validation';

export class SkillGapServiceError extends Error {
  readonly source: SkillGapErrorSource;
  readonly stage?: string;
  readonly status?: number;
  readonly isPermissionDenied: boolean;

  constructor(
    message: string,
    options: {
      source: SkillGapErrorSource;
      stage?: string;
      status?: number;
      isPermissionDenied?: boolean;
    },
  ) {
    super(message);
    this.name = 'SkillGapServiceError';
    this.source = options.source;
    this.stage = options.stage;
    this.status = options.status;
    this.isPermissionDenied = Boolean(options.isPermissionDenied);
  }
}

export function isFirestorePermissionError(error: unknown): boolean {
  if (error instanceof SkillGapServiceError) {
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

export function formatFirestoreActionError(error: unknown): {
  isPermissionDenied: boolean;
  message: string;
} {
  const permissionDenied = isFirestorePermissionError(error);
  const mapped = mapFirebaseError(error);
  if (permissionDenied) {
    return {
      isPermissionDenied: true,
      message: `${mapped} Verify that your email is verified, your user role is student, and the Cloud Firestore rules for users/{uid}/skillGapAnalyses are published.`,
    };
  }
  return {
    isPermissionDenied: false,
    message: mapped,
  };
}

function ensureDb() {
  if (!db) {
    throw new SkillGapServiceError(
      firebaseConfigError ?? 'Cloud Firestore is not initialized. Check Firebase configuration.',
      { source: 'firestore' },
    );
  }
  return db;
}

async function getFreshVerifiedIdToken(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new SkillGapServiceError('You must be signed in to perform this action.', {
      source: 'auth',
      status: 401,
    });
  }

  await reload(currentUser);
  if (!currentUser.emailVerified) {
    throw new SkillGapServiceError(
      'Email verification is required before using Skill Gap Analysis.',
      { source: 'auth', status: 403 },
    );
  }

  return currentUser.getIdToken(true);
}

function buildSkillGapSnapshotSignature(input: {
  sourceResumeAnalysisId: string;
  targetRole: string;
  coverageMetrics: SkillCoverageMetrics;
  evaluation: SkillGapEvaluationResult;
}): string {
  const evalKeys = input.evaluation.skillEvaluations
    .map((item) => {
      const key = canonicalizeSkillCompetency(item.skillName).canonicalKey;
      return `${key}:${item.learningPriority}:${item.importance}`;
    })
    .sort()
    .join('|');

  return [
    input.sourceResumeAnalysisId.trim(),
    input.targetRole.trim().toLowerCase(),
    input.coverageMetrics.matchingCount,
    input.coverageMetrics.missingCount,
    input.coverageMetrics.coveragePercentage,
    input.coverageMetrics.roleRelevanceScore,
    input.coverageMetrics.overallResumeScore,
    input.evaluation.summary.trim().toLowerCase(),
    evalKeys,
  ].join('::');
}

export const skillGapService = {
  async evaluateSkillGapsWithAI(
    report: ResumeAnalysisRecord,
  ): Promise<SkillGapEvaluationResult> {
    const idToken = await getFreshVerifiedIdToken();
    const inventory = computeSkillInventory(report.results);

    let response: globalThis.Response;
    try {
      response = await fetch('/api/skill-gap/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          sourceResumeAnalysisId: report.analysisId,
          targetRole: report.targetRole,
          roleRelevanceScore: inventory.metrics.roleRelevanceScore,
          overallResumeScore: inventory.metrics.overallResumeScore,
          technicalSkills: inventory.technicalSkills.slice(0, 30),
          softSkills: inventory.softSkills.slice(0, 20),
          matchingSkills: inventory.matchingSkills.slice(0, 25),
          missingSkills: inventory.missingSkills.slice(0, 25),
          educationSummary: report.results.educationSummary.slice(0, 1000),
          projectExperience: report.results.projectExperience.slice(0, 12),
          workExperience: report.results.workExperience.slice(0, 12),
        }),
      });
    } catch {
      throw new SkillGapServiceError(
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
        const source: SkillGapErrorSource =
          stage === 'firebase_auth' ||
          stage === 'email_verification' ||
          stage === 'student_role'
            ? stage === 'student_role' && parsedError.data.error.includes('Firestore')
              ? 'firestore'
              : 'auth'
            : stage === 'validation'
              ? 'validation'
              : 'gemini';

        throw new SkillGapServiceError(parsedError.data.error, {
          source,
          stage,
          status: response.status,
          isPermissionDenied:
            source === 'firestore' || parsedError.data.error.includes('Firestore security rules'),
        });
      }

      const fallbackDetail = rawBody
        ? rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
        : '';
      throw new SkillGapServiceError(
        fallbackDetail
          ? `Skill gap evaluation failed (HTTP ${response.status}): ${fallbackDetail}`
          : `Skill gap evaluation failed (HTTP ${response.status}).`,
        { source: 'gemini', status: response.status },
      );
    }

    if (!rawBody.trim()) {
      throw new SkillGapServiceError(
        `Skill gap server returned an empty response (HTTP ${response.status}). Please try again.`,
        { source: 'gemini', status: response.status },
      );
    }

    if (jsonParseFailed) {
      const isHtml = contentType.includes('text/html') || /^\s*</.test(rawBody);
      throw new SkillGapServiceError(
        isHtml
          ? `Skill gap endpoint returned HTML instead of JSON (HTTP ${response.status}). Refresh the page or verify the backend server is running.`
          : `Skill gap server returned malformed JSON (HTTP ${response.status}). Please try again.`,
        { source: 'gemini', status: response.status },
      );
    }

    const validation = SkillGapAnalyzeApiSuccessSchema.safeParse(payload);
    if (!validation.success) {
      const invalidFields = formatZodIssuePaths(validation.error);
      throw new SkillGapServiceError(
        `Skill gap evaluation response did not match the expected structure (fields: ${invalidFields.join(', ')}).`,
        { source: 'validation', status: response.status },
      );
    }

    return validation.data.evaluation;
  },

  async saveSkillGapAnalysis(
    uid: string,
    input: {
      sourceResumeAnalysisId: string;
      sourceFileName: string;
      targetRole: string;
      coverageMetrics: SkillCoverageMetrics;
      evaluation: SkillGapEvaluationResult;
    },
  ): Promise<SkillGapAnalysisRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const validatedMetrics = SkillCoverageMetricsSchema.safeParse(input.coverageMetrics);
    if (!validatedMetrics.success) {
      const fields = formatZodIssuePaths(validatedMetrics.error);
      throw new Error(`Invalid skill coverage metrics (${fields.join(', ')}).`);
    }

    const validatedEvaluation = SkillGapEvaluationResultSchema.safeParse(input.evaluation);
    if (!validatedEvaluation.success) {
      const fields = formatZodIssuePaths(validatedEvaluation.error);
      throw new Error(
        `Refused to save invalid skill gap evaluation (${fields.join(', ')}).`,
      );
    }

    const dedupedEvaluations = deduplicateAndMergeSkillEvaluations(
      validatedEvaluation.data.skillEvaluations,
    );
    const totalRoleSkills =
      validatedMetrics.data.matchingCount + validatedMetrics.data.missingCount;
    const dynamicCoverage =
      totalRoleSkills === 0
        ? 0
        : Math.round((validatedMetrics.data.matchingCount / totalRoleSkills) * 100);

    const normalizedMetrics: SkillCoverageMetrics = {
      ...validatedMetrics.data,
      coveragePercentage: dynamicCoverage,
    };
    const normalizedEvaluation: SkillGapEvaluationResult = {
      ...validatedEvaluation.data,
      skillEvaluations: dedupedEvaluations,
    };

    const collectionRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      SKILL_GAP_SUBCOLLECTION,
    );

    const targetSignature = buildSkillGapSnapshotSignature({
      sourceResumeAnalysisId: input.sourceResumeAnalysisId,
      targetRole: input.targetRole,
      coverageMetrics: normalizedMetrics,
      evaluation: normalizedEvaluation,
    });

    try {
      const existingSnapshot = await getDocs(
        query(collectionRef, where('uid', '==', uid), limit(25)),
      );
      if (existingSnapshot && Array.isArray(existingSnapshot.docs)) {
        for (const docSnap of existingSnapshot.docs) {
          const data = docSnap.data();
          const parsedEval = SkillGapEvaluationResultSchema.safeParse(data.evaluation);
          const parsedMetrics = SkillCoverageMetricsSchema.safeParse(data.coverageMetrics);
          if (!parsedEval.success || !parsedMetrics.success) continue;

          const existingReconciled = reconcileSkillGapForReport({
            metrics: parsedMetrics.data,
            matchingSkills: [],
            missingSkills: [],
            evaluation: parsedEval.data,
          });
          const existingSig = buildSkillGapSnapshotSignature({
            sourceResumeAnalysisId:
              typeof data.sourceResumeAnalysisId === 'string'
                ? data.sourceResumeAnalysisId
                : '',
            targetRole:
              typeof data.targetRole === 'string' ? data.targetRole : 'Target Role',
            coverageMetrics: existingReconciled.metrics,
            evaluation: existingReconciled.evaluation,
          });

          if (existingSig === targetSignature) {
            return {
              analysisId:
                typeof data.analysisId === 'string' ? data.analysisId : docSnap.id,
              uid: typeof data.uid === 'string' ? data.uid : uid,
              sourceResumeAnalysisId:
                typeof data.sourceResumeAnalysisId === 'string'
                  ? data.sourceResumeAnalysisId
                  : input.sourceResumeAnalysisId.trim().slice(0, 128),
              sourceFileName:
                typeof data.sourceFileName === 'string'
                  ? data.sourceFileName
                  : input.sourceFileName.trim().slice(0, 180) || 'Resume.pdf',
              targetRole:
                typeof data.targetRole === 'string'
                  ? data.targetRole
                  : input.targetRole.trim().slice(0, 120),
              coverageMetrics: existingReconciled.metrics,
              evaluation: existingReconciled.evaluation,
              createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
            };
          }
        }
      }
    } catch {
      // Proceed cleanly with new snapshot write if duplicate lookup is unavailable.
    }

    const docRef = doc(collectionRef);
    const path = `${USERS_COLLECTION}/${uid}/${SKILL_GAP_SUBCOLLECTION}/${docRef.id}`;

    const record = {
      analysisId: docRef.id,
      uid,
      sourceResumeAnalysisId: input.sourceResumeAnalysisId.trim().slice(0, 128),
      sourceFileName: input.sourceFileName.trim().slice(0, 180) || 'Resume.pdf',
      targetRole: input.targetRole.trim().slice(0, 120),
      coverageMetrics: normalizedMetrics,
      evaluation: normalizedEvaluation,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(docRef, record);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      analysisId: record.analysisId,
      uid: record.uid,
      sourceResumeAnalysisId: record.sourceResumeAnalysisId,
      sourceFileName: record.sourceFileName,
      targetRole: record.targetRole,
      coverageMetrics: record.coverageMetrics,
      evaluation: record.evaluation,
      createdAt: Timestamp.now(),
    };
  },

  async getSkillGapHistory(uid: string): Promise<SkillGapAnalysisRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SKILL_GAP_SUBCOLLECTION}`;
    const collectionRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      SKILL_GAP_SUBCOLLECTION,
    );

    try {
      const q = query(collectionRef, where('uid', '==', uid), limit(25));
      const snapshot = await getDocs(q);

      const records: SkillGapAnalysisRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        const parsedEval = SkillGapEvaluationResultSchema.safeParse(data.evaluation);
        const parsedMetrics = SkillCoverageMetricsSchema.safeParse(data.coverageMetrics);

        if (!parsedEval.success || !parsedMetrics.success) {
          continue;
        }

        const dedupedEvaluations = deduplicateAndMergeSkillEvaluations(
          parsedEval.data.skillEvaluations,
        );
        const reconciledMetrics =
          dedupedEvaluations.length !== parsedEval.data.skillEvaluations.length
            ? (() => {
                const nextMissingCount = dedupedEvaluations.length;
                const total = parsedMetrics.data.matchingCount + nextMissingCount;
                return {
                  ...parsedMetrics.data,
                  missingCount: nextMissingCount,
                  coveragePercentage:
                    total === 0
                      ? 0
                      : Math.round((parsedMetrics.data.matchingCount / total) * 100),
                };
              })()
            : {
                ...parsedMetrics.data,
                coveragePercentage:
                  parsedMetrics.data.matchingCount + parsedMetrics.data.missingCount === 0
                    ? 0
                    : Math.round(
                        (parsedMetrics.data.matchingCount /
                          (parsedMetrics.data.matchingCount +
                            parsedMetrics.data.missingCount)) *
                          100,
                      ),
              };

        records.push({
          analysisId:
            typeof data.analysisId === 'string' ? data.analysisId : docSnap.id,
          uid: typeof data.uid === 'string' ? data.uid : uid,
          sourceResumeAnalysisId:
            typeof data.sourceResumeAnalysisId === 'string'
              ? data.sourceResumeAnalysisId
              : '',
          sourceFileName:
            typeof data.sourceFileName === 'string' ? data.sourceFileName : 'Resume.pdf',
          targetRole:
            typeof data.targetRole === 'string' ? data.targetRole : 'Target Role',
          coverageMetrics: reconciledMetrics,
          evaluation: {
            ...parsedEval.data,
            skillEvaluations: dedupedEvaluations,
          },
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

  async deleteSkillGapAnalysis(uid: string, analysisId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SKILL_GAP_SUBCOLLECTION}/${analysisId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      SKILL_GAP_SUBCOLLECTION,
      analysisId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
