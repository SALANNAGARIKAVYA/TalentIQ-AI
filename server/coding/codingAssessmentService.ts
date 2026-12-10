import crypto from 'node:crypto';
import { CURATED_CODING_PROBLEMS_PUBLIC } from '../../src/data/codingProblemsPublic.ts';
import {
  type CodingAssessmentStartRequest,
  type CodingDifficulty,
  type CodingProblemIssueInput,
  type CodingProblemPublic,
  type CodingProblemSecret,
  CodingProblemSecretSchema,
  type CodingSubmitResponse,
} from '../../src/schemas/codingSchema.ts';
import type { CodingProblemIssueRecord } from '../../src/types/index.ts';
import {
  decodeFirestoreDocument,
  encodeFirestoreFields,
} from '../jobs/firestoreRestStore.ts';
import { CURATED_CODING_PROBLEM_SECRETS } from './codingProblemSecrets.ts';

const DEFAULT_PROJECT_ID = 'talentiq-ai-9837e';

function getCodingSealKey(): Buffer {
  const secretSource =
    process.env.CODING_SEAL_SECRET ||
    process.env.ASSESSMENT_SEAL_SECRET ||
    process.env.GEMINI_API_KEY ||
    process.env.SESSION_SECRET ||
    `${process.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID}:talentiq-coding-seal-v1`;

  return crypto
    .createHmac('sha256', secretSource)
    .update('talentiq-coding-platform-seal-v1')
    .digest();
}

export class CodingSealIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CodingSealIntegrityError';
  }
}

export function sealCodingProblemSecret(secret: CodingProblemSecret): string {
  const key = getCodingSealKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`coding-problem-secret|${secret.problemId}`, 'utf8'));

  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify({ v: 1, secret }), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    'cpv1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function unsealCodingProblemSecret(
  problemId: string,
  token: string,
): CodingProblemSecret {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'cpv1') {
    throw new CodingSealIntegrityError('Invalid sealed coding problem secret format.');
  }

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getCodingSealKey(), iv);
    decipher.setAAD(Buffer.from(`coding-problem-secret|${problemId}`, 'utf8'));
    decipher.setAuthTag(tag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(plaintext) as { v?: number; secret?: unknown };
    const checked = CodingProblemSecretSchema.safeParse(parsed.secret);
    if (!checked.success || checked.data.problemId !== problemId) {
      throw new CodingSealIntegrityError('Coding problem secret ownership mismatch.');
    }
    return checked.data;
  } catch (err) {
    if (err instanceof CodingSealIntegrityError) throw err;
    throw new CodingSealIntegrityError(
      'Unable to decrypt coding problem test suite. Seal verification failed.',
    );
  }
}

export interface SealedCodingExamContext {
  uid: string;
  assessmentId: string;
  startedAtMs: number;
  deadlineAtMs: number;
  problemIds: string[];
}

export function sealCodingExamKey(ctx: SealedCodingExamContext): string {
  const key = getCodingSealKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const aad = Buffer.from(
    [ctx.uid, ctx.assessmentId, String(ctx.startedAtMs), String(ctx.deadlineAtMs)].join(
      '|',
    ),
    'utf8',
  );
  cipher.setAAD(aad);

  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify({ v: 1, ...ctx }), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    'cev1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function unsealCodingExamKey(
  token: string,
  expected: {
    uid: string;
    assessmentId: string;
    startedAtMs: number;
    deadlineAtMs: number;
  },
): SealedCodingExamContext {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'cev1') {
    throw new CodingSealIntegrityError('Invalid sealed exam session format.');
  }
  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getCodingSealKey(), iv);
    const aad = Buffer.from(
      [
        expected.uid,
        expected.assessmentId,
        String(expected.startedAtMs),
        String(expected.deadlineAtMs),
      ].join('|'),
      'utf8',
    );
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(plaintext) as Partial<SealedCodingExamContext> & {
      v?: number;
    };
    if (
      parsed.v !== 1 ||
      parsed.uid !== expected.uid ||
      parsed.assessmentId !== expected.assessmentId ||
      !Array.isArray(parsed.problemIds)
    ) {
      throw new CodingSealIntegrityError('Sealed exam ownership mismatch.');
    }
    return {
      uid: parsed.uid,
      assessmentId: parsed.assessmentId,
      startedAtMs: Number(parsed.startedAtMs),
      deadlineAtMs: Number(parsed.deadlineAtMs),
      problemIds: parsed.problemIds.map(String),
    };
  } catch (err) {
    if (err instanceof CodingSealIntegrityError) throw err;
    throw new CodingSealIntegrityError('Sealed coding exam session failed verification.');
  }
}

