import { doc, getDoc, setDoc } from 'firebase/firestore';
import { z } from 'zod';
import { db, firebaseConfigError } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

export const INTERVIEW_MODE_OPTIONS = ['Video', 'Phone', 'In-Person'] as const;
export type RecruiterInterviewMode = (typeof INTERVIEW_MODE_OPTIONS)[number];

export const RecruiterWorkspaceSettingsSchema = z
  .object({
    uid: z.string().min(1).max(128),
    newApplicationAlerts: z.boolean(),
    interviewReminderAlerts: z.boolean(),
    weeklyPipelineDigest: z.boolean(),
    defaultInterviewMode: z.enum(INTERVIEW_MODE_OPTIONS),
    defaultInterviewDurationMinutes: z.number().int().min(15).max(240),
    autoIncludeCompanyOverview: z.boolean(),
    updatedAtMs: z.number().int().min(0),
  })
  .strict();

export type RecruiterWorkspaceSettings = z.infer<
  typeof RecruiterWorkspaceSettingsSchema
>;

export type RecruiterWorkspaceSettingsInput = Omit<
  RecruiterWorkspaceSettings,
  'uid' | 'updatedAtMs'
>;

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

export function buildDefaultRecruiterSettings(
  uid: string,
): RecruiterWorkspaceSettings {
  return {
    uid,
    newApplicationAlerts: true,
    interviewReminderAlerts: true,
    weeklyPipelineDigest: false,
    defaultInterviewMode: 'Video',
    defaultInterviewDurationMinutes: 45,
    autoIncludeCompanyOverview: true,
    updatedAtMs: 0,
  };
}

export const recruiterSettingsService = {
  async getSettings(uid: string): Promise<RecruiterWorkspaceSettings> {
    const firestore = ensureDb();
    const path = `users/${uid}/recruiterSettings/default`;
    const ref = doc(firestore, 'users', uid, 'recruiterSettings', 'default');

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return buildDefaultRecruiterSettings(uid);
      }

      const parsed = RecruiterWorkspaceSettingsSchema.safeParse(snap.data());
      if (parsed.success) {
        return parsed.data;
      }

      const raw = snap.data();
      return {
        uid,
        newApplicationAlerts:
          typeof raw.newApplicationAlerts === 'boolean'
            ? raw.newApplicationAlerts
            : true,
        interviewReminderAlerts:
          typeof raw.interviewReminderAlerts === 'boolean'
            ? raw.interviewReminderAlerts
            : true,
        weeklyPipelineDigest:
          typeof raw.weeklyPipelineDigest === 'boolean'
            ? raw.weeklyPipelineDigest
            : false,
        defaultInterviewMode: INTERVIEW_MODE_OPTIONS.includes(
          raw.defaultInterviewMode as RecruiterInterviewMode,
        )
          ? (raw.defaultInterviewMode as RecruiterInterviewMode)
          : 'Video',
        defaultInterviewDurationMinutes:
          typeof raw.defaultInterviewDurationMinutes === 'number' &&
          raw.defaultInterviewDurationMinutes >= 15 &&
          raw.defaultInterviewDurationMinutes <= 240
            ? Math.round(raw.defaultInterviewDurationMinutes)
            : 45,
        autoIncludeCompanyOverview:
          typeof raw.autoIncludeCompanyOverview === 'boolean'
            ? raw.autoIncludeCompanyOverview
            : true,
        updatedAtMs:
          typeof raw.updatedAtMs === 'number' && raw.updatedAtMs >= 0
            ? Math.round(raw.updatedAtMs)
            : 0,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveSettings(
    uid: string,
    input: RecruiterWorkspaceSettingsInput,
  ): Promise<RecruiterWorkspaceSettings> {
    const firestore = ensureDb();
    const path = `users/${uid}/recruiterSettings/default`;
    const ref = doc(firestore, 'users', uid, 'recruiterSettings', 'default');

    const payload = RecruiterWorkspaceSettingsSchema.parse({
      uid,
      newApplicationAlerts: Boolean(input.newApplicationAlerts),
      interviewReminderAlerts: Boolean(input.interviewReminderAlerts),
      weeklyPipelineDigest: Boolean(input.weeklyPipelineDigest),
      defaultInterviewMode: input.defaultInterviewMode,
      defaultInterviewDurationMinutes: Math.min(
        240,
        Math.max(15, Math.round(input.defaultInterviewDurationMinutes)),
      ),
      autoIncludeCompanyOverview: Boolean(input.autoIncludeCompanyOverview),
      updatedAtMs: Date.now(),
    });

    try {
      await setDoc(ref, payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};
