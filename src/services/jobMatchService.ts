import { FirebaseError } from 'firebase/app';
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
  AiMatchExplanationSchema,
  DeterministicScoreBreakdownSchema,
  JobMatchExplainApiSuccessSchema,
  computeJobVersionHash,
  computeResumeVersionHash,
} from '../schemas/jobMatchSchema';
import {
  ResumeAnalyzeApiErrorSchema,
  formatZodIssuePaths,
} from '../schemas/resumeAnalysisSchema';
import {
  AiMatchExplanation,
  DeterministicJobMatchResult,
  JobMatchAnalysisRecord,
  JobMatchScoreBreakdownSnapshot,
  JobPostingRecord,
  ResumeAnalysisRecord,
} from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const JOB_MATCH_SUBCOLLECTION = 'jobMatchAnalyses';

export type JobMatchErrorSource =
  | 'gemini'
  | 'firestore'
  | 'auth'
  | 'network'
  | 'validation';

export class JobMatchServiceError extends Error {
  readonly source: JobMatchErrorSource;
  readonly stage?: string;
  readonly status?: number;
  readonly isPermissionDenied: boolean;

  constructor(
    message: string,
    options: {
      source: JobMatchErrorSource;
      stage?: string;
      status?: number;
      isPermissionDenied?: boolean;
    },
  ) {
    super(message);
    this.name = 'JobMatchServiceError';
    this.source = options.source;
    this.stage = options.stage;
    this.status = options.status;
    this.isPermissionDenied = Boolean(options.isPermissionDenied);
  }
}

export function isJobMatchPermissionError(error: unknown): boolean {
  if (error instanceof JobMatchServiceError) {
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

export function formatJobMatchFirestoreError(error: unknown): {
  isPermissionDenied: boolean;
  message: string;
} {
  const permissionDenied = isJobMatchPermissionError(error);
  const mapped = mapFirebaseError(error);
  if (permissionDenied) {
    return {
      isPermissionDenied: true,
      message: `${mapped} Verify your email is verified, your account role is student, and Cloud Firestore rules for users/{uid}/jobMatchAnalyses are published.`,
    };
  }
  return { isPermissionDenied: false, message: mapped };
}

function ensureDb() {
  if (!db) {
    throw new JobMatchServiceError(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
      { source: 'firestore' },
    );
  }
  return db;
}

async function getFreshVerifiedIdToken(forceRefresh = true): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new JobMatchServiceError(
      'You must be signed in with an email-verified student account.',
      { source: 'auth', status: 401 },
    );
  }

  if (typeof reload === 'function') {
    try {
      await reload(currentUser);
    } catch {
      // Safe fallback in synthetic test environments.
    }
  }

  if (!currentUser.emailVerified) {
    throw new JobMatchServiceError(
      'Email verification is required before using AI Job Matching.',
      { source: 'auth', status: 403 },
    );
  }

  return currentUser.getIdToken(forceRefresh);
}

const inFlightAiExplanations = new Map<string, Promise<AiMatchExplanation>>();

export type SavedMatchStatus =
  | 'current'
  | 'outdated'
  | 'job_closed_or_expired'
  | 'resume_deleted';

export function findReusableSavedMatch(
  history: readonly JobMatchAnalysisRecord[],
  criteria: {
    jobId: string;
    sourceResumeAnalysisId: string;
    jobVersion: string;
    resumeVersion: string;
    algorithmVersion: string;
  },
): JobMatchAnalysisRecord | null {
  return (
    history.find(
      (item) =>
        item.jobId === criteria.jobId &&
        item.sourceResumeAnalysisId === criteria.sourceResumeAnalysisId &&
        item.jobVersion === criteria.jobVersion &&
        item.resumeVersion === criteria.resumeVersion &&
        item.algorithmVersion === criteria.algorithmVersion,
    ) ?? null
  );
}

export function computeMatchRecordStatus(
  record: JobMatchAnalysisRecord,
  livePublishedJobs: readonly JobPostingRecord[],
  resumeReports: readonly ResumeAnalysisRecord[],
  liveAdditionalJobs: readonly JobPostingRecord[] = [],
): SavedMatchStatus {
  const liveJob =
    livePublishedJobs.find((j) => j.jobId === record.jobId) ??
    liveAdditionalJobs.find((j) => j.jobId === record.jobId);
  if (!liveJob || liveJob.status !== 'published' || liveJob.effectiveStatus !== 'published') {
    return 'job_closed_or_expired';
  }

  const liveResume = resumeReports.find(
    (r) => r.analysisId === record.sourceResumeAnalysisId,
  );
  if (!liveResume) {
    return 'resume_deleted';
  }

  const currentJobVersion = computeJobVersionHash(liveJob);
  const currentResumeVersion = computeResumeVersionHash(liveResume);

  if (
    currentJobVersion !== record.jobVersion ||
    currentResumeVersion !== record.resumeVersion
  ) {
    return 'outdated';
  }

  return 'current';
}