// ---------------------------------------------------------------------------
// In-Memory Server Stores: Active Exams, Ephemeral Generated Challenges, Rate Limit, Idempotency
// ---------------------------------------------------------------------------

interface ActiveExamGuardEntry {
  assessmentId: string;
  uid: string;
  deadlineAtMs: number;
  problemIds: Set<string>;
  closed: boolean;
}

const activeExamsByUid = new Map<string, Map<string, ActiveExamGuardEntry>>();

export function registerActiveCodingExam(entry: {
  uid: string;
  assessmentId: string;
  deadlineAtMs: number;
  problemIds: string[];
}) {
  let userMap = activeExamsByUid.get(entry.uid);
  if (!userMap) {
    userMap = new Map();
    activeExamsByUid.set(entry.uid, userMap);
  }
  userMap.set(entry.assessmentId, {
    assessmentId: entry.assessmentId,
    uid: entry.uid,
    deadlineAtMs: entry.deadlineAtMs,
    problemIds: new Set(entry.problemIds),
    closed: false,
  });
}

export function closeActiveCodingExam(uid: string, assessmentId: string) {
  const userMap = activeExamsByUid.get(uid);
  const existing = userMap?.get(assessmentId);
  if (existing) {
    existing.closed = true;
  }
}

export function isProblemLockedByActiveExam(params: {
  uid: string;
  problemId: string;
  assessmentId?: string | null;
  nowMs?: number;
}): boolean {
  const now = params.nowMs ?? Date.now();
  const userMap = activeExamsByUid.get(params.uid);
  if (!userMap) return false;

  if (params.assessmentId) {
    const specific = userMap.get(params.assessmentId);
    if (specific && !specific.closed && now <= specific.deadlineAtMs) {
      return specific.problemIds.has(params.problemId);
    }
  }

  for (const exam of userMap.values()) {
    if (!exam.closed && now <= exam.deadlineAtMs && exam.problemIds.has(params.problemId)) {
      return true;
    }
  }
  return false;
}

export function getActiveExamDeadlineError(params: {
  uid: string;
  assessmentId: string;
  nowMs?: number;
}): { expired: boolean; deadlineAtMs?: number } {
  const userMap = activeExamsByUid.get(params.uid);
  const entry = userMap?.get(params.assessmentId);
  if (!entry) return { expired: false };
  const now = params.nowMs ?? Date.now();
  // Allow 10-second grace for network transit
  if (now > entry.deadlineAtMs + 10_000) {
    entry.closed = true;
    return { expired: true, deadlineAtMs: entry.deadlineAtMs };
  }
  return { expired: false, deadlineAtMs: entry.deadlineAtMs };
}

interface StoredProblemBundle {
  publicProblem: CodingProblemPublic;
  secretProblem: CodingProblemSecret;
  sealedSecretToken: string;
  ownerUid?: string;
}

const serverDynamicProblems = new Map<string, StoredProblemBundle>();

export function registerServerDynamicProblem(
  publicProblem: CodingProblemPublic,
  secretProblem: CodingProblemSecret,
  ownerUid?: string,
) {
  const sealedSecretToken = sealCodingProblemSecret(secretProblem);
  serverDynamicProblems.set(publicProblem.problemId, {
    publicProblem: { ...publicProblem, isCustomAdminProblem: true },
    secretProblem,
    sealedSecretToken,
    ownerUid,
  });
  return sealedSecretToken;
}

