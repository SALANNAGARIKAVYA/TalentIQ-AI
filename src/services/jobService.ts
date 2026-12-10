import { reload } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, firebaseConfigError } from '../firebase';
import {
  EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  isAllowedJobStatusTransition,
  JOB_CATEGORIES,
  JOB_FIELD_LIMITS,
  JOB_STATUSES,
  JobDraftSchema,
  JobPublishSchema,
  parseDeadlineEndOfDayMs,
  SALARY_CURRENCIES,
  SALARY_FREQUENCIES,
  WORKPLACE_TYPES,
} from '../schemas/jobSchema';
import {
  EducationLevel,
  EmploymentType,
  JobCategory,
  JobDashboardMetrics,
  JobFilterOptions,
  JobFormValues,
  JobPostingRecord,
  JobPrivateCompensationRecord,
  JobStatus,
  PublicPublishedJobDto,
  SalaryCurrency,
  SalaryFrequency,
  StudentJobFilterOptions,
  WorkplaceType,
} from '../types';
import { ClassifiedApiError } from '../utils/firebaseErrorClassifier';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { normalizeSkillName } from '../utils/skillCoverage';

const JOBS_COLLECTION = 'jobs';
const PRIVATE_SUBCOLLECTION = 'private';
const COMPENSATION_DOC_ID = 'compensation';
const MAX_RECRUITER_JOBS_QUERY = 200;
const MAX_STUDENT_JOBS_QUERY = 200;
const STUDENT_DEADLINE_SKEW_BUFFER_MS = 15_000;
const TOKEN_REFRESH_BUFFER_MS = 5 * 60_000;

function isTokenFresh(expirationTime: string | undefined): boolean {
  if (!expirationTime) return true;
  const expMs = Date.parse(expirationTime);
  if (!Number.isFinite(expMs)) return true;
  return expMs - Date.now() > TOKEN_REFRESH_BUFFER_MS;
}

function ensureDb() {
  if (!db) {
    throw new Error(
      firebaseConfigError ??
        'Cloud Firestore is not initialized. Check Firebase configuration.',
    );
  }
  return db;
}

async function ensureVerifiedTokenClaim(): Promise<string | null> {
  const currentUser = auth?.currentUser ?? null;
  if (!currentUser) {
    return null;
  }

  if (!currentUser.emailVerified && typeof reload === 'function') {
    try {
      await reload(currentUser);
    } catch {
      // Non-blocking fallback.
    }
  }

  if (!currentUser.emailVerified) {
    return null;
  }

  try {
    if (typeof currentUser.getIdTokenResult === 'function') {
      const tokenResult = await currentUser.getIdTokenResult();
      if (
        tokenResult.claims.email_verified === true &&
        isTokenFresh(tokenResult.expirationTime)
      ) {
        return typeof currentUser.getIdToken === 'function'
          ? await currentUser.getIdToken(false)
          : null;
      }
    }
    if (typeof currentUser.getIdToken === 'function') {
      return await currentUser.getIdToken(true);
    }
  } catch {
    // Non-blocking fallback.
  }

  return null;
}

function assertVerifiedRecruiterActor(uid: string): string {
  const cleanUid = uid.trim();
  if (!cleanUid) {
    throw new Error('Recruiter user ID is required.');
  }

  const currentUser = auth?.currentUser ?? null;
  if (currentUser) {
    if (currentUser.uid !== cleanUid) {
      throw new Error('Authenticated user mismatch for job operation.');
    }
    if (!currentUser.emailVerified) {
      throw new Error(
        'Verify your email address before creating or managing job postings.',
      );
    }
  }

  return cleanUid;
}

function coerceEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  return fallback;
}

function coerceStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function coerceIntArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is number => Number.isInteger(item));
}

function coerceNullableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  return null;
}

function coerceTimestamp(value: unknown): Timestamp | null {
  return value instanceof Timestamp ? value : null;
}

export function computeEffectiveJobStatus(
  status: JobStatus,
  applicationDeadline: Timestamp | null,
  nowMs: number = Date.now(),
): JobStatus {
  if (
    status === 'published' &&
    applicationDeadline &&
    applicationDeadline.toMillis() <= nowMs
  ) {
    return 'expired';
  }
  return status;
}

export function formatTimestampForDateInput(ts: Timestamp | null): string {
  if (!ts) return '';
  try {
    const d = ts.toDate();
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  } catch {
    return '';
  }
}

export function deadlineStringToTimestamp(dateStr: string): Timestamp | null {
  const clean = dateStr.trim();
  if (!clean) return null;
  const endOfDayMs = parseDeadlineEndOfDayMs(clean);
  if (endOfDayMs === null) return null;
  return Timestamp.fromMillis(endOfDayMs);
}

export function jobRecordToFormValues(job: JobPostingRecord): JobFormValues {
  const privateComp = job.privateCompensation;
  const salaryMin =
    !job.salaryVisible && privateComp ? privateComp.salaryMin : job.salaryMin;
  const salaryMax =
    !job.salaryVisible && privateComp ? privateComp.salaryMax : job.salaryMax;
  const stipend =
    !job.salaryVisible && privateComp ? privateComp.stipend : job.stipend;

  return {
    companyName: job.companyName,
    title: job.title,
    department: job.department,
    category: job.category,
    employmentType: job.employmentType,
    workplaceType: job.workplaceType,
    location: job.location,
    vacancies: job.vacancies,
    education: job.education,
    eligibleDegrees: [...job.eligibleDegrees],
    graduationYears: [...job.graduationYears],
    experienceMin: job.experienceMin,
    experienceMax: job.experienceMax,
    requiredSkills: [...job.requiredSkills],
    preferredSkills: [...job.preferredSkills],
    softSkills: [...job.softSkills],
    certifications: [...job.certifications],
    salaryMin,
    salaryMax,
    stipend,
    currency:
      !job.salaryVisible && privateComp ? privateComp.currency : job.currency,
    salaryFrequency:
      !job.salaryVisible && privateComp
        ? privateComp.salaryFrequency
        : job.salaryFrequency,
    benefits: [...job.benefits],
    salaryVisible: job.salaryVisible,
    description: job.description,
    responsibilities: [...job.responsibilities],
    qualifications: [...job.qualifications],
    preferredQualifications: [...job.preferredQualifications],
    selectionProcess: job.selectionProcess,
    applicationDeadline: formatTimestampForDateInput(job.applicationDeadline),
    additionalInfo: job.additionalInfo,
  };
}

