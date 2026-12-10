import { reload } from 'firebase/auth';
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
import { auth, db, firebaseConfigError, mapFirebaseError } from '../firebase';
import {
  PlacementReadinessAiInsights,
  PlacementReadinessApiResponseSchema,
  PlacementReadinessInsightRequest,
  READINESS_TIERS,
  ReadinessDimensionId,
  ReadinessDimensionStatus,
  ReadinessTier,
} from '../schemas/placementReadinessSchema';
import { ResumeAnalyzeApiErrorSchema, formatZodIssuePaths } from '../schemas/resumeAnalysisSchema';
import {
  AssessmentReportRecord,
  AssessmentSessionRecord,
  AssessmentStudyPlanRecord,
  CampusPlacementDriveRecord,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
  JobMatchAnalysisRecord,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  MockInterviewSessionRecord,
  ResumeAnalysisRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
  SkillGapAnalysisRecord,
  UniversalStudentProfileRecord,
} from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import {
  CareerReadinessReport,
  PlacementReadinessInputBundle,
  PlacementReadinessSnapshotRecord,
} from '../utils/placementReadinessAnalytics';
import { applicationService } from './applicationService';
import { assessmentService } from './assessmentService';
import { campusDriveService } from './campusDriveService';
import { jobMatchService } from './jobMatchService';
import { learningRoadmapService } from './learningRoadmapService';
import { mockInterviewService } from './mockInterviewService';
import { resumeService } from './resumeService';
import { savedJobService } from './savedJobService';
import { skillGapService } from './skillGapService';
import { universalProfileService } from './universalProfileService';

const USERS_COLLECTION = 'users';
const SNAPSHOTS_SUBCOLLECTION = 'placementReadinessSnapshots';

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

async function getFreshVerifiedIdToken(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to access Placement Readiness.');
  }
  if (typeof reload === 'function') {
    try {
      await reload(currentUser);
    } catch {
      // Safe fallback in test harnesses
    }
  }
  if (!currentUser.emailVerified) {
    throw new Error(
      'Email verification is required before using Placement Readiness.',
    );
  }
  return currentUser.getIdToken(true);
}

export interface LoadedCareerReadinessResult {
  bundle: PlacementReadinessInputBundle;
  snapshots: PlacementReadinessSnapshotRecord[];
  partialWarnings: string[];
}