const submitIdempotencyCache = new Map<
  string,
  { response: CodingSubmitResponse; expiresAtMs: number }
>();

export function getIdempotentSubmitResult(
  uid: string,
  idempotencyKey?: string,
): CodingSubmitResponse | null {
  if (!idempotencyKey) return null;
  const key = `${uid}::${idempotencyKey}`;
  const entry = submitIdempotencyCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAtMs) {
    submitIdempotencyCache.delete(key);
    return null;
  }
  return { ...entry.response, deduplicated: true };
}

export function storeIdempotentSubmitResult(
  uid: string,
  idempotencyKey: string | undefined,
  response: CodingSubmitResponse,
) {
  if (!idempotencyKey) return;
  const key = `${uid}::${idempotencyKey}`;
  submitIdempotencyCache.set(key, {
    response,
    expiresAtMs: Date.now() + 10 * 60_000,
  });
  if (submitIdempotencyCache.size > 500) {
    const now = Date.now();
    for (const [k, v] of submitIdempotencyCache.entries()) {
      if (now > v.expiresAtMs) submitIdempotencyCache.delete(k);
    }
  }
}

const executionRateWindow = new Map<string, number[]>();

export function checkCodingExecutionRateLimit(
  uid: string,
  action: 'run' | 'submit',
  maxPerMinute: number,
): { allowed: boolean; retryAfterSec: number } {
  const key = `${uid}:${action}`;
  const now = Date.now();
  const windowMs = 60_000;
  const timestamps = (executionRateWindow.get(key) ?? []).filter(
    (t) => now - t < windowMs,
  );
  if (timestamps.length >= maxPerMinute) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    executionRateWindow.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  executionRateWindow.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

export function resetCodingRuntimeCachesForTests() {
  activeExamsByUid.clear();
  submitIdempotencyCache.clear();
  executionRateWindow.clear();
}

// ---------------------------------------------------------------------------
// Firestore REST Helpers for Admin Coding Problems & Student Issue Reports
// ---------------------------------------------------------------------------

function loadProjectDbConfig(): { baseUrl: string; resourceBasePath: string } {
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  const databaseId =
    process.env.VITE_FIREBASE_DATABASE_ID ||
    process.env.FIRESTORE_DATABASE_ID ||
    'ai-studio-talentiqai-1b281cae-34d8-402d-a86c-25eebae0b3af';
  return {
    baseUrl: `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId,
    )}/databases/${encodeURIComponent(databaseId)}/documents`,
    resourceBasePath: `projects/${projectId}/databases/${databaseId}/documents`,
  };
}

export async function listFirestoreCodingProblems(
  authToken: string,
): Promise<Array<CodingProblemPublic & { sealedSecretToken?: string | null }>> {
  const { baseUrl } = loadProjectDbConfig();
  try {
    const resp = await fetch(`${baseUrl}/codingProblems?pageSize=200`, {
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { documents?: Array<{ fields?: Record<string, unknown> }> };
    return (data.documents ?? []).map((doc) =>
      decodeFirestoreDocument<CodingProblemPublic & { sealedSecretToken?: string | null }>(
        doc as never,
      ),
    );
  } catch {
    return [];
  }
}

export async function getFirestoreCodingProblemById(
  authToken: string,
  problemId: string,
): Promise<(CodingProblemPublic & { sealedSecretToken?: string | null }) | null> {
  const { baseUrl } = loadProjectDbConfig();
  try {
    const resp = await fetch(
      `${baseUrl}/codingProblems/${encodeURIComponent(problemId)}`,
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!resp.ok) return null;
    const doc = await resp.json();
    return decodeFirestoreDocument<
      CodingProblemPublic & { sealedSecretToken?: string | null }
    >(doc as never);
  } catch {
    return null;
  }
}

export async function upsertFirestoreAdminCodingProblem(params: {
  authToken: string;
  publicProblem: CodingProblemPublic;
  secretProblem: CodingProblemSecret;
}): Promise<void> {
  const { baseUrl, resourceBasePath } = loadProjectDbConfig();
  const sealedSecretToken = sealCodingProblemSecret(params.secretProblem);
  const publicPayload = {
    ...params.publicProblem,
    isCustomAdminProblem: true,
    sealedSecretToken,
  };
  const secretPayload = {
    ...params.secretProblem,
    updatedAtMs: Date.now(),
  };

  const commitResp = await fetch(`${baseUrl}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${resourceBasePath}/codingProblems/${params.publicProblem.problemId}`,
            fields: encodeFirestoreFields(
              publicPayload as unknown as Record<string, unknown>,
            ),
          },
        },
        {
          update: {
            name: `${resourceBasePath}/codingProblems/${params.publicProblem.problemId}/private/secret`,
            fields: encodeFirestoreFields(
              secretPayload as unknown as Record<string, unknown>,
            ),
          },
        },
      ],
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!commitResp.ok) {
    const errText = await commitResp.text().catch(() => '');
    throw new Error(
      `Failed saving admin coding problem to Firestore (${commitResp.status}): ${errText.slice(0, 200)}`,
    );
  }

  registerServerDynamicProblem(params.publicProblem, params.secretProblem);
}