function mapFirestoreJobDoc(
  docId: string,
  data: Record<string, unknown>,
  privateCompensation: JobPrivateCompensationRecord | null = null,
): JobPostingRecord {
  const status = coerceEnum<JobStatus>(data.status, JOB_STATUSES, 'draft');
  const applicationDeadline = coerceTimestamp(data.applicationDeadline);

  return {
    jobId: typeof data.jobId === 'string' && data.jobId ? data.jobId : docId,
    recruiterId: typeof data.recruiterId === 'string' ? data.recruiterId : '',
    companyName: typeof data.companyName === 'string' ? data.companyName : '',
    title: typeof data.title === 'string' ? data.title : '',
    department: typeof data.department === 'string' ? data.department : '',
    category: coerceEnum<JobCategory>(
      data.category,
      JOB_CATEGORIES,
      'Software Engineering',
    ),
    employmentType: coerceEnum<EmploymentType>(
      data.employmentType,
      EMPLOYMENT_TYPES,
      'Full-time',
    ),
    workplaceType: coerceEnum<WorkplaceType>(
      data.workplaceType,
      WORKPLACE_TYPES,
      'Hybrid',
    ),
    location: typeof data.location === 'string' ? data.location : '',
    vacancies:
      typeof data.vacancies === 'number' && Number.isInteger(data.vacancies)
        ? data.vacancies
        : 1,
    education: coerceEnum<EducationLevel>(
      data.education,
      EDUCATION_LEVELS,
      "Bachelor's Degree",
    ),
    eligibleDegrees: coerceStringArray(data.eligibleDegrees),
    graduationYears: coerceIntArray(data.graduationYears),
    experienceMin:
      typeof data.experienceMin === 'number' ? data.experienceMin : 0,
    experienceMax:
      typeof data.experienceMax === 'number' ? data.experienceMax : 0,
    requiredSkills: coerceStringArray(data.requiredSkills),
    preferredSkills: coerceStringArray(data.preferredSkills),
    softSkills: coerceStringArray(data.softSkills),
    certifications: coerceStringArray(data.certifications),
    salaryMin: coerceNullableNumber(data.salaryMin),
    salaryMax: coerceNullableNumber(data.salaryMax),
    stipend: coerceNullableNumber(data.stipend),
    currency: coerceEnum<SalaryCurrency>(data.currency, SALARY_CURRENCIES, 'INR'),
    salaryFrequency: coerceEnum<SalaryFrequency>(
      data.salaryFrequency,
      SALARY_FREQUENCIES,
      'Yearly',
    ),
    salaryVisible:
      typeof data.salaryVisible === 'boolean' ? data.salaryVisible : true,
    benefits: coerceStringArray(data.benefits),
    description: typeof data.description === 'string' ? data.description : '',
    responsibilities: coerceStringArray(data.responsibilities),
    qualifications: coerceStringArray(data.qualifications),
    preferredQualifications: coerceStringArray(data.preferredQualifications),
    selectionProcess:
      typeof data.selectionProcess === 'string' ? data.selectionProcess : '',
    applicationDeadline,
    additionalInfo:
      typeof data.additionalInfo === 'string' ? data.additionalInfo : '',
    status,
    effectiveStatus: computeEffectiveJobStatus(status, applicationDeadline),
    createdAt: coerceTimestamp(data.createdAt),
    updatedAt: coerceTimestamp(data.updatedAt),
    publishedAt: coerceTimestamp(data.publishedAt),
    closedAt: coerceTimestamp(data.closedAt),
    privateCompensation,
  };
}

function sortJobsByDate(
  jobs: JobPostingRecord[],
  order: 'newest' | 'oldest',
): JobPostingRecord[] {
  return [...jobs].sort((a, b) => {
    const aMs = (a.updatedAt ?? a.createdAt)?.toMillis() ?? 0;
    const bMs = (b.updatedAt ?? b.createdAt)?.toMillis() ?? 0;
    return order === 'newest' ? bMs - aMs : aMs - bMs;
  });
}

export function computeJobDashboardMetrics(
  jobs: readonly JobPostingRecord[],
): JobDashboardMetrics {
  let publishedJobs = 0;
  let draftJobs = 0;
  let closedJobs = 0;
  let expiredJobs = 0;
  let totalVacancies = 0;

  for (const job of jobs) {
    if (job.effectiveStatus === 'published') {
      publishedJobs += 1;
      totalVacancies += job.vacancies;
    } else if (job.effectiveStatus === 'draft') {
      draftJobs += 1;
    } else if (job.effectiveStatus === 'closed') {
      closedJobs += 1;
    } else if (job.effectiveStatus === 'expired') {
      expiredJobs += 1;
    }
  }

  return {
    totalJobs: jobs.length,
    publishedJobs,
    draftJobs,
    closedJobs,
    expiredJobs,
    totalVacancies,
  };
}