export const placementReadinessService = {
  async loadAllCareerReadinessData(
    uid: string,
  ): Promise<LoadedCareerReadinessResult> {
    const partialWarnings: string[] = [];
    const safeSettled = async <T>(
      label: string,
      promise: Promise<T>,
      fallback: T,
    ): Promise<T> => {
      try {
        return await promise;
      } catch (err) {
        partialWarnings.push(`${label}: ${mapFirebaseError(err)}`);
        return fallback;
      }
    };

    const [
      resumes,
      skillGaps,
      roadmaps,
      roadmapProgressMap,
      assessmentSessions,
      assessmentReports,
      assessmentStudyPlans,
      mockInterviews,
      jobMatches,
      savedInternalJobs,
      savedExternalJobs,
      internalApplications,
      externalApplications,
      universalProfile,
      campusRes,
      snapshots,
    ] = await Promise.all([
      safeSettled('Resume Analyzer', resumeService.getResumeAnalysisHistory(uid), [] as ResumeAnalysisRecord[]),
      safeSettled('Skill Gap Analysis', skillGapService.getSkillGapHistory(uid), [] as SkillGapAnalysisRecord[]),
      safeSettled('Learning Roadmaps', learningRoadmapService.getSavedRoadmaps(uid), [] as LearningRoadmapRecord[]),
      safeSettled('Roadmap Progress', learningRoadmapService.getAllRoadmapProgress(uid), {} as Record<string, LearningRoadmapProgressRecord>),
      safeSettled('Assessment Sessions', assessmentService.getAssessmentSessions(uid), [] as AssessmentSessionRecord[]),
      safeSettled('Assessment Reports', assessmentService.getAssessmentReports(uid), [] as AssessmentReportRecord[]),
      safeSettled('Assessment Study Plans', assessmentService.getAssessmentStudyPlans(uid), [] as AssessmentStudyPlanRecord[]),
      safeSettled('Mock Interviews', mockInterviewService.getInterviewHistory(uid), [] as MockInterviewSessionRecord[]),
      safeSettled('AI Job Matches', jobMatchService.getSavedJobMatchHistory(uid), [] as JobMatchAnalysisRecord[]),
      safeSettled('Saved Jobs', savedJobService.getSavedJobs(uid), [] as SavedJobRecord[]),
      safeSettled('Saved External Jobs', savedJobService.getSavedExternalJobs(uid), [] as SavedExternalJobRecord[]),
      safeSettled('My Applications', applicationService.getStudentApplications(), [] as JobApplicationRecord[]),
      safeSettled('External Applications', applicationService.listExternalTrackedApplications(uid), [] as ExternalTrackedApplicationRecord[]),
      safeSettled('Universal Profile', universalProfileService.getUniversalProfile(uid), null as UniversalStudentProfileRecord | null),
      safeSettled('Campus Drives', campusDriveService.listOpenCampusDrives(), { drives: [] as CampusPlacementDriveRecord[], isPlacementCoordinator: false }),
      safeSettled('Readiness Snapshots', placementReadinessService.getReadinessSnapshots(uid), [] as PlacementReadinessSnapshotRecord[]),
    ]);

    return {
      bundle: {
        resumes,
        skillGaps,
        roadmaps,
        roadmapProgressMap,
        assessmentSessions,
        assessmentReports,
        assessmentStudyPlans,
        mockInterviews,
        jobMatches,
        savedInternalJobs,
        savedExternalJobs,
        internalApplications,
        externalApplications,
        universalProfile,
        openCampusDrives: campusRes.drives,
      },
      snapshots,
      partialWarnings,
    };
  },

  async generateAiInsights(
    requestPayload: PlacementReadinessInsightRequest,
  ): Promise<PlacementReadinessAiInsights> {
    const idToken = await getFreshVerifiedIdToken();

    let response: globalThis.Response;
    try {
      response = await fetch('/api/placement-readiness/insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(requestPayload),
      });
    } catch {
      throw new Error(
        'Network error while contacting the TalentIQ AI server for Career Intelligence insights.',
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
      }
    }

    if (!response.ok) {
      const parsedError = ResumeAnalyzeApiErrorSchema.safeParse(payload);
      if (parsedError.success) {
        throw new Error(parsedError.data.error);
      }
      const detail = rawBody
        ? rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
        : '';
      throw new Error(
        detail
          ? `Career Intelligence failed (HTTP ${response.status}): ${detail}`
          : `Career Intelligence failed (HTTP ${response.status}).`,
      );
    }

    if (!rawBody.trim()) {
      throw new Error('Career Intelligence returned an empty response.');
    }

    if (jsonParseFailed) {
      const isHtml = contentType.includes('text/html') || /^\s*</.test(rawBody);
      throw new Error(
        isHtml
          ? 'Career Intelligence returned HTML instead of JSON. Ensure the API server is running.'
          : 'Career Intelligence returned malformed JSON.',
      );
    }

    const validated = PlacementReadinessApiResponseSchema.safeParse(payload);
    if (!validated.success) {
      const fields = formatZodIssuePaths(validated.error);
      throw new Error(
        `Career Intelligence response failed validation (fields: ${fields.join(', ')}).`,
      );
    }

    return validated.data.insights;
  },

  async saveReadinessSnapshot(
    uid: string,
    report: CareerReadinessReport,
    aiInsights: PlacementReadinessAiInsights | null,
  ): Promise<PlacementReadinessSnapshotRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      SNAPSHOTS_SUBCOLLECTION,
    );
    const docRef = doc(colRef);
    const path = `${USERS_COLLECTION}/${uid}/${SNAPSHOTS_SUBCOLLECTION}/${docRef.id}`;
    const nowMs = Date.now();

    const payload = {
      snapshotId: docRef.id,
      uid,
      primaryTargetRole: report.primaryTargetRole.slice(0, 120),
      overallReadinessScore: report.overallReadinessScore,
      signalCoveragePct: report.signalCoveragePct,
      readinessTier: report.readinessTier,
      startedDimensionsCount: report.startedDimensionsCount,
      dimensionScores: report.dimensions.map((d) => ({
        id: d.id,
        label: d.label,
        score: d.score,
        status: d.status,
      })),
      aiInsights: aiInsights ?? null,
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      ...payload,
      createdAt: Timestamp.now(),
    };
  },

  async getReadinessSnapshots(
    uid: string,
  ): Promise<PlacementReadinessSnapshotRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SNAPSHOTS_SUBCOLLECTION}`;
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      SNAPSHOTS_SUBCOLLECTION,
    );

    try {
      const q = query(colRef, where('uid', '==', uid), limit(25));
      const snap = await getDocs(q);
      const records: PlacementReadinessSnapshotRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d || !Array.isArray(d.dimensionScores)) continue;
        const tier: ReadinessTier = (READINESS_TIERS as readonly string[]).includes(
          String(d.readinessTier),
        )
          ? (d.readinessTier as ReadinessTier)
          : 'Insufficient Data';
        records.push({
          snapshotId: typeof d.snapshotId === 'string' ? d.snapshotId : dSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          primaryTargetRole:
            typeof d.primaryTargetRole === 'string'
              ? d.primaryTargetRole
              : 'Software Engineer / Developer',
          overallReadinessScore:
            typeof d.overallReadinessScore === 'number'
              ? d.overallReadinessScore
              : null,
          signalCoveragePct:
            typeof d.signalCoveragePct === 'number' ? d.signalCoveragePct : 0,
          readinessTier: tier,
          startedDimensionsCount:
            typeof d.startedDimensionsCount === 'number'
              ? d.startedDimensionsCount
              : 0,
          dimensionScores: d.dimensionScores.map((item) => {
            const row = (item ?? {}) as Record<string, unknown>;
            return {
              id: row.id as ReadinessDimensionId,
              label: typeof row.label === 'string' ? row.label : '',
              score: typeof row.score === 'number' ? row.score : null,
              status: (typeof row.status === 'string'
                ? row.status
                : 'not_started') as ReadinessDimensionStatus,
            };
          }),
          aiInsights:
            d.aiInsights && typeof d.aiInsights === 'object'
              ? (d.aiInsights as PlacementReadinessAiInsights)
              : null,
          createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : 0,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return records.sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async deleteReadinessSnapshot(uid: string, snapshotId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${SNAPSHOTS_SUBCOLLECTION}/${snapshotId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      SNAPSHOTS_SUBCOLLECTION,
      snapshotId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