function toScoreBreakdownSnapshot(
  det: DeterministicJobMatchResult,
): JobMatchScoreBreakdownSnapshot {
  return {
    overallScore: det.overallScore,
    compatibilityBand: det.compatibilityBand,
    evidenceCoverage: det.evidenceCoverage,
    meetsMandatoryRequirements: det.meetsMandatoryRequirements,
    eligibilityConcerns: det.eligibilityConcerns,
    matchedRequiredSkills: det.matchedRequiredSkills,
    missingRequiredSkills: det.missingRequiredSkills,
    matchedPreferredSkills: det.matchedPreferredSkills,
    missingPreferredSkills: det.missingPreferredSkills,
    matchedSoftSkills: det.matchedSoftSkills,
    missingSoftSkills: det.missingSoftSkills,
    criteria: det.criteria,
  };
}

export const jobMatchService = {
  async explainJobMatchWithAI(
    job: JobPostingRecord,
    resume: ResumeAnalysisRecord,
    deterministic: DeterministicJobMatchResult,
  ): Promise<AiMatchExplanation> {
    if (job.status !== 'published' || job.effectiveStatus !== 'published') {
      throw new JobMatchServiceError(
        'AI job matching is only available for active, published job postings.',
        { source: 'validation', status: 400 },
      );
    }

    const uid = auth?.currentUser?.uid || resume.uid;
    const dedupeKey = `${uid}:${job.jobId}:${resume.analysisId}:${deterministic.jobVersion}:${deterministic.resumeVersion}`;
    const existingFlight = inFlightAiExplanations.get(dedupeKey);
    if (existingFlight) {
      return existingFlight;
    }

    const promise = (async () => {
      const requestBody = {
        jobId: job.jobId,
        sourceResumeAnalysisId: resume.analysisId,
        algorithmVersion: deterministic.algorithmVersion,
        resumeVersion: deterministic.resumeVersion,
        jobVersion: deterministic.jobVersion,
        jobTitle: job.title.slice(0, 120),
        companyName: job.companyName.slice(0, 140),
        employmentType: job.employmentType,
        workplaceType: job.workplaceType,
        location: job.location.slice(0, 120),
        educationRequirement: job.education,
        experienceMin: job.experienceMin,
        experienceMax: job.experienceMax,
        jobDescriptionSnippet: job.description.slice(0, 2500),
        targetRole: resume.targetRole,
        educationSummary: resume.results.educationSummary.slice(0, 1000),
        projectExperience: resume.results.projectExperience.slice(0, 12),
        workExperience: resume.results.workExperience.slice(0, 12),
        deterministicScore: toScoreBreakdownSnapshot(deterministic),
      };

      const sendRequest = async (idToken: string) =>
        fetch('/api/jobs/match/explain', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(requestBody),
        });

      let idToken = await getFreshVerifiedIdToken(true);
      let response: globalThis.Response;
      try {
        response = await sendRequest(idToken);
        if (response.status === 401 && auth?.currentUser) {
          idToken = await auth.currentUser.getIdToken(true);
          response = await sendRequest(idToken);
        }
      } catch {
        throw new JobMatchServiceError(
          'Network error while contacting the TalentIQ AI server. Deterministic match scores remain available.',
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
        const parsedErr = ResumeAnalyzeApiErrorSchema.safeParse(payload);
        if (parsedErr.success) {
          const stage = parsedErr.data.stage;
          const source: JobMatchErrorSource =
            stage === 'firebase_auth' ||
            stage === 'email_verification' ||
            stage === 'student_role'
              ? parsedErr.data.error.includes('Firestore')
                ? 'firestore'
                : 'auth'
              : stage === 'validation'
                ? 'validation'
                : 'gemini';

          throw new JobMatchServiceError(parsedErr.data.error, {
            source,
            stage,
            status: response.status,
            isPermissionDenied:
              source === 'firestore' ||
              parsedErr.data.error.includes('Firestore security rules'),
          });
        }

        throw new JobMatchServiceError(
          `AI match explanation failed (HTTP ${response.status}). Deterministic scores remain available.`,
          { source: 'gemini', status: response.status },
        );
      }

      if (!rawBody.trim() || jsonParseFailed) {
        const isHtml = contentType.includes('text/html') || /^\s*</.test(rawBody);
        throw new JobMatchServiceError(
          isHtml
            ? `Match explanation endpoint returned HTML instead of JSON (HTTP ${response.status}). Verify the backend server is running.`
            : `Match explanation server returned an empty or malformed response (HTTP ${response.status}).`,
          { source: 'gemini', status: response.status },
        );
      }

      const validation = JobMatchExplainApiSuccessSchema.safeParse(payload);
      if (!validation.success) {
        const invalidFields = formatZodIssuePaths(validation.error);
        throw new JobMatchServiceError(
          `AI match explanation response failed schema validation (${invalidFields.join(', ')}).`,
          { source: 'validation', status: response.status },
        );
      }

      return validation.data.explanation;
    })().finally(() => {
      inFlightAiExplanations.delete(dedupeKey);
    });

    inFlightAiExplanations.set(dedupeKey, promise);
    return promise;
  },

  async saveJobMatchAnalysis(
    uid: string,
    input: {
      job: JobPostingRecord;
      resume: ResumeAnalysisRecord;
      deterministic: DeterministicJobMatchResult;
      aiExplanation: AiMatchExplanation;
      knownHistory?: readonly JobMatchAnalysisRecord[];
    },
  ): Promise<{ record: JobMatchAnalysisRecord; reusedExisting: boolean }> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken(true);

    if (
      input.job.status !== 'published' ||
      input.job.effectiveStatus !== 'published'
    ) {
      throw new JobMatchServiceError(
        'Cannot save match analysis for a closed or expired job posting.',
        { source: 'validation' },
      );
    }

    const breakdownSnapshot = toScoreBreakdownSnapshot(input.deterministic);
    const breakdownCheck =
      DeterministicScoreBreakdownSchema.safeParse(breakdownSnapshot);
    const explanationCheck = AiMatchExplanationSchema.safeParse(
      input.aiExplanation,
    );

    if (!breakdownCheck.success || !explanationCheck.success) {
      throw new JobMatchServiceError(
        'Refused to persist invalid or incomplete job match analysis.',
        { source: 'validation' },
      );
    }

    const existingHistory =
      input.knownHistory ?? (await jobMatchService.getSavedJobMatchHistory(uid));
    const reusable = findReusableSavedMatch(existingHistory, {
      jobId: input.job.jobId,
      sourceResumeAnalysisId: input.resume.analysisId,
      jobVersion: input.deterministic.jobVersion,
      resumeVersion: input.deterministic.resumeVersion,
      algorithmVersion: input.deterministic.algorithmVersion,
    });

    if (reusable) {
      return { record: reusable, reusedExisting: true };
    }

    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      JOB_MATCH_SUBCOLLECTION,
    );
    const docRef = doc(colRef);
    const path = `${USERS_COLLECTION}/${uid}/${JOB_MATCH_SUBCOLLECTION}/${docRef.id}`;

    const recordPayload = {
      analysisId: docRef.id,
      uid,
      jobId: input.job.jobId,
      jobTitle: input.job.title.slice(0, 120),
      companyName: input.job.companyName.slice(0, 140),
      employmentType: input.job.employmentType,
      workplaceType: input.job.workplaceType,
      location: input.job.location.slice(0, 120),
      jobStatusAtAnalysis: 'published' as const,
      applicationDeadline: input.job.applicationDeadline ?? null,
      sourceResumeAnalysisId: input.resume.analysisId,
      sourceResumeFileName: input.resume.fileName,
      targetRole: input.resume.targetRole,
      algorithmVersion: input.deterministic.algorithmVersion,
      resumeVersion: input.deterministic.resumeVersion,
      jobVersion: input.deterministic.jobVersion,
      compatibilityScore: input.deterministic.overallScore,
      compatibilityBand: input.deterministic.compatibilityBand,
      evidenceCoverage: input.deterministic.evidenceCoverage,
      meetsMandatoryRequirements: input.deterministic.meetsMandatoryRequirements,
      scoreBreakdown: breakdownCheck.data,
      aiExplanation: explanationCheck.data,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(docRef, recordPayload);
      return {
        reusedExisting: false,
        record: {
          ...recordPayload,
          createdAt: Timestamp.now(),
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async getSavedJobMatchHistory(
    uid: string,
  ): Promise<JobMatchAnalysisRecord[]> {
    const firestore = ensureDb();
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      JOB_MATCH_SUBCOLLECTION,
    );
    const q = query(colRef, where('uid', '==', uid), limit(60));
    const listPath = `${USERS_COLLECTION}/${uid}/${JOB_MATCH_SUBCOLLECTION}`;

    try {
      const snap = await getDocs(q);
      const records = snap.docs.map((d) => {
        const data = d.data() as JobMatchAnalysisRecord;
        return {
          ...data,
          analysisId: data.analysisId || d.id,
        };
      });

      return records.sort((a, b) => {
        const aMs = a.createdAt?.toMillis() ?? 0;
        const bMs = b.createdAt?.toMillis() ?? 0;
        return bMs - aMs;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, listPath);
    }
  },

  async deleteJobMatchAnalysis(
    uid: string,
    analysisId: string,
  ): Promise<void> {
    const firestore = ensureDb();
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      JOB_MATCH_SUBCOLLECTION,
      analysisId,
    );
    const path = `${USERS_COLLECTION}/${uid}/${JOB_MATCH_SUBCOLLECTION}/${analysisId}`;
    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