export function filterAndSortJobs(
  jobs: readonly JobPostingRecord[],
  filters: JobFilterOptions,
): JobPostingRecord[] {
  const searchTerm = filters.searchQuery.trim().toLowerCase();
  const locationFilter = filters.location.trim().toLowerCase();

  const filtered = jobs.filter((job) => {
    if (filters.status !== 'all' && job.effectiveStatus !== filters.status) {
      return false;
    }

    if (
      filters.employmentType !== 'all' &&
      job.employmentType !== filters.employmentType
    ) {
      return false;
    }

    if (
      locationFilter &&
      !job.location.toLowerCase().includes(locationFilter) &&
      !job.workplaceType.toLowerCase().includes(locationFilter)
    ) {
      return false;
    }

    if (searchTerm) {
      const searchableTokens = [
        job.title,
        job.department,
        job.category,
        job.companyName,
        ...job.requiredSkills,
        ...job.preferredSkills,
        ...job.softSkills,
      ]
        .join(' ')
        .toLowerCase();

      if (!searchableTokens.includes(searchTerm)) {
        return false;
      }
    }

    return true;
  });

  return sortJobsByDate(filtered, filters.sortOrder);
}

function sanitizeJobForStudentView(job: JobPostingRecord): JobPostingRecord {
  if (job.salaryVisible) {
    return {
      ...job,
      privateCompensation: null,
    };
  }
  return {
    ...job,
    salaryMin: null,
    salaryMax: null,
    stipend: null,
    privateCompensation: null,
  };
}

function dtoToJobPostingRecord(dto: PublicPublishedJobDto): JobPostingRecord {
  const applicationDeadline =
    typeof dto.applicationDeadlineMs === 'number'
      ? Timestamp.fromMillis(dto.applicationDeadlineMs)
      : null;
  const createdAt =
    typeof dto.createdAtMs === 'number'
      ? Timestamp.fromMillis(dto.createdAtMs)
      : null;
  const updatedAt =
    typeof dto.updatedAtMs === 'number'
      ? Timestamp.fromMillis(dto.updatedAtMs)
      : null;
  const publishedAt =
    typeof dto.publishedAtMs === 'number'
      ? Timestamp.fromMillis(dto.publishedAtMs)
      : null;

  return sanitizeJobForStudentView({
    jobId: dto.jobId,
    recruiterId: '',
    companyName: dto.companyName,
    title: dto.title,
    department: dto.department,
    category: dto.category,
    employmentType: dto.employmentType,
    workplaceType: dto.workplaceType,
    location: dto.location,
    vacancies: dto.vacancies,
    education: dto.education,
    eligibleDegrees: coerceStringArray(dto.eligibleDegrees),
    graduationYears: coerceIntArray(dto.graduationYears),
    experienceMin: dto.experienceMin,
    experienceMax: dto.experienceMax,
    requiredSkills: coerceStringArray(dto.requiredSkills),
    preferredSkills: coerceStringArray(dto.preferredSkills),
    softSkills: coerceStringArray(dto.softSkills),
    certifications: coerceStringArray(dto.certifications),
    salaryMin: dto.salaryVisible ? dto.salaryMin : null,
    salaryMax: dto.salaryVisible ? dto.salaryMax : null,
    stipend: dto.salaryVisible ? dto.stipend : null,
    currency: coerceEnum<SalaryCurrency>(dto.currency, SALARY_CURRENCIES, 'INR'),
    salaryFrequency: coerceEnum<SalaryFrequency>(
      dto.salaryFrequency,
      SALARY_FREQUENCIES,
      'Yearly',
    ),
    salaryVisible: Boolean(dto.salaryVisible),
    benefits: coerceStringArray(dto.benefits),
    description: dto.description,
    responsibilities: coerceStringArray(dto.responsibilities),
    qualifications: coerceStringArray(dto.qualifications),
    preferredQualifications: coerceStringArray(dto.preferredQualifications),
    selectionProcess: dto.selectionProcess,
    applicationDeadline,
    additionalInfo: dto.additionalInfo,
    status: 'published',
    effectiveStatus: computeEffectiveJobStatus('published', applicationDeadline),
    createdAt,
    updatedAt,
    publishedAt,
    closedAt: null,
    privateCompensation: null,
  });
}

export async function fetchPublishedJobsApiResponse(
  endpoint: string,
  initialToken: string,
  currentUserOverride?: { getIdToken?: (forceRefresh?: boolean) => Promise<string> } | null,
): Promise<
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; fallbackToDirectFirestore: boolean; error?: ClassifiedApiError }
> {
  const currentUser =
    currentUserOverride !== undefined ? currentUserOverride : auth?.currentUser ?? null;

  const callEndpoint = async (token: string) => {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const contentType = res.headers.get('content-type') ?? '';
    const rawText = await res.text().catch(() => '');
    let payload: Record<string, unknown> = {};
    let parsedJsonObject = false;
    if (rawText.trim()) {
      try {
        const parsed = JSON.parse(rawText) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>;
          parsedJsonObject = true;
        }
      } catch {
        payload = {};
      }
    }
    return { res, contentType, payload, parsedJsonObject };
  };

  let attempt = await callEndpoint(initialToken);

  if (
    (attempt.res.status === 401 ||
      (attempt.res.status === 403 &&
        attempt.payload.stage === 'email_verification')) &&
    currentUser &&
    typeof currentUser.getIdToken === 'function'
  ) {
    try {
      const refreshedToken = await currentUser.getIdToken(true);
      if (refreshedToken) {
        attempt = await callEndpoint(refreshedToken);
      }
    } catch {
      // Preserve initial response if token refresh throws.
    }
  }

  if (attempt.res.ok) {
    return { ok: true, data: attempt.payload };
  }

  if (
    attempt.res.status === 404 &&
    !attempt.contentType.includes('application/json') &&
    !attempt.parsedJsonObject
  ) {
    return { ok: false, fallbackToDirectFirestore: true };
  }

  const stage =
    typeof attempt.payload.stage === 'string' ? attempt.payload.stage : undefined;
  const code =
    typeof attempt.payload.code === 'string'
      ? attempt.payload.code
      : attempt.res.status === 401
        ? 'unauthenticated'
        : attempt.res.status === 403
          ? 'permission-denied'
          : attempt.res.status === 412
            ? 'failed-precondition'
            : attempt.res.status === 404
              ? 'not-found'
              : 'unknown';
  const message =
    typeof attempt.payload.error === 'string'
      ? attempt.payload.error
      : `Failed to query published jobs (${attempt.res.status}).`;

  return {
    ok: false,
    fallbackToDirectFirestore: false,
    error: new ClassifiedApiError(message, {
      code,
      stage,
      status: attempt.res.status,
    }),
  };
}

