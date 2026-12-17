import fs from 'node:fs';
import path from 'node:path';
import type {
  AppNotificationRecord,
  ApplicationStatus,
  ApplicationStatusHistoryEntry,
  CampusPlacementDriveRecord,
  ExternalJobRecord,
  JobApplicationRecord,
  JobPostingRecord,
  JobSourceConfigRecord,
  JobSyncLogRecord,
  PlacementCoordinatorRecord,
  PrivateApplicationResumeDoc,
  ResumeAnalysisRecord,
  StudentJobPreferencesRecord,
  UniversalStudentProfileRecord,
} from '../../src/types/index.ts';

import {
  isExternalJobActiveAndUnexpired,
  isSafeExternalHttpUrl,
} from '../../src/schemas/externalJobSchema.ts';

interface FirebaseAppletConfigFile {
  projectId?: string;
  firestoreDatabaseId?: string;
}

type FirestoreRestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreRestValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreRestValue> } };

interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
  createTime?: string;
  updateTime?: string;
}

function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  let fileConfig: FirebaseAppletConfigFile = {};
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf8');
      fileConfig = JSON.parse(raw) as FirebaseAppletConfigFile;
    }
  } catch {
    // Fall back to environment variables / project defaults.
  }

  return {
    projectId:
      process.env.VITE_FIREBASE_PROJECT_ID ||
      fileConfig.projectId ||
      'talentiq-ai-9837e',
    databaseId:
      process.env.VITE_FIREBASE_DATABASE_ID ||
      process.env.FIRESTORE_DATABASE_ID ||
      fileConfig.firestoreDatabaseId ||
      '(default)',
  };
}

export function encodeFirestoreValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { nullValue: null };
    if (Number.isInteger(value)) return { integerValue: String(value) };
    return { doubleValue: value };
  }
  if (typeof value === 'string') {
    return { stringValue: value };
  }
  if (value instanceof Date) {
    return { timestampValue: value.toISOString() };
  }
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function encodeFirestoreFields(
  record: Record<string, unknown>,
): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [key, val] of Object.entries(record)) {
    if (val !== undefined) {
      fields[key] = encodeFirestoreValue(val);
    }
  }
  return fields;
}

