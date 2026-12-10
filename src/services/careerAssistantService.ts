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
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  CAREER_ASSISTANT_CATEGORIES,
  CAREER_ASSISTANT_LANGUAGES,
  CAREER_STUDY_PLAN_PRESETS,
  type CareerAssistantCategory,
  type CareerAssistantChatApiResponse,
  CareerAssistantChatApiResponseSchema,
  type CareerAssistantChatRequest,
  type CareerAssistantLanguage,
  type CareerAssistantMessage,
  type CareerStudyPlanApiResponse,
  CareerStudyPlanApiResponseSchema,
  type CareerStudyPlanPreset,
  type CareerStudyPlanRequest,
} from '../schemas/careerAssistantSchema';
import { ResumeAnalyzeApiErrorSchema, formatZodIssuePaths } from '../schemas/resumeAnalysisSchema';
import type {
  CareerAssistantThreadRecord,
  CareerStudyPlanRecord,
} from '../types';
import {
  validateAndPrepareChatRequest,
  validateAndPrepareStudyPlanRequest,
} from '../utils/careerAssistantContext';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

const USERS_COLLECTION = 'users';
const THREADS_SUBCOLLECTION = 'careerAssistantThreads';
const STUDY_PLANS_SUBCOLLECTION = 'careerStudyPlans';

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
    throw new Error('You must be signed in to use the AI Career Assistant.');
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
      'Email verification is required before using the AI Career Assistant.',
    );
  }
  return currentUser.getIdToken(true);
}

function buildThreadDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `thr_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `thr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildPlanDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pln_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `pln_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeMessage(raw: unknown, idx: number): CareerAssistantMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const role = obj.role === 'user' || obj.role === 'assistant' ? obj.role : null;
  const content = typeof obj.content === 'string' ? obj.content : '';
  if (!role || !content) return null;
  const cat = (CAREER_ASSISTANT_CATEGORIES as readonly string[]).includes(
    String(obj.category),
  )
    ? (obj.category as CareerAssistantCategory)
    : 'Career guidance';
  const lang = (CAREER_ASSISTANT_LANGUAGES as readonly string[]).includes(
    String(obj.language),
  )
    ? (obj.language as CareerAssistantLanguage)
    : 'English';
  const status =
    obj.status === 'pending' || obj.status === 'failed' || obj.status === 'completed'
      ? obj.status
      : 'completed';
  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : `msg_${idx}`,
    role,
    content,
    category: cat,
    language: lang,
    createdAtMs: typeof obj.createdAtMs === 'number' ? obj.createdAtMs : 0,
    modelName: typeof obj.modelName === 'string' ? obj.modelName : '',
    contextSourcesUsed: Array.isArray(obj.contextSourcesUsed)
      ? obj.contextSourcesUsed.map((s) => String(s))
      : [],
    advisoryNotice: typeof obj.advisoryNotice === 'string' ? obj.advisoryNotice : '',
    status,
    ...(typeof obj.errorMessage === 'string' && obj.errorMessage
      ? { errorMessage: obj.errorMessage.slice(0, 400) }
      : {}),
  };
}

export const careerAssistantService = {
  async listThreads(uid: string): Promise<CareerAssistantThreadRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${THREADS_SUBCOLLECTION}`;
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      THREADS_SUBCOLLECTION,
    );

    try {
      const q = query(colRef, where('uid', '==', uid), limit(40));
      const snap = await getDocs(q);
      const threads: CareerAssistantThreadRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d) continue;
        const cat = (CAREER_ASSISTANT_CATEGORIES as readonly string[]).includes(
          String(d.category),
        )
          ? (d.category as CareerAssistantCategory)
          : 'Career guidance';
        const lang = (CAREER_ASSISTANT_LANGUAGES as readonly string[]).includes(
          String(d.language),
        )
          ? (d.language as CareerAssistantLanguage)
          : 'English';
        const messages = Array.isArray(d.messages)
          ? d.messages
              .map((m, idx) => normalizeMessage(m, idx))
              .filter((m): m is CareerAssistantMessage => Boolean(m))
          : [];
        threads.push({
          threadId: typeof d.threadId === 'string' ? d.threadId : dSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          title: typeof d.title === 'string' ? d.title : 'Career Discussion',
          category: cat,
          language: lang,
          targetRole: typeof d.targetRole === 'string' ? d.targetRole : '',
          messages,
          messageCount: messages.length,
          lastMessagePreview:
            typeof d.lastMessagePreview === 'string' ? d.lastMessagePreview : '',
          createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : 0,
          updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : 0,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return threads.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async createThread(
    uid: string,
    params: {
      title: string;
      category: CareerAssistantCategory;
      language: CareerAssistantLanguage;
      targetRole: string;
    },
  ): Promise<CareerAssistantThreadRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const threadId = buildThreadDocId();
    const path = `${USERS_COLLECTION}/${uid}/${THREADS_SUBCOLLECTION}/${threadId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      THREADS_SUBCOLLECTION,
      threadId,
    );
    const nowMs = Date.now();
    const cleanTitle = params.title.trim().slice(0, 140) || 'New Career Thread';
    const payload = {
      threadId,
      uid,
      title: cleanTitle.length >= 2 ? cleanTitle : 'Career Chat',
      category: params.category,
      language: params.language,
      targetRole: params.targetRole.trim().slice(0, 120),
      messages: [],
      messageCount: 0,
      lastMessagePreview: '',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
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

  async updateThread(
    uid: string,
    threadId: string,
    updates: Partial<
      Pick<
        CareerAssistantThreadRecord,
        'title' | 'category' | 'language' | 'targetRole' | 'messages' | 'lastMessagePreview'
      >
    >,
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${THREADS_SUBCOLLECTION}/${threadId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      THREADS_SUBCOLLECTION,
      threadId,
    );
    const nowMs = Date.now();
    const boundedMessages = updates.messages
      ? updates.messages
          .filter((m) => m.status !== 'failed')
          .slice(-60)
          .map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            category: m.category,
            language: m.language,
            createdAtMs: m.createdAtMs,
            modelName: m.modelName,
            contextSourcesUsed: m.contextSourcesUsed,
            advisoryNotice: m.advisoryNotice,
            status: 'completed' as const,
          }))
      : undefined;
    const patch: Record<string, unknown> = {
      updatedAtMs: nowMs,
    };
    if (updates.title !== undefined) {
      const clean = updates.title.trim().slice(0, 140);
      patch.title = clean.length >= 2 ? clean : 'Career Discussion';
    }
    if (updates.category !== undefined) patch.category = updates.category;
    if (updates.language !== undefined) patch.language = updates.language;
    if (updates.targetRole !== undefined) {
      patch.targetRole = updates.targetRole.trim().slice(0, 120);
    }
    if (boundedMessages !== undefined) {
      patch.messages = boundedMessages;
      patch.messageCount = boundedMessages.length;
      const lastMsg = boundedMessages[boundedMessages.length - 1];
      patch.lastMessagePreview = lastMsg
        ? lastMsg.content.replace(/\s+/g, ' ').trim().slice(0, 220)
        : '';
    } else if (updates.lastMessagePreview !== undefined) {
      patch.lastMessagePreview = updates.lastMessagePreview.slice(0, 220);
    }

    try {
      await updateDoc(docRef, patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteThread(uid: string, threadId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${THREADS_SUBCOLLECTION}/${threadId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      THREADS_SUBCOLLECTION,
      threadId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async sendChatMessage(
    requestPayload: CareerAssistantChatRequest,
    options?: {
      signal?: AbortSignal;
      onDelta?: (partialReply: string) => void;
    },
  ): Promise<CareerAssistantChatApiResponse> {
    const prepared = validateAndPrepareChatRequest(requestPayload);
    if (!prepared.ok) {
      throw new Error(prepared.error);
    }

    const idToken = await getFreshVerifiedIdToken();

    let response: globalThis.Response;
    try {
      response = await fetch('/api/career-assistant/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: options?.onDelta ? 'text/event-stream' : 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          ...prepared.data,
          stream: Boolean(options?.onDelta),
        }),
        signal: options?.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      throw new Error(
        'Network error while contacting the TalentIQ AI Career Assistant server.',
      );
    }

    const contentType = response.headers.get('content-type') ?? '';

    if (contentType.includes('text/event-stream') && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let accumulated = '';
      let finalPayload: CareerAssistantChatApiResponse | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const evt of events) {
          const lines = evt
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          for (const jsonStr of lines) {
            if (!jsonStr) continue;
            let parsedEvt: Record<string, unknown>;
            try {
              parsedEvt = JSON.parse(jsonStr) as Record<string, unknown>;
            } catch {
              continue;
            }
            if (parsedEvt.type === 'chunk' && typeof parsedEvt.delta === 'string') {
              accumulated += parsedEvt.delta;
              options?.onDelta?.(accumulated);
            } else if (parsedEvt.type === 'done' && parsedEvt.response) {
              const check = CareerAssistantChatApiResponseSchema.safeParse(
                parsedEvt.response,
              );
              if (check.success) {
                finalPayload = check.data;
              }
            } else if (parsedEvt.type === 'error') {
              throw new Error(
                typeof parsedEvt.error === 'string'
                  ? parsedEvt.error
                  : 'AI Career Assistant stream failed.',
              );
            }
          }
        }
      }

      if (finalPayload) {
        return finalPayload;
      }
      throw new Error('AI Career Assistant stream closed before completion.');
    }

    const rawBody = await response.text();
    let payload: unknown = null;
    try {
      payload = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const parsedError = ResumeAnalyzeApiErrorSchema.safeParse(payload);
      if (parsedError.success) {
        throw new Error(parsedError.data.error);
      }
      throw new Error(`AI Career Assistant failed (HTTP ${response.status}).`);
    }

    const validated = CareerAssistantChatApiResponseSchema.safeParse(payload);
    if (!validated.success) {
      const fields = formatZodIssuePaths(validated.error);
      throw new Error(
        `AI Career Assistant response failed validation (fields: ${fields.join(', ')}).`,
      );
    }

    return validated.data;
  },

  async generateStudyPlan(
    requestPayload: CareerStudyPlanRequest,
  ): Promise<CareerStudyPlanApiResponse> {
    const prepared = validateAndPrepareStudyPlanRequest(requestPayload);
    if (!prepared.ok) {
      throw new Error(prepared.error);
    }

    const idToken = await getFreshVerifiedIdToken();

    let response: globalThis.Response;
    try {
      response = await fetch('/api/career-assistant/study-plan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(prepared.data),
      });
    } catch {
      throw new Error(
        'Network error while contacting the TalentIQ AI Study Planner.',
      );
    }

    const rawBody = await response.text();
    let payload: unknown = null;
    try {
      payload = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const parsedError = ResumeAnalyzeApiErrorSchema.safeParse(payload);
      if (parsedError.success) {
        throw new Error(parsedError.data.error);
      }
      throw new Error(`Study Plan generation failed (HTTP ${response.status}).`);
    }

    const validated = CareerStudyPlanApiResponseSchema.safeParse(payload);
    if (!validated.success) {
      const fields = formatZodIssuePaths(validated.error);
      throw new Error(
        `Study Plan response failed validation (fields: ${fields.join(', ')}).`,
      );
    }

    return validated.data;
  },

  async saveCareerStudyPlan(
    uid: string,
    input: {
      title: string;
      targetRole: string;
      preset: CareerStudyPlanPreset;
      durationDays: number;
      dailyAvailableHours: number;
      language: CareerAssistantLanguage;
      linkedRoadmapId: string | null;
      linkedRoadmapTitle: string | null;
      plan: CareerStudyPlanApiResponse['plan'];
    },
  ): Promise<CareerStudyPlanRecord> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const planId = buildPlanDocId();
    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${planId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
      planId,
    );
    const nowMs = Date.now();
    const payload = {
      planId,
      uid,
      title: input.title.trim().slice(0, 160),
      targetRole: input.targetRole.trim().slice(0, 120),
      preset: input.preset,
      durationDays: input.durationDays,
      dailyAvailableHours: input.dailyAvailableHours,
      language: input.language,
      linkedRoadmapId: input.linkedRoadmapId,
      linkedRoadmapTitle: input.linkedRoadmapTitle,
      plan: input.plan,
      completedTaskIds: [],
      completedMilestoneIds: [],
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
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

  async listCareerStudyPlans(uid: string): Promise<CareerStudyPlanRecord[]> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}`;
    const colRef = collection(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
    );

    try {
      const q = query(colRef, where('uid', '==', uid), limit(25));
      const snap = await getDocs(q);
      const records: CareerStudyPlanRecord[] = [];
      for (const dSnap of snap.docs) {
        const d = dSnap.data();
        if (!d || !d.plan) continue;
        const preset = (CAREER_STUDY_PLAN_PRESETS as readonly string[]).includes(
          String(d.preset),
        )
          ? (d.preset as CareerStudyPlanPreset)
          : 'custom';
        const lang = (CAREER_ASSISTANT_LANGUAGES as readonly string[]).includes(
          String(d.language),
        )
          ? (d.language as CareerAssistantLanguage)
          : 'English';
        records.push({
          planId: typeof d.planId === 'string' ? d.planId : dSnap.id,
          uid: typeof d.uid === 'string' ? d.uid : uid,
          title: typeof d.title === 'string' ? d.title : 'Study Plan',
          targetRole: typeof d.targetRole === 'string' ? d.targetRole : 'Software Engineer',
          preset,
          durationDays: typeof d.durationDays === 'number' ? d.durationDays : 7,
          dailyAvailableHours:
            typeof d.dailyAvailableHours === 'number' ? d.dailyAvailableHours : 2,
          language: lang,
          linkedRoadmapId:
            typeof d.linkedRoadmapId === 'string' ? d.linkedRoadmapId : null,
          linkedRoadmapTitle:
            typeof d.linkedRoadmapTitle === 'string' ? d.linkedRoadmapTitle : null,
          plan: d.plan as CareerStudyPlanRecord['plan'],
          completedTaskIds: Array.isArray(d.completedTaskIds)
            ? d.completedTaskIds.map((x) => String(x))
            : [],
          completedMilestoneIds: Array.isArray(d.completedMilestoneIds)
            ? d.completedMilestoneIds.map((x) => String(x))
            : [],
          createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : 0,
          updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : 0,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      }
      return records.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async updateCareerStudyPlanProgress(
    uid: string,
    planId: string,
    completedTaskIds: string[],
    completedMilestoneIds: string[],
  ): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${planId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
      planId,
    );

    try {
      await updateDoc(docRef, {
        completedTaskIds: completedTaskIds.slice(0, 1000),
        completedMilestoneIds: completedMilestoneIds.slice(0, 100),
        updatedAtMs: Date.now(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteCareerStudyPlan(uid: string, planId: string): Promise<void> {
    const firestore = ensureDb();
    await getFreshVerifiedIdToken();

    const path = `${USERS_COLLECTION}/${uid}/${STUDY_PLANS_SUBCOLLECTION}/${planId}`;
    const docRef = doc(
      firestore,
      USERS_COLLECTION,
      uid,
      STUDY_PLANS_SUBCOLLECTION,
      planId,
    );

    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