export async function listFirestoreProblemIssues(
  authToken: string,
): Promise<CodingProblemIssueRecord[]> {
  const { baseUrl } = loadProjectDbConfig();
  const resp = await fetch(`${baseUrl}/codingProblemIssues?pageSize=200`, {
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) {
    throw new Error(`Failed loading reported problem issues (HTTP ${resp.status}).`);
  }
  const data = (await resp.json()) as { documents?: Array<{ fields?: Record<string, unknown> }> };
  return (data.documents ?? [])
    .map((doc) => decodeFirestoreDocument<CodingProblemIssueRecord>(doc as never))
    .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
}

export async function createFirestoreProblemIssue(params: {
  authToken: string;
  uid: string;
  email: string;
  input: CodingProblemIssueInput;
}): Promise<CodingProblemIssueRecord> {
  const { baseUrl } = loadProjectDbConfig();
  const now = Date.now();
  const issueId = `iss-${crypto.randomBytes(6).toString('hex')}`;
  const record: CodingProblemIssueRecord = {
    issueId,
    uid: params.uid,
    reporterEmail: params.email || 'student@talentiq.local',
    problemId: params.input.problemId,
    problemTitle: params.input.problemTitle,
    category: params.input.category,
    description: params.input.description,
    status: 'open',
    adminNotes: '',
    createdAtMs: now,
    updatedAtMs: now,
  };

  const resp = await fetch(
    `${baseUrl}/codingProblemIssues/${encodeURIComponent(issueId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${params.authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: encodeFirestoreFields(record as unknown as Record<string, unknown>),
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!resp.ok) {
    throw new Error(`Unable to submit problem issue report (HTTP ${resp.status}).`);
  }
  return record;
}

export async function updateFirestoreProblemIssueStatus(params: {
  authToken: string;
  issueId: string;
  status: 'open' | 'reviewed' | 'resolved';
  adminNotes: string;
}): Promise<void> {
  const { baseUrl, resourceBasePath } = loadProjectDbConfig();
  const resp = await fetch(`${baseUrl}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          currentDocument: { exists: true },
          updateMask: { fieldPaths: ['status', 'adminNotes', 'updatedAtMs'] },
          update: {
            name: `${resourceBasePath}/codingProblemIssues/${params.issueId}`,
            fields: encodeFirestoreFields({
              status: params.status,
              adminNotes: params.adminNotes.slice(0, 1000),
              updatedAtMs: Date.now(),
            }),
          },
        },
      ],
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!resp.ok) {
    throw new Error(`Unable to update issue status (HTTP ${resp.status}).`);
  }
}