export function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return Date.parse(val.timestampValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('arrayValue' in val) {
    const items = val.arrayValue?.values ?? [];
    return items.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

export function decodeFirestoreDocument<T = Record<string, unknown>>(
  doc: FirestoreRestDocument,
): T {
  const out: Record<string, unknown> = {};
  const fields = doc.fields ?? {};
  for (const [key, val] of Object.entries(fields)) {
    out[key] = decodeFirestoreValue(val);
  }
  return out as T;
}

function sanitizeRestErrorText(raw: string): string {
  return raw
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[EMAIL_REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [TOKEN_REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
}

export class FirestoreRestStore {
  private readonly projectId: string;
  private readonly databaseId: string;
  private readonly baseDocumentsUrl: string;
  private readonly resourceBasePath: string;

  constructor(config?: { projectId?: string; databaseId?: string }) {
    const loaded = loadFirebaseConfig();
    this.projectId = config?.projectId ?? loaded.projectId;
    this.databaseId = config?.databaseId ?? loaded.databaseId;
    this.resourceBasePath = `projects/${this.projectId}/databases/${this.databaseId}/documents`;
    this.baseDocumentsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      this.projectId,
    )}/databases/${encodeURIComponent(this.databaseId)}/documents`;
  }

  private async requestJson<T>(
    url: string,
    authToken: string,
    init: RequestInit = {},
    operationLabel?: string,
  ): Promise<T> {
    const response = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      let detail = `Firestore REST error HTTP ${response.status}`;
      let rpcStatus: string | undefined;
      let rawErrorBody = '';
      try {
        rawErrorBody = await response.text();
        if (rawErrorBody.trim()) {
          const parsed = JSON.parse(rawErrorBody) as unknown;
          const errorNode = Array.isArray(parsed)
            ? (parsed[0] as { error?: { message?: unknown; status?: unknown } } | undefined)?.error
            : (parsed as { error?: { message?: unknown; status?: unknown } } | undefined)?.error;

          if (errorNode && typeof errorNode === 'object') {
            if (typeof errorNode.status === 'string' && errorNode.status.trim()) {
              rpcStatus = errorNode.status.trim();
            }
            if (typeof errorNode.message === 'string' && errorNode.message.trim()) {
              detail = sanitizeRestErrorText(
                `${rpcStatus ?? response.status}: ${errorNode.message}`,
              );
            }
          }
        }
      } catch {
        // ignore JSON parse errors
      }
      const err = new Error(detail) as Error & {
        statusCode?: number;
        rpcStatus?: string;
        rawErrorBody?: string;
        operationLabel?: string;
      };
      err.statusCode = response.status;
      if (rpcStatus) err.rpcStatus = rpcStatus;
      if (rawErrorBody) err.rawErrorBody = sanitizeRestErrorText(rawErrorBody).slice(0, 500);
      if (operationLabel) err.operationLabel = operationLabel;
      throw err;
    }

    if (response.status === 204) return {} as T;
    return (await response.json()) as T;
  }

  async listActiveExternalJobs(
    authToken: string,
    limitCount = 300,
  ): Promise<ExternalJobRecord[]> {
    const url = `${this.baseDocumentsUrl}:runQuery`;
    const body = {
      structuredQuery: {
        from: [{ collectionId: 'externalJobs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'active' },
          },
        },
        limit: limitCount,
      },
    };

    const rows = await this.requestJson<Array<{ document?: FirestoreRestDocument }>>(
      url,
      authToken,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      'externalJobs',
    );

    const nowMs = Date.now();
    const docs: ExternalJobRecord[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      const rec = decodeFirestoreDocument<ExternalJobRecord>(row.document);
      if (!isExternalJobActiveAndUnexpired(rec, nowMs)) continue;
      if (
        !isSafeExternalHttpUrl(rec.applicationUrl) ||
        !isSafeExternalHttpUrl(rec.sourceUrl)
      ) {
        continue;
      }
      docs.push(rec);
    }

    return docs.sort((a, b) => {
      if (a.isIndiaOrRemote !== b.isIndiaOrRemote) {
        return a.isIndiaOrRemote ? -1 : 1;
      }
      return (b.postedAtMs ?? b.fetchedAtMs ?? 0) - (a.postedAtMs ?? a.fetchedAtMs ?? 0);
    });
  }

  async listAllExternalJobsForAdmin(
    authToken: string,
    maxDocs = 500,
  ): Promise<ExternalJobRecord[]> {
    const docs: ExternalJobRecord[] = [];
    let pageToken: string | undefined;

    while (docs.length < maxDocs) {
      const qs = new URLSearchParams({ pageSize: '200' });
      if (pageToken) qs.set('pageToken', pageToken);
      const url = `${this.baseDocumentsUrl}/externalJobs?${qs.toString()}`;
      const res = await this.requestJson<{
        documents?: FirestoreRestDocument[];
        nextPageToken?: string;
      }>(url, authToken, {}, 'externalJobs');

      for (const doc of res.documents ?? []) {
        docs.push(decodeFirestoreDocument<ExternalJobRecord>(doc));
      }
      if (!res.nextPageToken) break;
      pageToken = res.nextPageToken;
    }

    return docs;
  }

  async getExternalJobById(
    authToken: string,
    jobId: string,
  ): Promise<ExternalJobRecord | null> {
    const url = `${this.baseDocumentsUrl}/externalJobs/${encodeURIComponent(jobId)}`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken, {}, `externalJobs/${jobId}`);
      return decodeFirestoreDocument<ExternalJobRecord>(doc);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async upsertExternalJobsBatch(
    authToken: string,
    jobs: ExternalJobRecord[],
  ): Promise<number> {
    if (jobs.length === 0) return 0;

    const chunkSize = 80;
    let written = 0;

    for (let i = 0; i < jobs.length; i += chunkSize) {
      const chunk = jobs.slice(i, i + chunkSize);
      const writes = chunk.map((job) => ({
        update: {
          name: `${this.resourceBasePath}/externalJobs/${job.jobId}`,
          fields: encodeFirestoreFields(job as unknown as Record<string, unknown>),
        },
      }));

      await this.requestJson(
        `${this.baseDocumentsUrl}:commit`,
        authToken,
        {
          method: 'POST',
          body: JSON.stringify({ writes }),
        },
        'externalJobs',
      );
      written += chunk.length;
    }

    return written;
  }

  async listJobSources(authToken: string): Promise<JobSourceConfigRecord[]> {
    try {
      const res = await this.requestJson<{ documents?: FirestoreRestDocument[] }>(
        `${this.baseDocumentsUrl}/jobSources?pageSize=20`,
        authToken,
        {},
        'jobSources',
      );
      return (res.documents ?? []).map((doc) =>
        decodeFirestoreDocument<JobSourceConfigRecord>(doc),
      );
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return [];
      throw err;
    }
  }

  async upsertJobSource(
    authToken: string,
    source: JobSourceConfigRecord,
  ): Promise<void> {
    const url = `${this.baseDocumentsUrl}/jobSources/${encodeURIComponent(
      source.sourceId,
    )}`;
    await this.requestJson(
      url,
      authToken,
      {
        method: 'PATCH',
        body: JSON.stringify({
          fields: encodeFirestoreFields(source as unknown as Record<string, unknown>),
        }),
      },
      'jobSources',
    );
  }

  async listRecentSyncLogs(
    authToken: string,
    limitCount = 20,
  ): Promise<JobSyncLogRecord[]> {
    try {
      const res = await this.requestJson<{ documents?: FirestoreRestDocument[] }>(
        `${this.baseDocumentsUrl}/jobSyncLogs?pageSize=50`,
        authToken,
        {},
        'jobSyncLogs',
      );
      return (res.documents ?? [])
        .map((doc) => decodeFirestoreDocument<JobSyncLogRecord>(doc))
        .sort((a, b) => (b.startedAtMs ?? 0) - (a.startedAtMs ?? 0))
        .slice(0, limitCount);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return [];
      throw err;
    }
  }

  async createSyncLog(
    authToken: string,
    log: JobSyncLogRecord,
  ): Promise<void> {
    const url = `${this.baseDocumentsUrl}/jobSyncLogs/${encodeURIComponent(log.syncId)}`;
    await this.requestJson(
      url,
      authToken,
      {
        method: 'PATCH',
        body: JSON.stringify({
          fields: encodeFirestoreFields(log as unknown as Record<string, unknown>),
        }),
      },
      'jobSyncLogs',
    );
  }

  async getStudentJobPreferences(
    authToken: string,
    uid: string,
  ): Promise<StudentJobPreferencesRecord | null> {
    const url = `${this.baseDocumentsUrl}/users/${encodeURIComponent(
      uid,
    )}/jobPreferences/default`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      return decodeFirestoreDocument<StudentJobPreferencesRecord>(doc);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 403) return null;
      throw err;
    }
  }

  async getLatestResumeAnalysis(
    authToken: string,
    uid: string,
  ): Promise<ResumeAnalysisRecord | null> {
    try {
      const res = await this.requestJson<{ documents?: FirestoreRestDocument[] }>(
        `${this.baseDocumentsUrl}/users/${encodeURIComponent(
          uid,
        )}/resumeAnalyses?pageSize=100`,
        authToken,
      );
      const docs = res.documents ?? [];
      if (docs.length === 0) return null;
      const sorted = [...docs].sort((a, b) => {
        const tsA =
          a.fields?.createdAt && 'timestampValue' in a.fields.createdAt
            ? a.fields.createdAt.timestampValue
            : a.createTime;
        const tsB =
          b.fields?.createdAt && 'timestampValue' in b.fields.createdAt
            ? b.fields.createdAt.timestampValue
            : b.createTime;
        const tA = tsA ? Date.parse(tsA) : 0;
        const tB = tsB ? Date.parse(tsB) : 0;
        return tB - tA;
      });
      return decodeFirestoreDocument<ResumeAnalysisRecord>(sorted[0]);
    } catch {
      return null;
    }
  }

  async listPublishedRecruiterJobs(
    authToken: string,
    limitCount = 100,
  ): Promise<JobPostingRecord[]> {
    try {
      const url = `${this.baseDocumentsUrl}:runQuery`;
      const body = {
        structuredQuery: {
          from: [{ collectionId: 'jobs' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
          limit: limitCount,
        },
      };
      const rows = await this.requestJson<Array<{ document?: FirestoreRestDocument }>>(
        url,
        authToken,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      );
      const nowMs = Date.now();
      const jobs: JobPostingRecord[] = [];
      for (const row of rows) {
        if (!row.document) continue;
        const raw = decodeFirestoreDocument<Record<string, unknown>>(row.document);
        const deadlineMs =
          typeof raw.applicationDeadline === 'number' ? raw.applicationDeadline : null;
        if (deadlineMs !== null && deadlineMs <= nowMs) continue;
        jobs.push(raw as unknown as JobPostingRecord);
      }
      return jobs;
    } catch {
      return [];
    }
  }

  async tryGetCronServiceAccessToken(): Promise<{
    token: string | null;
    reason: string;
  }> {
    const hasExplicitServiceCredentials = Boolean(
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
        process.env.FIREBASE_ADMIN_IMPERSONATE_SA?.trim() ||
        process.env.ALLOW_RUNTIME_ADC_JOB_SYNC?.trim() === 'true',
    );
    if (!hasExplicitServiceCredentials) {
      return {
        token: null,
        reason:
          'Unattended cron sync requires GOOGLE_APPLICATION_CREDENTIALS (with roles/datastore.user), keyless FIREBASE_ADMIN_IMPERSONATE_SA (with roles/iam.serviceAccountTokenCreator), or ALLOW_RUNTIME_ADC_JOB_SYNC=true. Manual admin sync remains operational via Firebase ID token.',
      };
    }

    try {
      const { resolveFirebaseAdminCredential } = await import(
        '../firebase/adminCredential.ts'
      );
      const { credential, mode, targetServiceAccount } =
        resolveFirebaseAdminCredential();
      const accessTokenObj = await credential.getAccessToken();
      if (!accessTokenObj?.access_token) {
        return {
          token: null,
          reason: 'Credential provider returned an empty access token.',
        };
      }
      return {
        token: accessTokenObj.access_token,
        reason:
          mode === 'service_account_impersonation' && targetServiceAccount
            ? `Keyless impersonation token acquired for ${targetServiceAccount}.`
            : 'ADC token acquired.',
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      return {
        token: null,
        reason: detail.includes('impersonation failed')
          ? detail
          : 'Unattended cron sync requires GCP Application Default Credentials (with roles/datastore.user) or keyless impersonation via FIREBASE_ADMIN_IMPERSONATE_SA (with roles/iam.serviceAccountTokenCreator). Manual admin sync remains operational via Firebase ID token.',
      };
    }
  }

  // -------------------------------------------------------------------------
  // Stage 3.5: Applications, Private PDF Resumes & Deduplicated Notifications
  // -------------------------------------------------------------------------

  async getJobRawById(
    authToken: string,
    jobId: string,
  ): Promise<(Record<string, unknown> & { jobId: string }) | null> {
    const url = `${this.baseDocumentsUrl}/jobs/${encodeURIComponent(jobId)}`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      const decoded = decodeFirestoreDocument<Record<string, unknown>>(doc);
      return {
        ...decoded,
        jobId: typeof decoded.jobId === 'string' && decoded.jobId ? decoded.jobId : jobId,
      };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async getResumeAnalysisById(
    authToken: string,
    uid: string,
    analysisId: string,
  ): Promise<ResumeAnalysisRecord | null> {
    const url = `${this.baseDocumentsUrl}/users/${encodeURIComponent(
      uid,
    )}/resumeAnalyses/${encodeURIComponent(analysisId)}`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      return decodeFirestoreDocument<ResumeAnalysisRecord>(doc);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 403) return null;
      throw err;
    }
  }

  private mapRestDocToJobApplication(doc: FirestoreRestDocument): JobApplicationRecord {
    const decoded = decodeFirestoreDocument<Record<string, unknown>>(doc);
    const docId = doc.name?.split('/').pop() ?? '';
    return {
      applicationId:
        typeof decoded.applicationId === 'string' && decoded.applicationId
          ? decoded.applicationId
          : docId,
      jobId: String(decoded.jobId ?? ''),
      recruiterId: String(decoded.recruiterId ?? ''),
      studentId: String(decoded.studentId ?? ''),
      jobTitle: String(decoded.jobTitle ?? ''),
      companyName: String(decoded.companyName ?? ''),
      location: String(decoded.location ?? ''),
      employmentType: decoded.employmentType as JobApplicationRecord['employmentType'],
      workplaceType: decoded.workplaceType as JobApplicationRecord['workplaceType'],
      applicationDeadlineMs:
        typeof decoded.applicationDeadline === 'number' ? decoded.applicationDeadline : null,
      applicantDetails: decoded.applicantDetails as JobApplicationRecord['applicantDetails'],
      resumeReference: decoded.resumeReference as JobApplicationRecord['resumeReference'],
      coverLetter: String(decoded.coverLetter ?? ''),
      compatibilityScore:
        typeof decoded.compatibilityScore === 'number' ? decoded.compatibilityScore : null,
      eligibilitySummary:
        decoded.eligibilitySummary as JobApplicationRecord['eligibilitySummary'],
      status: decoded.status as ApplicationStatus,
      recruiterNotes: String(decoded.recruiterNotes ?? ''),
      statusHistory: Array.isArray(decoded.statusHistory)
        ? (decoded.statusHistory as ApplicationStatusHistoryEntry[])
        : [],
      submittedAtMs:
        typeof decoded.submittedAt === 'number' ? decoded.submittedAt : null,
      updatedAtMs:
        typeof decoded.updatedAt === 'number' ? decoded.updatedAt : null,
    };
  }

  async getApplicationById(
    authToken: string,
    applicationId: string,
  ): Promise<JobApplicationRecord | null> {
    const url = `${this.baseDocumentsUrl}/applications/${encodeURIComponent(applicationId)}`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      return this.mapRestDocToJobApplication(doc);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async createInternalApplication(
    authToken: string,
    payload: {
      record: Omit<JobApplicationRecord, 'submittedAtMs' | 'updatedAtMs'>;
      privateResume?: {
        fileName: string;
        sizeBytes: number;
        contentBase64: string;
      } | null;
      notifications: AppNotificationRecord[];
    },
  ): Promise<JobApplicationRecord> {
    const { record, privateResume, notifications } = payload;
    const deadlineDate =
      typeof record.applicationDeadlineMs === 'number'
        ? new Date(record.applicationDeadlineMs)
        : null;

    const appFields = encodeFirestoreFields({
      applicationId: record.applicationId,
      jobId: record.jobId,
      recruiterId: record.recruiterId,
      studentId: record.studentId,
      jobTitle: record.jobTitle,
      companyName: record.companyName,
      location: record.location,
      employmentType: record.employmentType,
      workplaceType: record.workplaceType,
      applicationDeadline: deadlineDate,
      applicantDetails: record.applicantDetails,
      resumeReference: record.resumeReference,
      coverLetter: record.coverLetter,
      compatibilityScore: record.compatibilityScore,
      eligibilitySummary: record.eligibilitySummary,
      status: record.status,
      recruiterNotes: record.recruiterNotes,
      statusHistory: record.statusHistory,
    });

    await this.requestJson(`${this.baseDocumentsUrl}:commit`, authToken, {
      method: 'POST',
      body: JSON.stringify({
        writes: [
          {
            currentDocument: { exists: false },
            update: {
              name: `${this.resourceBasePath}/applications/${record.applicationId}`,
              fields: appFields,
            },
            updateTransforms: [
              { fieldPath: 'submittedAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    });

    if (privateResume) {
      const resumeFields = encodeFirestoreFields({
        applicationId: record.applicationId,
        studentId: record.studentId,
        recruiterId: record.recruiterId,
        fileName: privateResume.fileName,
        mimeType: 'application/pdf',
        sizeBytes: privateResume.sizeBytes,
        contentBase64: privateResume.contentBase64,
      });

      await this.requestJson(`${this.baseDocumentsUrl}:commit`, authToken, {
        method: 'POST',
        body: JSON.stringify({
          writes: [
            {
              currentDocument: { exists: false },
              update: {
                name: `${this.resourceBasePath}/applications/${record.applicationId}/private/resume`,
                fields: resumeFields,
              },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });
    }

    for (const notification of notifications) {
      await this.createNotificationIfAbsent(authToken, notification);
    }

    const created = await this.getApplicationById(authToken, record.applicationId);
    return (
      created ?? {
        ...record,
        submittedAtMs: Date.now(),
        updatedAtMs: Date.now(),
      }
    );
  }

  async listStudentApplications(
    authToken: string,
    studentId: string,
  ): Promise<JobApplicationRecord[]> {
    const rows = await this.requestJson<Array<{ document?: FirestoreRestDocument }>>(
      `${this.baseDocumentsUrl}:runQuery`,
      authToken,
      {
        method: 'POST',
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'applications' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'studentId' },
                op: 'EQUAL',
                value: { stringValue: studentId },
              },
            },
            limit: 200,
          },
        }),
      },
    );

    const out: JobApplicationRecord[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      out.push(this.mapRestDocToJobApplication(row.document));
    }
    return out.sort((a, b) => (b.submittedAtMs ?? 0) - (a.submittedAtMs ?? 0));
  }

  async listRecruiterApplications(
    authToken: string,
    recruiterId: string,
  ): Promise<JobApplicationRecord[]> {
    const rows = await this.requestJson<Array<{ document?: FirestoreRestDocument }>>(
      `${this.baseDocumentsUrl}:runQuery`,
      authToken,
      {
        method: 'POST',
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'applications' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'recruiterId' },
                op: 'EQUAL',
                value: { stringValue: recruiterId },
              },
            },
            limit: 300,
          },
        }),
      },
    );

    const out: JobApplicationRecord[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      out.push(this.mapRestDocToJobApplication(row.document));
    }
    return out.sort((a, b) => (b.submittedAtMs ?? 0) - (a.submittedAtMs ?? 0));
  }

  async updateApplicationStatus(
    authToken: string,
    params: {
      applicationId: string;
      status: ApplicationStatus;
      statusHistory: ApplicationStatusHistoryEntry[];
      recruiterNotes?: string;
      includeRecruiterNotes: boolean;
      notification?: AppNotificationRecord | null;
    },
  ): Promise<JobApplicationRecord | null> {
    const fieldPaths = params.includeRecruiterNotes
      ? ['status', 'recruiterNotes', 'statusHistory']
      : ['status', 'statusHistory'];

    const patchPayload: Record<string, unknown> = {
      status: params.status,
      statusHistory: params.statusHistory,
    };
    if (params.includeRecruiterNotes) {
      patchPayload.recruiterNotes = params.recruiterNotes ?? '';
    }

    await this.requestJson(`${this.baseDocumentsUrl}:commit`, authToken, {
      method: 'POST',
      body: JSON.stringify({
        writes: [
          {
            currentDocument: { exists: true },
            updateMask: { fieldPaths },
            update: {
              name: `${this.resourceBasePath}/applications/${params.applicationId}`,
              fields: encodeFirestoreFields(patchPayload),
            },
            updateTransforms: [
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    });

    if (params.notification) {
      await this.createNotificationIfAbsent(authToken, params.notification);
    }

    return this.getApplicationById(authToken, params.applicationId);
  }

  async getPrivateApplicationResume(
    authToken: string,
    applicationId: string,
  ): Promise<PrivateApplicationResumeDoc | null> {
    const url = `${this.baseDocumentsUrl}/applications/${encodeURIComponent(
      applicationId,
    )}/private/resume`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      const decoded = decodeFirestoreDocument<Record<string, unknown>>(doc);
      return {
        applicationId: String(decoded.applicationId ?? applicationId),
        studentId: String(decoded.studentId ?? ''),
        recruiterId: String(decoded.recruiterId ?? ''),
        fileName: String(decoded.fileName ?? 'resume.pdf'),
        mimeType: 'application/pdf',
        sizeBytes: typeof decoded.sizeBytes === 'number' ? decoded.sizeBytes : 0,
        contentBase64: String(decoded.contentBase64 ?? ''),
        createdAtMs: typeof decoded.createdAt === 'number' ? decoded.createdAt : Date.now(),
      };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async createNotificationIfAbsent(
    authToken: string,
    notification: AppNotificationRecord,
  ): Promise<void> {
    try {
      await this.requestJson(`${this.baseDocumentsUrl}:commit`, authToken, {
        method: 'POST',
        body: JSON.stringify({
          writes: [
            {
              currentDocument: { exists: false },
              update: {
                name: `${this.resourceBasePath}/users/${notification.recipientUid}/notifications/${notification.notificationId}`,
                fields: encodeFirestoreFields(
                  notification as unknown as Record<string, unknown>,
                ),
              },
            },
          ],
        }),
      });
    } catch (err) {
      // Idempotent deduplication: ignore ALREADY_EXISTS / FAILED_PRECONDITION conflicts
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 409 || status === 400) {
        return;
      }
      // Best-effort secondary alert should not crash primary application transaction if rule/quota transient
      console.warn(
        `[notifications] Skipped persisted notification ${notification.notificationId} (${err instanceof Error ? err.message : 'unknown'})`,
      );
    }
  }

  async listUserNotifications(
    authToken: string,
    uid: string,
    limitCount = 40,
  ): Promise<AppNotificationRecord[]> {
    const url = `${this.baseDocumentsUrl}/users/${encodeURIComponent(uid)}:runQuery`;
    const rows = await this.requestJson<Array<{ document?: FirestoreRestDocument }>>(
      url,
      authToken,
      {
        method: 'POST',
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'notifications' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'recipientUid' },
                op: 'EQUAL',
                value: { stringValue: uid },
              },
            },
            limit: limitCount,
          },
        }),
      },
    );

    const out: AppNotificationRecord[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      const decoded = decodeFirestoreDocument<AppNotificationRecord>(row.document);
      out.push(decoded);
    }
    return out.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  }

  async markUserNotificationRead(
    authToken: string,
    uid: string,
    notificationId: string,
  ): Promise<void> {
    const nowMs = Date.now();
    await this.requestJson(`${this.baseDocumentsUrl}:commit`, authToken, {
      method: 'POST',
      body: JSON.stringify({
        writes: [
          {
            currentDocument: { exists: true },
            updateMask: { fieldPaths: ['read', 'readAtMs'] },
            update: {
              name: `${this.resourceBasePath}/users/${uid}/notifications/${notificationId}`,
              fields: encodeFirestoreFields({ read: true, readAtMs: nowMs }),
            },
          },
        ],
      }),
    });
  }

  async getUniversalStudentProfile(
    authToken: string,
    uid: string,
  ): Promise<UniversalStudentProfileRecord | null> {
    const url = `${this.baseDocumentsUrl}/users/${encodeURIComponent(
      uid,
    )}/universalProfile/default`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      return decodeFirestoreDocument<UniversalStudentProfileRecord>(doc);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async getPlacementCoordinatorRecord(
    authToken: string,
    uid: string,
  ): Promise<PlacementCoordinatorRecord | null> {
    const url = `${this.baseDocumentsUrl}/placementCoordinators/${encodeURIComponent(
      uid,
    )}`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      return decodeFirestoreDocument<PlacementCoordinatorRecord>(doc);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 403) return null;
      throw err;
    }
  }

  async listPlacementCoordinators(
    authToken: string,
  ): Promise<PlacementCoordinatorRecord[]> {
    const rows = await this.requestJson<Array<{ document?: FirestoreRestDocument }>>(
      `${this.baseDocumentsUrl}:runQuery`,
      authToken,
      {
        method: 'POST',
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'placementCoordinators' }],
            limit: 100,
          },
        }),
      },
    );

    const out: PlacementCoordinatorRecord[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      out.push(decodeFirestoreDocument<PlacementCoordinatorRecord>(row.document));
    }
    return out.sort((a, b) => (b.grantedAtMs ?? 0) - (a.grantedAtMs ?? 0));
  }

  async upsertPlacementCoordinator(
    authToken: string,
    record: PlacementCoordinatorRecord,
  ): Promise<void> {
    await this.requestJson(`${this.baseDocumentsUrl}:commit`, authToken, {
      method: 'POST',
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${this.resourceBasePath}/placementCoordinators/${record.uid}`,
              fields: encodeFirestoreFields(
                record as unknown as Record<string, unknown>,
              ),
            },
          },
        ],
      }),
    });
  }

  async deletePlacementCoordinator(
    authToken: string,
    coordinatorUid: string,
  ): Promise<void> {
    const url = `${this.baseDocumentsUrl}/placementCoordinators/${encodeURIComponent(
      coordinatorUid,
    )}`;
    await this.requestJson(url, authToken, {
      method: 'DELETE',
    });
  }

  async listCampusDrives(
    authToken: string,
    options: {
      activeOnly?: boolean;
      coordinatorUid?: string;
      limitCount?: number;
    } = {},
  ): Promise<CampusPlacementDriveRecord[]> {
    const filters: Array<Record<string, unknown>> = [];
    if (options.activeOnly) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'active' },
        },
      });
    }
    if (options.coordinatorUid) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: 'coordinatorUid' },
          op: 'EQUAL',
          value: { stringValue: options.coordinatorUid },
        },
      });
    }

    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId: 'campusDrives' }],
      limit: options.limitCount ?? 100,
    };

    if (filters.length === 1) {
      structuredQuery.where = filters[0];
    } else if (filters.length > 1) {
      structuredQuery.where = {
        compositeFilter: {
          op: 'AND',
          filters,
        },
      };
    }

    const rows = await this.requestJson<Array<{ document?: FirestoreRestDocument }>>(
      `${this.baseDocumentsUrl}:runQuery`,
      authToken,
      {
        method: 'POST',
        body: JSON.stringify({ structuredQuery }),
      },
    );

    const out: CampusPlacementDriveRecord[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      out.push(decodeFirestoreDocument<CampusPlacementDriveRecord>(row.document));
    }
    return out.sort(
      (a, b) => (a.registrationDeadlineMs ?? 0) - (b.registrationDeadlineMs ?? 0),
    );
  }

  async getCampusDriveById(
    authToken: string,
    driveId: string,
  ): Promise<CampusPlacementDriveRecord | null> {
    const url = `${this.baseDocumentsUrl}/campusDrives/${encodeURIComponent(
      driveId,
    )}`;
    try {
      const doc = await this.requestJson<FirestoreRestDocument>(url, authToken);
      return decodeFirestoreDocument<CampusPlacementDriveRecord>(doc);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async upsertCampusDrive(
    authToken: string,
    drive: CampusPlacementDriveRecord,
    isCreate: boolean,
  ): Promise<CampusPlacementDriveRecord> {
    await this.requestJson(`${this.baseDocumentsUrl}:commit`, authToken, {
      method: 'POST',
      body: JSON.stringify({
        writes: [
          {
            currentDocument: { exists: !isCreate },
            update: {
              name: `${this.resourceBasePath}/campusDrives/${drive.driveId}`,
              fields: encodeFirestoreFields(
                drive as unknown as Record<string, unknown>,
              ),
            },
          },
        ],
      }),
    });
    return drive;
  }
}

export const defaultFirestoreRestStore = new FirestoreRestStore();