function getVisibleCompensationUpperBound(job: JobPostingRecord): number | null {
  if (!job.salaryVisible) return null;
  if (job.salaryMax !== null) return job.salaryMax;
  if (job.salaryMin !== null) return job.salaryMin;
  if (job.stipend !== null) return job.stipend;
  return null;
}

export function filterStudentPublishedJobs(
  jobs: readonly JobPostingRecord[],
  filters: StudentJobFilterOptions,
): JobPostingRecord[] {
  const searchTerm = filters.searchQuery.trim().toLowerCase();
  const locationFilter = filters.location.trim().toLowerCase();
  const normalizedSkillFilter = normalizeSkillName(filters.requiredSkill);

  const knownNormalizedSkills = new Set<string>();
  if (normalizedSkillFilter) {
    for (const job of jobs) {
      for (const skill of job.requiredSkills) {
        knownNormalizedSkills.add(normalizeSkillName(skill));
      }
    }
  }
  const hasExactKnownSkill = normalizedSkillFilter
    ? knownNormalizedSkills.has(normalizedSkillFilter)
    : false;

  const filtered = jobs.filter((job) => {
    if (job.status !== 'published' || job.effectiveStatus !== 'published') {
      return false;
    }

    if (
      filters.workplaceType !== 'all' &&
      job.workplaceType !== filters.workplaceType
    ) {
      return false;
    }

    if (
      filters.employmentType !== 'all' &&
      job.employmentType !== filters.employmentType
    ) {
      return false;
    }

    if (
      locationFilter &&
      !job.location.toLowerCase().includes(locationFilter) &&
      !job.workplaceType.toLowerCase().includes(locationFilter)
    ) {
      return false;
    }

    if (normalizedSkillFilter) {
      const hasMatchingSkill = job.requiredSkills.some((skill) => {
        const key = normalizeSkillName(skill);
        return hasExactKnownSkill
          ? key === normalizedSkillFilter
          : key.includes(normalizedSkillFilter);
      });
      if (!hasMatchingSkill) {
        return false;
      }
    }

    if (filters.experiencePreset === 'fresher') {
      if (job.experienceMin > 0) return false;
    } else if (filters.experiencePreset === '0-2') {
      if (job.experienceMin > 2) return false;
    } else if (filters.experiencePreset === '2-5') {
      if (job.experienceMin > 5 || job.experienceMax < 2) return false;
    } else if (filters.experiencePreset === '5+') {
      if (job.experienceMax < 5) return false;
    }

    const visibleUpperPay = getVisibleCompensationUpperBound(job);

    if (filters.disclosedSalaryOnly) {
      if (!job.salaryVisible || visibleUpperPay === null) {
        return false;
      }
    }

    if (filters.currency !== 'all') {
      if (!job.salaryVisible || visibleUpperPay === null || job.currency !== filters.currency) {
        return false;
      }
    }

    if (filters.minVisibleSalary !== null && filters.minVisibleSalary > 0) {
      if (
        !job.salaryVisible ||
        visibleUpperPay === null ||
        visibleUpperPay < filters.minVisibleSalary
      ) {
        return false;
      }
    }

    if (searchTerm) {
      const searchableTokens = [
        job.title,
        job.companyName,
        job.department,
        job.category,
        job.location,
        job.workplaceType,
        job.description,
        ...job.requiredSkills,
        ...job.preferredSkills,
        ...job.softSkills,
      ]
        .join(' ')
        .toLowerCase();

      if (!searchableTokens.includes(searchTerm)) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortOrder === 'salary_high') {
      const aPay = getVisibleCompensationUpperBound(a);
      const bPay = getVisibleCompensationUpperBound(b);
      if (aPay !== null && bPay !== null && aPay !== bPay) {
        return bPay - aPay;
      }
      if (aPay !== null && bPay === null) return -1;
      if (aPay === null && bPay !== null) return 1;
    } else if (filters.sortOrder === 'newest') {
      const aMs = (a.publishedAt ?? a.updatedAt ?? a.createdAt)?.toMillis() ?? 0;
      const bMs = (b.publishedAt ?? b.updatedAt ?? b.createdAt)?.toMillis() ?? 0;
      if (aMs !== bMs) return bMs - aMs;
    }

    const aDeadline = a.applicationDeadline?.toMillis() ?? Number.MAX_SAFE_INTEGER;
    const bDeadline = b.applicationDeadline?.toMillis() ?? Number.MAX_SAFE_INTEGER;
    return aDeadline - bDeadline;
  });
}

async function fetchPrivateCompensationIfExists(
  jobId: string,
): Promise<JobPrivateCompensationRecord | null> {
  const firestore = ensureDb();
  const compRef = doc(
    firestore,
    JOBS_COLLECTION,
    jobId,
    PRIVATE_SUBCOLLECTION,
    COMPENSATION_DOC_ID,
  );
  const compPath = `${JOBS_COLLECTION}/${jobId}/${PRIVATE_SUBCOLLECTION}/${COMPENSATION_DOC_ID}`;

  try {
    const snap = await getDoc(compRef);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      jobId: typeof data.jobId === 'string' ? data.jobId : jobId,
      recruiterId: typeof data.recruiterId === 'string' ? data.recruiterId : '',
      salaryMin: coerceNullableNumber(data.salaryMin),
      salaryMax: coerceNullableNumber(data.salaryMax),
      stipend: coerceNullableNumber(data.stipend),
      currency: coerceEnum<SalaryCurrency>(data.currency, SALARY_CURRENCIES, 'INR'),
      salaryFrequency: coerceEnum<SalaryFrequency>(
        data.salaryFrequency,
        SALARY_FREQUENCIES,
        'Yearly',
      ),
      updatedAt: coerceTimestamp(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, compPath);
  }
}

