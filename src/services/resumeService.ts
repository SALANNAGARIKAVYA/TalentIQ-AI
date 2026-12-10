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
import { auth, db, firebaseConfigError } from '../firebase';
import {
  ResumeAnalysisRecord,
  ResumeAnalysisResult,
  TargetJobRole,
} from '../types';
import {
  ResumeAnalysisResultSchema,
  ResumeAnalyzeApiErrorSchema,
  ResumeAnalyzeApiSuccessSchema,
  formatZodIssuePaths,
} from '../schemas/resumeAnalysisSchema';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { sanitizeResumeTextForAnalysis } from '../utils/resumePrivacy';

const USERS_COLLECTION = 'users';
const RESUME_ANALYSES_SUBCOLLECTION = 'resumeAnalyses';

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ?? 'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

async function getFreshVerifiedIdToken(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to perform this action.');
  }

  await reload(currentUser);
  if (!currentUser.emailVerified) {
    throw new Error('Email verification is required before using the AI Resume Analyzer.');
  }

  // Force refresh so the JWT contains the latest email_verified claim.
  return currentUser.getIdToken(true);
}

export interface AnalyzeResumeParams {
  resumeText: string;
  targetRole: TargetJobRole;
  customRoleTitle?: string;
  jobDescription?: string;
  consentConfirmed: boolean;
}

export interface AnalyzeResumeResponse {
  targetRole: string;
  analysis: ResumeAnalysisResult;
}

export const resumeService = {
  async analyzeResumeWithAI(
    params: AnalyzeResumeParams,
  ): Promise<AnalyzeResumeResponse> {
    const idToken = await getFreshVerifiedIdToken();
    const { sanitizedText } = sanitizeResumeTextForAnalysis(params.resumeText);

    let response: globalThis.Response;
    try {
      response = await fetch('/api/resume/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          resumeText: sanitizedText,
          targetRole: params.targetRole,
          customRoleTitle: params.customRoleTitle ?? '',
          jobDescription: params.jobDescription ?? '',
          consentConfirmed: params.consentConfirmed,
        }),
      });
    } catch {
      throw new Error(
        'Network error while contacting the TalentIQ AI server. Check your connection and try again.',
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
        throw new Error(parsedError.data.error);
      }

      const fallbackDetail = rawBody
        ? rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
        : '';
      throw new Error(
        fallbackDetail
          ? `Analysis request failed (HTTP ${response.status}): ${fallbackDetail}`
          : `Analysis request failed (HTTP ${response.status}).`,
      );
    }

    if (!rawBody.trim()) {
      throw new Error(
        `Analysis server returned an empty response (HTTP ${response.status}). Please try again.`,
      );
    }

    if (jsonParseFailed) {
      const isHtml =
        contentType.includes('text/html') || /^\s*</.test(rawBody);
      const isAuthCookieRedirect =
        response.redirected && response.url.includes('__cookie_check');
      throw new Error(
        isHtml
          ? isAuthCookieRedirect
            ? `Analysis endpoint returned HTML instead of JSON (HTTP ${response.status}) due to a preview session cookie redirect. Refresh the page to restore your session and retry.`
            : `Analysis endpoint returned HTML instead of JSON (HTTP ${response.status}). Refresh the page or verify the backend API server is running.`
          : `Analysis server returned malformed JSON (HTTP ${response.status}). Please try again.`,
      );
    }

    const parsedErrorPayload = ResumeAnalyzeApiErrorSchema.safeParse(payload);
    if (
      parsedErrorPayload.success &&
      !(payload && typeof payload === 'object' && 'analysis' in payload)
    ) {
      throw new Error(parsedErrorPayload.data.error);
    }

    const validation = ResumeAnalyzeApiSuccessSchema.safeParse(payload);
    if (!validation.success) {
      const invalidFields = formatZodIssuePaths(validation.error);
      console.warn(
        `[resumeService] Response schema validation failed on fields: ${invalidFields.join(', ')}`,
      );
      throw new Error(
        `Analysis response did not match the expected structure (fields: ${invalidFields.join(', ')}). Please retry the analysis.`,
      );
    }

    return {
      targetRole: validation.data.targetRole,
      analysis: validation.data.analysis,
    };
  },

  async saveResumeAnalysis(
    uid: string,
    input: {
      fileName: string;
      targetRole: string;
      results: ResumeAnalysisResult;
    },
  ): Promise<ResumeAnalysisRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const validatedResults = ResumeAnalysisResultSchema.safeParse(input.results);
    if (!validatedResults.success) {
      const invalidFields = formatZodIssuePaths(validatedResults.error);
      throw new Error(
        `Refused to save incomplete analysis report (invalid fields: ${invalidFields.join(', ')}).`,
      );
    }

    const analysesCollection = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      RESUME_ANALYSES_SUBCOLLECTION,
    );
    const analysisDocRef = doc(analysesCollection);
    const path = `${USERS_COLLECTION}/${uid}/${RESUME_ANALYSES_SUBCOLLECTION}/${analysisDocRef.id}`;

    const record = {
      analysisId: analysisDocRef.id,
      uid,
      fileName: input.fileName.trim().slice(0, 180) || 'Resume.pdf',
      targetRole: input.targetRole.trim().slice(0, 120),
      results: validatedResults.data,
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(analysisDocRef, record);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      analysisId: record.analysisId,
      uid: record.uid,
      fileName: record.fileName,
      targetRole: record.targetRole,
      results: record.results,
      createdAt: Timestamp.now(),
    };
  },

  async getResumeAnalysisHistory(uid: string): Promise<ResumeAnalysisRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${RESUME_ANALYSES_SUBCOLLECTION}`;
    const analysesCollection = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      RESUME_ANALYSES_SUBCOLLECTION,
    );

    try {
      // Filter by uid to satisfy strict rule-side `resource.data.uid == request.auth.uid` checks
      // without requiring a manual composite index on (uid, createdAt).
      const q = query(
        analysesCollection,
        where('uid', '==', uid),
        limit(25),
      );
      const snapshot = await getDocs(q);

      const items: ResumeAnalysisRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        const parsedResult = ResumeAnalysisResultSchema.safeParse(data.results);
        if (!parsedResult.success) {
          continue;
        }
        items.push({
          analysisId:
            typeof data.analysisId === 'string' ? data.analysisId : docSnap.id,
          uid: typeof data.uid === 'string' ? data.uid : uid,
          fileName:
            typeof data.fileName === 'string' ? data.fileName : 'Resume.pdf',
          targetRole:
            typeof data.targetRole === 'string' ? data.targetRole : 'Target Role',
          results: parsedResult.data,
          createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
        });
      }

      return items.sort((a, b) => {
        const aTime = a.createdAt ? a.createdAt.toMillis() : 0;
        const bTime = b.createdAt ? b.createdAt.toMillis() : 0;
        return bTime - aTime;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async deleteResumeAnalysis(uid: string, analysisId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${RESUME_ANALYSES_SUBCOLLECTION}/${analysisId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      RESUME_ANALYSES_SUBCOLLECTION,
      analysisId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