export function stripProblemSecretsForStudent(
  problem: CodingProblemPublic & { sealedSecretToken?: string | null },
): CodingProblemPublic {
  const copy = { ...problem };
  delete copy.sealedSecretToken;
  return copy;
}

export async function resolveProblemForExecution(params: {
  problemId: string;
  authToken?: string;
}): Promise<{
  publicProblem: CodingProblemPublic;
  secretProblem: CodingProblemSecret;
} | null> {
  const curatedPublic = CURATED_CODING_PROBLEMS_PUBLIC.find(
    (p) => p.problemId === params.problemId,
  );
  const curatedSecret = CURATED_CODING_PROBLEM_SECRETS[params.problemId];
  if (curatedPublic && curatedSecret) {
    return { publicProblem: curatedPublic, secretProblem: curatedSecret };
  }

  const dynamic = serverDynamicProblems.get(params.problemId);
  if (dynamic) {
    return {
      publicProblem: dynamic.publicProblem,
      secretProblem: dynamic.secretProblem,
    };
  }

  if (params.authToken) {
    const fsDoc = await getFirestoreCodingProblemById(params.authToken, params.problemId);
    if (fsDoc && fsDoc.sealedSecretToken) {
      const secretProblem = unsealCodingProblemSecret(
        params.problemId,
        fsDoc.sealedSecretToken,
      );
      const publicProblem = stripProblemSecretsForStudent(fsDoc);
      serverDynamicProblems.set(params.problemId, {
        publicProblem,
        secretProblem,
        sealedSecretToken: fsDoc.sealedSecretToken,
      });
      return { publicProblem, secretProblem };
    }
  }

  return null;
}

export function selectProblemsForTimedAssessment(params: {
  request: CodingAssessmentStartRequest;
  availableProblems: CodingProblemPublic[];
}): {
  selectedProblems: CodingProblemPublic[];
  difficultyFilter: CodingDifficulty | 'Mixed';
} {
  let pool = params.availableProblems.filter((p) => p.isPublished !== false);
  if (params.request.difficulty) {
    const diffMatch = pool.filter((p) => p.difficulty === params.request.difficulty);
    if (diffMatch.length > 0) pool = diffMatch;
  }
  if (params.request.topics && params.request.topics.length > 0) {
    const topicSet = new Set(params.request.topics.map((t) => t.toLowerCase()));
    const topicMatch = pool.filter((p) =>
      p.topicTags.some((t) => topicSet.has(t.toLowerCase())),
    );
    if (topicMatch.length > 0) pool = topicMatch;
  }
  if (
    params.request.companyPreset &&
    params.request.companyPreset !== 'None' &&
    params.request.companyPreset !== 'Custom Company'
  ) {
    const companyTarget = params.request.companyPreset.toLowerCase();
    const companyMatch = pool.filter((p) =>
      p.companyTags.some((c) => c.toLowerCase() === companyTarget),
    );
    if (companyMatch.length >= params.request.problemCount) {
      pool = companyMatch;
    } else if (companyMatch.length > 0) {
      const others = pool.filter(
        (p) => !companyMatch.some((m) => m.problemId === p.problemId),
      );
      pool = [...companyMatch, ...others];
    }
  }

  // Deterministic pseudo-random shuffle seeded by timestamp while guaranteeing diversity
  const shuffled = [...pool].sort((a, b) => {
    const hA = crypto
      .createHash('md5')
      .update(`${Date.now()}:${a.problemId}`)
      .digest('hex');
    const hB = crypto
      .createHash('md5')
      .update(`${Date.now()}:${b.problemId}`)
      .digest('hex');
    return hA.localeCompare(hB);
  });

  const count = Math.min(params.request.problemCount, shuffled.length);
  return {
    selectedProblems: shuffled.slice(0, count),
    difficultyFilter: params.request.difficulty ?? 'Mixed',
  };
}