async function persistValidatedJob(
  uid: string,
  input: JobFormValues,
  targetStatus: 'draft' | 'published',
  existingJobId?: string,
): Promise<JobPostingRecord> {
  const cleanUid = assertVerifiedRecruiterActor(uid);
  await ensureVerifiedTokenClaim();

  const schema = targetStatus === 'published' ? JobPublishSchema : JobDraftSchema;
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(firstIssue?.message ?? 'Job posting validation failed.');
  }

  const valid = parsed.data;
  const firestore = ensureDb();
  const jobId = existingJobId?.trim() || thisOrNewJobId();
  const jobPath = `${JOBS_COLLECTION}/${jobId}`;
  const compPath = `${jobPath}/${PRIVATE_SUBCOLLECTION}/${COMPENSATION_DOC_ID}`;
  const jobRef = doc(firestore, JOBS_COLLECTION, jobId);
  const compRef = doc(
    firestore,
    JOBS_COLLECTION,
    jobId,
    PRIVATE_SUBCOLLECTION,
    COMPENSATION_DOC_ID,
  );

  let existingSnapData: Record<string, unknown> | null = null;
  let hasPrivateCompensationDoc = false;

  if (existingJobId) {
    try {
      const existingSnap = await getDoc(jobRef);
      if (existingSnap.exists()) {
        existingSnapData = existingSnap.data();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, jobPath);
    }

    if (existingSnapData) {
      if (existingSnapData.recruiterId !== cleanUid) {
        throw new Error('You do not have permission to edit another recruiter\'s job.');
      }

      const prevStatus = coerceEnum<JobStatus>(
        existingSnapData.status,
        JOB_STATUSES,
        'draft',
      );
      if (!isAllowedJobStatusTransition(prevStatus, targetStatus)) {
        throw new Error(
          `Cannot change a ${prevStatus} job posting directly to ${targetStatus}.`,
        );
      }

      if (valid.salaryVisible) {
        try {
          const compSnap = await getDoc(compRef);
          hasPrivateCompensationDoc = compSnap.exists();
        } catch {
          hasPrivateCompensationDoc = false;
        }
      }
    }
  }

  const deadlineTimestamp = deadlineStringToTimestamp(valid.applicationDeadline);
  const isUpdate = Boolean(existingSnapData);
  const prevStatus = existingSnapData
    ? coerceEnum<JobStatus>(existingSnapData.status, JOB_STATUSES, 'draft')
    : 'draft';
  const prevCreatedAt = existingSnapData
    ? coerceTimestamp(existingSnapData.createdAt)
    : null;
  const prevPublishedAt = existingSnapData
    ? coerceTimestamp(existingSnapData.publishedAt)
    : null;

  const visibleSalaryMin = valid.salaryVisible ? valid.salaryMin : null;
  const visibleSalaryMax = valid.salaryVisible ? valid.salaryMax : null;
  const visibleStipend = valid.salaryVisible ? valid.stipend : null;

  const publishedAtField =
    targetStatus === 'published'
      ? isUpdate && prevStatus === 'published' && prevPublishedAt
        ? prevPublishedAt
        : serverTimestamp()
      : null;

  const basePayload = {
    jobId,
    recruiterId: cleanUid,
    companyName: valid.companyName,
    title: valid.title,
    department: valid.department,
    category: valid.category,
    employmentType: valid.employmentType,
    workplaceType: valid.workplaceType,
    location: valid.location,
    vacancies: valid.vacancies,
    education: valid.education,
    eligibleDegrees: valid.eligibleDegrees,
    graduationYears: valid.graduationYears,
    experienceMin: valid.experienceMin,
    experienceMax: valid.experienceMax,
    requiredSkills: valid.requiredSkills,
    preferredSkills: valid.preferredSkills,
    softSkills: valid.softSkills,
    certifications: valid.certifications,
    salaryMin: visibleSalaryMin,
    salaryMax: visibleSalaryMax,
    stipend: visibleStipend,
    currency: valid.currency,
    salaryFrequency: valid.salaryFrequency,
    salaryVisible: valid.salaryVisible,
    benefits: valid.benefits,
    description: valid.description,
    responsibilities: valid.responsibilities,
    qualifications: valid.qualifications,
    preferredQualifications: valid.preferredQualifications,
    selectionProcess: valid.selectionProcess,
    applicationDeadline: deadlineTimestamp,
    additionalInfo: valid.additionalInfo,
    status: targetStatus,
    updatedAt: serverTimestamp(),
    publishedAt: publishedAtField,
    closedAt: null,
  };

  const batch = writeBatch(firestore);

  if (isUpdate) {
    batch.update(jobRef, basePayload);
  } else {
    batch.set(jobRef, {
      ...basePayload,
      createdAt: serverTimestamp(),
    });
  }

  let savedPrivateCompensation: JobPrivateCompensationRecord | null = null;
  const nowTs = Timestamp.now();

  if (!valid.salaryVisible) {
    const privatePayload = {
      jobId,
      recruiterId: cleanUid,
      salaryMin: valid.salaryMin,
      salaryMax: valid.salaryMax,
      stipend: valid.stipend,
      currency: valid.currency,
      salaryFrequency: valid.salaryFrequency,
      updatedAt: serverTimestamp(),
    };
    batch.set(compRef, privatePayload);
    savedPrivateCompensation = {
      jobId,
      recruiterId: cleanUid,
      salaryMin: valid.salaryMin,
      salaryMax: valid.salaryMax,
      stipend: valid.stipend,
      currency: valid.currency,
      salaryFrequency: valid.salaryFrequency,
      updatedAt: nowTs,
    };
  } else if (hasPrivateCompensationDoc) {
    batch.delete(compRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      !valid.salaryVisible ? `${jobPath} + ${compPath}` : jobPath,
    );
  }

  const resolvedPublishedAt =
    targetStatus === 'published'
      ? isUpdate && prevStatus === 'published' && prevPublishedAt
        ? prevPublishedAt
        : nowTs
      : null;

  return {
    jobId,
    recruiterId: cleanUid,
    companyName: valid.companyName,
    title: valid.title,
    department: valid.department,
    category: valid.category,
    employmentType: valid.employmentType,
    workplaceType: valid.workplaceType,
    location: valid.location,
    vacancies: valid.vacancies,
    education: valid.education,
    eligibleDegrees: valid.eligibleDegrees,
    graduationYears: valid.graduationYears,
    experienceMin: valid.experienceMin,
    experienceMax: valid.experienceMax,
    requiredSkills: valid.requiredSkills,
    preferredSkills: valid.preferredSkills,
    softSkills: valid.softSkills,
    certifications: valid.certifications,
    salaryMin: visibleSalaryMin,
    salaryMax: visibleSalaryMax,
    stipend: visibleStipend,
    currency: valid.currency,
    salaryFrequency: valid.salaryFrequency,
    salaryVisible: valid.salaryVisible,
    benefits: valid.benefits,
    description: valid.description,
    responsibilities: valid.responsibilities,
    qualifications: valid.qualifications,
    preferredQualifications: valid.preferredQualifications,
    selectionProcess: valid.selectionProcess,
    applicationDeadline: deadlineTimestamp,
    additionalInfo: valid.additionalInfo,
    status: targetStatus,
    effectiveStatus: computeEffectiveJobStatus(targetStatus, deadlineTimestamp),
    createdAt: prevCreatedAt ?? nowTs,
    updatedAt: nowTs,
    publishedAt: resolvedPublishedAt,
    closedAt: null,
    privateCompensation: savedPrivateCompensation,
  };
}

