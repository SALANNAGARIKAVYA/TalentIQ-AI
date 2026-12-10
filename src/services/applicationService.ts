import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  ExternalApplicationTrackerInputSchema,
  MAX_APPLICATION_RESUME_BYTES,
  buildExternalTrackingId,
  formatApplicationValidationError,
} from '../schemas/applicationSchema';
import type {
  ApplicationStatus,
  ExternalTrackedApplicationRecord,
  ExternalTrackingPayload,
  JobApplicationRecord,
} from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import type { z } from 'zod';
import type { SubmitInternalApplicationRequestSchema } from '../schemas/applicationSchema';

export type SubmitInternalApplicationPayload = z.input<
  typeof SubmitInternalApplicationRequestSchema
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

async function getBearerToken(forceRefresh = false): Promise<string> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in again.');
  }
  return user.getIdToken(forceRefresh);
}

async function fetchAuthedJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  let token = await getBearerToken(false);
  let res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401 && auth?.currentUser) {
    token = await getBearerToken(true);
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
    });
  }

  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errMsg =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Request failed with HTTP ${res.status}.`;
    throw new Error(errMsg);
  }

  return parsed as T;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export const applicationService = {
  async readAndValidatePdfFile(
    file: File,
  ): Promise<{ fileName: string; sizeBytes: number; base64: string }> {
    const cleanName = file.name.trim();
    if (!cleanName.toLowerCase().endsWith('.pdf')) {
      throw new Error('Only PDF (.pdf) resume files are accepted.');
    }
    if (file.type && file.type !== 'application/pdf') {
      throw new Error('Selected file is not a valid application/pdf document.');
    }
    if (file.size <= 0) {
      throw new Error('Uploaded PDF file cannot be empty.');
    }
    if (file.size > MAX_APPLICATION_RESUME_BYTES) {
      throw new Error(
        `Resume PDF cannot exceed ${Math.round(MAX_APPLICATION_RESUME_BYTES / 1024)} KB (selected ${(file.size / 1024).toFixed(0)} KB).`,
      );
    }

    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const header = String.fromCharCode(...bytes.subarray(0, 5));
    if (header !== '%PDF-') {
      throw new Error('Selected file does not have a valid PDF signature (%PDF-).');
    }

    return {
      fileName: cleanName.slice(0, 180),
      sizeBytes: bytes.length,
      base64: uint8ArrayToBase64(bytes),
    };
  },

  async submitInternalApplication(
    payload: SubmitInternalApplicationPayload,
  ): Promise<JobApplicationRecord> {
    const response = await fetchAuthedJson<{ application: JobApplicationRecord }>(
      '/api/applications',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return response.application;
  },

  async getStudentApplications(): Promise<JobApplicationRecord[]> {
    const response = await fetchAuthedJson<{ applications: JobApplicationRecord[] }>(
      '/api/applications/student',
    );
    return Array.isArray(response.applications) ? response.applications : [];
  },

  async getRecruiterApplications(filters?: {
    jobId?: string;
    status?: string;
  }): Promise<JobApplicationRecord[]> {
    const qs = new URLSearchParams();
    if (filters?.jobId && filters.jobId !== 'all') {
      qs.set('jobId', filters.jobId);
    }
    if (filters?.status && filters.status !== 'all') {
      qs.set('status', filters.status);
    }
    const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
    const response = await fetchAuthedJson<{ applications: JobApplicationRecord[] }>(
      `/api/applications/recruiter${querySuffix}`,
    );
    return Array.isArray(response.applications) ? response.applications : [];
  },

  async updateApplicationStatus(
    applicationId: string,
    payload: {
      nextStatus: ApplicationStatus;
      note?: string;
      recruiterNotes?: string;
    },
  ): Promise<JobApplicationRecord> {
    const response = await fetchAuthedJson<{ application: JobApplicationRecord }>(
      `/api/applications/${encodeURIComponent(applicationId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return response.application;
  },

  async fetchPrivateResumeBlob(applicationId: string): Promise<Blob> {
    let token = await getBearerToken(false);
    const url = `/api/applications/${encodeURIComponent(applicationId)}/resume`;
    let res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (res.status === 401 && auth?.currentUser) {
      token = await getBearerToken(true);
      res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    }
    if (!res.ok) {
      let msg = `Unable to access private resume (HTTP ${res.status}).`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body.error) msg = body.error;
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(msg);
    }
    return res.blob();
  },

  async listExternalTrackedApplications(
    uid: string,
  ): Promise<ExternalTrackedApplicationRecord[]> {
    const cleanUid = uid.trim();
    if (!cleanUid) return [];

    const firestore = ensureDb();
    const path = `users/${cleanUid}/externalApplications`;
    try {
      const q = query(
        collection(firestore, 'users', cleanUid, 'externalApplications'),
        where('uid', '==', cleanUid),
        limit(200),
      );
      const snap = await getDocs(q);
      const rows = snap.docs.map(
        (d) => d.data() as ExternalTrackedApplicationRecord,
      );
      return rows.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
    } catch (error) {
      return handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async upsertExternalTrackedApplication(
    uid: string,
    payload: ExternalTrackingPayload,
  ): Promise<ExternalTrackedApplicationRecord> {
    const cleanUid = uid.trim();
    const parsed = ExternalApplicationTrackerInputSchema.safeParse(payload);
    if (!parsed.success) {
      throw new Error(formatApplicationValidationError(parsed.error));
    }

    const valid = parsed.data;
    const applicationId = buildExternalTrackingId(valid.jobId);
    const firestore = ensureDb();
    const docRef = doc(
      firestore,
      'users',
      cleanUid,
      'externalApplications',
      applicationId,
    );
    const path = `users/${cleanUid}/externalApplications/${applicationId}`;
    const nowMs = Date.now();

    try {
      const existingSnap = await getDoc(docRef);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as Partial<ExternalTrackedApplicationRecord>)
        : null;

      const record: ExternalTrackedApplicationRecord = {
        applicationId,
        uid: cleanUid,
        jobId: valid.jobId,
        source: valid.source,
        sourceLabel: valid.sourceLabel,
        jobTitle: valid.jobTitle,
        companyName: valid.companyName,
        location: valid.location,
        employmentType: valid.employmentType,
        workplaceType: valid.workplaceType,
        applicationUrl: valid.applicationUrl,
        status: valid.status,
        notes: valid.notes,
        redirectedAtMs:
          valid.redirectedAtMs ?? existingData?.redirectedAtMs ?? nowMs,
        appliedAtMs: valid.appliedAtMs ?? existingData?.appliedAtMs ?? null,
        createdAtMs: existingData?.createdAtMs ?? nowMs,
        updatedAtMs: nowMs,
      };

      await setDoc(docRef, record);
      return record;
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteExternalTrackedApplication(
    uid: string,
    applicationId: string,
  ): Promise<void> {
    const cleanUid = uid.trim();
    const firestore = ensureDb();
    const path = `users/${cleanUid}/externalApplications/${applicationId}`;
    try {
      await deleteDoc(
        doc(firestore, 'users', cleanUid, 'externalApplications', applicationId),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};