function thisOrNewJobId(): string {
  const firestore = ensureDb();
  try {
    const generated = doc(collection(firestore, JOBS_COLLECTION)).id;
    if (generated && /^[a-zA-Z0-9_-]{1,128}$/.test(generated)) {
      return generated;
    }
  } catch {
    // Fallback below.
  }
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `job_${Date.now()}_${randomSuffix}`;
}

export const jobService = {
  generateJobId(): string {
    return thisOrNewJobId();
  },

  async getRecruiterJobs(uid: string): Promise<JobPostingRecord[]> {
    const cleanUid = uid.trim();
    if (!cleanUid) {
      return [];
    }

    const firestore = ensureDb();
    await ensureVerifiedTokenClaim();

    const jobsQuery = query(
      collection(firestore, JOBS_COLLECTION),
      where('recruiterId', '==', cleanUid),
      limit(MAX_RECRUITER_JOBS_QUERY),
    );

    try {
      const snapshot = await getDocs(jobsQuery);
      const mapped = await Promise.all(
        snapshot.docs.map(async (docSnap) => {
          const raw = docSnap.data();
          let privateComp: JobPrivateCompensationRecord | null = null;
          if (raw.salaryVisible === false) {
            try {
              privateComp = await fetchPrivateCompensationIfExists(docSnap.id);
            } catch {
              privateComp = null;
            }
          }
          return mapFirestoreJobDoc(docSnap.id, raw, privateComp);
        }),
      );

      return sortJobsByDate(mapped, 'newest');
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, JOBS_COLLECTION);
    }
  },

  async getJobById(
    jobId: string,
    includePrivateCompensation = true,
  ): Promise<JobPostingRecord | null> {
    const cleanJobId = jobId.trim();
    if (!cleanJobId) return null;

    const firestore = ensureDb();
    await ensureVerifiedTokenClaim();

    const jobPath = `${JOBS_COLLECTION}/${cleanJobId}`;
    const jobRef = doc(firestore, JOBS_COLLECTION, cleanJobId);

    try {
      const snap = await getDoc(jobRef);
      if (!snap.exists()) {
        return null;
      }

      const raw = snap.data();
      let privateComp: JobPrivateCompensationRecord | null = null;
      if (includePrivateCompensation && raw.salaryVisible === false) {
        try {
          privateComp = await fetchPrivateCompensationIfExists(cleanJobId);
        } catch {
          privateComp = null;
        }
      }

      return mapFirestoreJobDoc(snap.id, raw, privateComp);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, jobPath);
    }
  },

  async getPublishedJobsForStudents(): Promise<JobPostingRecord[]> {
    const idToken = await ensureVerifiedTokenClaim();

    if (
      !import.meta.env.VITEST &&
      typeof fetch === 'function' &&
      typeof auth?.currentUser?.getIdToken === 'function'
    ) {
      if (!idToken) {
        const currentUser = auth?.currentUser;
        const authErr = new ClassifiedApiError(
          currentUser && !currentUser.emailVerified
            ? 'Verify your email address before browsing published job opportunities.'
            : 'Authentication required. Sign in with an email-verified student account.',
          {
            code: currentUser && !currentUser.emailVerified ? 'email-not-verified' : 'unauthenticated',
            stage: currentUser && !currentUser.emailVerified ? 'email_verification' : 'firebase_auth',
          },
        );
        handleFirestoreError(authErr, OperationType.LIST, JOBS_COLLECTION);
      }

      try {
        const apiRes = await fetchPublishedJobsApiResponse(
          '/api/jobs/published',
          idToken,
        );
        if (apiRes.ok) {
          const rawJobs = Array.isArray(apiRes.data.jobs)
            ? (apiRes.data.jobs as PublicPublishedJobDto[])
            : [];
          return rawJobs
            .map(dtoToJobPostingRecord)
            .filter(
              (job) =>
                job.status === 'published' && job.effectiveStatus === 'published',
            )
            .map(sanitizeJobForStudentView);
        }

        if (apiRes.fallbackToDirectFirestore) {
          throw new ClassifiedApiError(
            'Published jobs API endpoint (/api/jobs/published) is unavailable.',
            { code: 'not-found', stage: 'routing', status: 404 },
          );
        }

        throw (
          apiRes.error ??
          new ClassifiedApiError('Unable to load published jobs.', {
            code: 'unknown',
          })
        );
      } catch (error) {
        if (error instanceof ClassifiedApiError) {
          handleFirestoreError(error, OperationType.LIST, JOBS_COLLECTION);
        }
        const netErr = new ClassifiedApiError(
          error instanceof Error
            ? error.message
            : 'Network error while loading published jobs.',
          { code: 'network-error', stage: 'network' },
        );
        handleFirestoreError(netErr, OperationType.LIST, JOBS_COLLECTION);
      }
    }

    if (!import.meta.env.VITEST) {
      const authErr = new ClassifiedApiError(
        'Authenticated student session is required to query published jobs.',
        { code: 'unauthenticated', stage: 'firebase_auth', status: 401 },
      );
      handleFirestoreError(authErr, OperationType.LIST, JOBS_COLLECTION);
    }

    const firestore = ensureDb();
    const minFutureDeadline = Timestamp.fromMillis(
      Date.now() + STUDENT_DEADLINE_SKEW_BUFFER_MS,
    );

    const publishedJobsQuery = query(
      collection(firestore, JOBS_COLLECTION),
      where('status', '==', 'published'),
      where('applicationDeadline', '>', minFutureDeadline),
      orderBy('applicationDeadline', 'asc'),
      limit(MAX_STUDENT_JOBS_QUERY),
    );

    try {
      const snapshot = await getDocs(publishedJobsQuery);
      const mapped = snapshot.docs
        .map((docSnap) => mapFirestoreJobDoc(docSnap.id, docSnap.data(), null))
        .filter(
          (job) =>
            job.status === 'published' && job.effectiveStatus === 'published',
        )
        .map(sanitizeJobForStudentView);

      return mapped;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, JOBS_COLLECTION);
    }
  },

  async getPublishedJobForStudentById(
    jobId: string,
  ): Promise<JobPostingRecord | null> {
    const cleanJobId = jobId.trim();
    if (!cleanJobId) return null;

    const jobPath = `${JOBS_COLLECTION}/${cleanJobId}`;
    const idToken = await ensureVerifiedTokenClaim();

    if (
      !import.meta.env.VITEST &&
      typeof fetch === 'function' &&
      typeof auth?.currentUser?.getIdToken === 'function'
    ) {
      if (!idToken) {
        const currentUser = auth?.currentUser;
        const authErr = new ClassifiedApiError(
          currentUser && !currentUser.emailVerified
            ? 'Verify your email address before viewing job details.'
            : 'Authentication required. Sign in with an email-verified student account.',
          {
            code: currentUser && !currentUser.emailVerified ? 'email-not-verified' : 'unauthenticated',
            stage: currentUser && !currentUser.emailVerified ? 'email_verification' : 'firebase_auth',
          },
        );
        handleFirestoreError(authErr, OperationType.GET, jobPath);
      }

      try {
        const apiRes = await fetchPublishedJobsApiResponse(
          `/api/jobs/published/${encodeURIComponent(cleanJobId)}`,
          idToken,
        );
        if (apiRes.ok) {
          const rawJob = apiRes.data.job as PublicPublishedJobDto | null | undefined;
          if (!rawJob) return null;
          const mapped = dtoToJobPostingRecord(rawJob);
          if (
            mapped.status !== 'published' ||
            mapped.effectiveStatus !== 'published'
          ) {
            return null;
          }
          return sanitizeJobForStudentView(mapped);
        }

        if (apiRes.fallbackToDirectFirestore) {
          throw new ClassifiedApiError(
            'Published job detail API endpoint (/api/jobs/published/:jobId) is unavailable.',
            { code: 'not-found', stage: 'routing', status: 404 },
          );
        }

        if (apiRes.error?.stage === 'not_found' && apiRes.error.status === 404) {
          return null;
        }
        throw (
          apiRes.error ??
          new ClassifiedApiError('Unable to load published job details.', {
            code: 'unknown',
          })
        );
      } catch (error) {
        if (error instanceof ClassifiedApiError) {
          handleFirestoreError(error, OperationType.GET, jobPath);
        }
        const netErr = new ClassifiedApiError(
          error instanceof Error
            ? error.message
            : 'Network error while loading job details.',
          { code: 'network-error', stage: 'network' },
        );
        handleFirestoreError(netErr, OperationType.GET, jobPath);
      }
    }

    if (!import.meta.env.VITEST) {
      const authErr = new ClassifiedApiError(
        'Authenticated student session is required to view published job details.',
        { code: 'unauthenticated', stage: 'firebase_auth', status: 401 },
      );
      handleFirestoreError(authErr, OperationType.GET, jobPath);
    }

    const job = await this.getJobById(cleanJobId, false);
    if (!job || job.status !== 'published' || job.effectiveStatus !== 'published') {
      return null;
    }

    return sanitizeJobForStudentView(job);
  },

  async saveDraftJob(
    uid: string,
    input: JobFormValues,
    existingJobId?: string,
  ): Promise<JobPostingRecord> {
    return persistValidatedJob(uid, input, 'draft', existingJobId);
  },

  async publishJob(
    uid: string,
    input: JobFormValues,
    existingJobId?: string,
  ): Promise<JobPostingRecord> {
    return persistValidatedJob(uid, input, 'published', existingJobId);
  },

  async closeJob(uid: string, job: JobPostingRecord): Promise<JobPostingRecord> {
    const cleanUid = assertVerifiedRecruiterActor(uid);
    if (job.recruiterId !== cleanUid) {
      throw new Error('You can only close jobs owned by your recruiter account.');
    }
    if (!isAllowedJobStatusTransition(job.status, 'closed')) {
      throw new Error('Only published jobs can be closed.');
    }

    await ensureVerifiedTokenClaim();
    const firestore = ensureDb();
    const jobPath = `${JOBS_COLLECTION}/${job.jobId}`;
    const jobRef = doc(firestore, JOBS_COLLECTION, job.jobId);

    try {
      await updateDoc(jobRef, {
        status: 'closed',
        closedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, jobPath);
    }

    const nowTs = Timestamp.now();
    return {
      ...job,
      status: 'closed',
      effectiveStatus: 'closed',
      closedAt: nowTs,
      updatedAt: nowTs,
    };
  },

  async reopenJob(
    uid: string,
    job: JobPostingRecord,
    newDeadlineDateStr?: string,
  ): Promise<JobPostingRecord> {
    const cleanUid = assertVerifiedRecruiterActor(uid);
    if (job.recruiterId !== cleanUid) {
      throw new Error('You can only reopen jobs owned by your recruiter account.');
    }
    if (!isAllowedJobStatusTransition(job.effectiveStatus, 'published')) {
      throw new Error(
        `Cannot reopen a job whose current status is ${job.effectiveStatus}.`,
      );
    }

    const hydratedJob =
      !job.salaryVisible && !job.privateCompensation
        ? (await this.getJobById(job.jobId, true)) ?? job
        : job;

    const values = jobRecordToFormValues(hydratedJob);
    if (newDeadlineDateStr !== undefined) {
      values.applicationDeadline = newDeadlineDateStr.trim();
    }

    // Check against full publish schema including future deadline before Firestore call.
    const parsed = JobPublishSchema.safeParse(values);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      throw new Error(
        firstIssue?.message ??
          'Job details and a future application deadline are required before reopening.',
      );
    }

    return persistValidatedJob(cleanUid, parsed.data, 'published', hydratedJob.jobId);
  },

  async syncExpiredJobStatus(
    uid: string,
    job: JobPostingRecord,
  ): Promise<JobPostingRecord> {
    const cleanUid = assertVerifiedRecruiterActor(uid);
    if (job.recruiterId !== cleanUid) {
      return job;
    }
    if (
      job.status !== 'published' ||
      computeEffectiveJobStatus(job.status, job.applicationDeadline) !== 'expired'
    ) {
      return job;
    }

    await ensureVerifiedTokenClaim();
    const firestore = ensureDb();
    const jobPath = `${JOBS_COLLECTION}/${job.jobId}`;
    const jobRef = doc(firestore, JOBS_COLLECTION, job.jobId);

    try {
      await updateDoc(jobRef, {
        status: 'expired',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, jobPath);
    }

    const nowTs = Timestamp.now();
    return {
      ...job,
      status: 'expired',
      effectiveStatus: 'expired',
      updatedAt: nowTs,
    };
  },

  async duplicateJobAsDraft(
    uid: string,
    sourceJob: JobPostingRecord,
  ): Promise<JobPostingRecord> {
    const cleanUid = assertVerifiedRecruiterActor(uid);
    if (sourceJob.recruiterId !== cleanUid) {
      throw new Error('You can only duplicate jobs owned by your recruiter account.');
    }

    const hydratedSource =
      sourceJob.salaryVisible === false && !sourceJob.privateCompensation
        ? (await this.getJobById(sourceJob.jobId, true)) ?? sourceJob
        : sourceJob;

    const formValues = jobRecordToFormValues(hydratedSource);
    const copySuffix = ' (Copy)';
    const maxBaseLength = JOB_FIELD_LIMITS.titleMax - copySuffix.length;
    const baseTitle = formValues.title.slice(0, maxBaseLength).trimEnd();
    formValues.title = `${baseTitle}${copySuffix}`;

    const duplicateJobId = this.generateJobId();
    return persistValidatedJob(cleanUid, formValues, 'draft', duplicateJobId);
  },

  async deleteDraftJob(uid: string, job: JobPostingRecord): Promise<void> {
    const cleanUid = assertVerifiedRecruiterActor(uid);
    if (job.recruiterId !== cleanUid) {
      throw new Error('You can only delete jobs owned by your recruiter account.');
    }
    if (job.status !== 'draft') {
      throw new Error('Only unpublished draft jobs can be deleted.');
    }

    await ensureVerifiedTokenClaim();
    const firestore = ensureDb();
    const jobPath = `${JOBS_COLLECTION}/${job.jobId}`;
    const jobRef = doc(firestore, JOBS_COLLECTION, job.jobId);

    let hasPrivateCompensationDoc = !job.salaryVisible;
    const compRef = doc(
      firestore,
      JOBS_COLLECTION,
      job.jobId,
      PRIVATE_SUBCOLLECTION,
      COMPENSATION_DOC_ID,
    );

    if (hasPrivateCompensationDoc) {
      try {
        const compSnap = await getDoc(compRef);
        hasPrivateCompensationDoc = compSnap.exists();
      } catch {
        hasPrivateCompensationDoc = false;
      }
    }

    try {
      if (hasPrivateCompensationDoc) {
        const batch = writeBatch(firestore);
        batch.delete(compRef);
        batch.delete(jobRef);
        await batch.commit();
      } else {
        await deleteDoc(jobRef);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, jobPath);
    }
  },
};
