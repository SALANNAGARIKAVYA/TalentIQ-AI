import { auth } from '../firebase';
import { toJobPostingRecordFromExternal } from '../schemas/externalJobSchema';
import type {
  ExternalJobsApiResponse,
  ExternalJobSourceProvider,
  InAppJobNotification,
  JobPostingRecord,
  JobRecommendationItem,
  JobSourceConfigRecord,
  JobSyncLogRecord,
  JobSyncStatusApiResponse,
  OfficialPlatformSearchLink,
  PublicExternalJobDto,
  UnifiedStudentJobItem,
} from '../types';

export class ExternalJobApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly stage?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
    stage?: string,
  ) {
    super(message);
    this.name = 'ExternalJobApiError';
    this.status = status;
    if (code) this.code = code;
    if (stage) this.stage = stage;
  }
}

async function getBearerToken(): Promise<string> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in again.');
  }
  return user.getIdToken();
}

async function fetchAuthedJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  let token = await getBearerToken();
  let res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401 && auth?.currentUser) {
    token = await auth.currentUser.getIdToken(true);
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
    const bodyObj =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const errMsg =
      bodyObj && typeof bodyObj.error === 'string'
        ? bodyObj.error
        : `Request failed with HTTP ${res.status}.`;
    const code =
      bodyObj && typeof bodyObj.code === 'string' ? bodyObj.code : undefined;
    const stage =
      bodyObj && typeof bodyObj.stage === 'string' ? bodyObj.stage : undefined;
    throw new ExternalJobApiError(errMsg, res.status, code, stage);
  }

  return parsed as T;
}

export function toUnifiedFromRecruiter(job: JobPostingRecord): UnifiedStudentJobItem {
  return {
    jobId: job.jobId,
    origin: 'recruiter',
    source: 'talentiq_recruiter',
    sourceType: 'internal_recruiter',
    sourceLabel: 'TalentIQ Recruiter',
    attributionText: `Posted directly by ${job.companyName} on TalentIQ AI.`,
    isVerifiedEmployer: true,
    title: job.title,
    companyName: job.companyName,
    companyWebsite: null,
    companyLogoUrl: null,
    description: job.description,
    location: job.location,
    country: /india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|chennai/i.test(job.location)
      ? 'India'
      : 'Recruiter Posted',
    isIndiaOrRemote: true,
    workplaceType: job.workplaceType,
    employmentType: job.employmentType,
    experienceMin: job.experienceMin,
    experienceMax: job.experienceMax,
    requiredSkills: job.requiredSkills,
    preferredSkills: job.preferredSkills,
    softSkills: job.softSkills,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    stipend: job.stipend,
    currency: job.salaryVisible ? job.currency : null,
    salaryFrequency: job.salaryVisible ? job.salaryFrequency : null,
    salaryVisible: job.salaryVisible,
    applicationUrl: null,
    sourceUrl: null,
    postedAtMs: job.publishedAt?.toMillis() ?? job.createdAt?.toMillis() ?? null,
    applicationDeadlineMs: job.applicationDeadline?.toMillis() ?? null,
    lastVerifiedAtMs: job.updatedAt?.toMillis() ?? null,
    vacancies: job.vacancies,
    matchCandidateRecord: job,
  };
}

export function toUnifiedFromExternal(job: PublicExternalJobDto): UnifiedStudentJobItem {
  return {
    jobId: job.jobId,
    origin: 'external',
    source: job.source,
    sourceType: job.sourceType,
    sourceLabel: job.sourceLabel,
    attributionText: job.attributionText,
    isVerifiedEmployer: false,
    title: job.title,
    companyName: job.companyName,
    companyWebsite: job.companyWebsite,
    companyLogoUrl: job.companyLogoUrl,
    description: job.description,
    location: job.location,
    country: job.country,
    isIndiaOrRemote: job.isIndiaOrRemote,
    workplaceType: job.workplaceType,
    employmentType: job.employmentType,
    experienceMin: job.experienceMin,
    experienceMax: job.experienceMax,
    requiredSkills: job.requiredSkills,
    preferredSkills: job.preferredSkills,
    softSkills: [],
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    stipend: job.employmentType === 'Internship' ? job.salaryMin : null,
    currency: job.currency,
    salaryFrequency: job.salaryFrequency,
    salaryVisible: job.salaryVisible,
    applicationUrl: job.applicationUrl,
    sourceUrl: job.sourceUrl,
    postedAtMs: job.postedAtMs,
    applicationDeadlineMs: job.applicationDeadlineMs,
    lastVerifiedAtMs: job.lastVerifiedAtMs,
    vacancies: 1,
    matchCandidateRecord: toJobPostingRecordFromExternal(job),
  };
}

export interface ExternalJobsQueryParams {
  q?: string;
  location?: string;
  country?: string;
  source?: string;
  employmentType?: string;
  workplaceType?: string;
  skill?: string;
  experience?: string;
  postedWindow?: string;
  salaryOnly?: boolean;
  sort?: string;
  limit?: number;
  offset?: number;
}

export const externalJobService = {
  async getExternalJobs(
    params: ExternalJobsQueryParams = {},
  ): Promise<ExternalJobsApiResponse> {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.location) qs.set('location', params.location);
    if (params.country) qs.set('country', params.country);
    if (params.source) qs.set('source', params.source);
    if (params.employmentType) qs.set('employmentType', params.employmentType);
    if (params.workplaceType) qs.set('workplaceType', params.workplaceType);
    if (params.skill) qs.set('skill', params.skill);
    if (params.experience) qs.set('experience', params.experience);
    if (params.postedWindow) qs.set('postedWindow', params.postedWindow);
    if (params.salaryOnly) qs.set('salaryOnly', 'true');
    if (params.sort) qs.set('sort', params.sort);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));

    const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchAuthedJson<ExternalJobsApiResponse>(`/api/jobs/external${querySuffix}`);
  },

  async getExternalJobById(jobId: string): Promise<PublicExternalJobDto> {
    const res = await fetchAuthedJson<{ job: PublicExternalJobDto }>(
      `/api/jobs/external/${encodeURIComponent(jobId)}`,
    );
    return res.job;
  },

  async getJobSources(): Promise<{
    isAdmin: boolean;
    adminAuthMode?: 'custom_claim' | 'owner_allowlist' | 'none';
    isPlacementCoordinator?: boolean;
    sources: JobSourceConfigRecord[];
    officialSearchLinks: OfficialPlatformSearchLink[];
  }> {
    return fetchAuthedJson('/api/jobs/sources');
  },

  async getJobSyncStatus(): Promise<JobSyncStatusApiResponse> {
    return fetchAuthedJson<JobSyncStatusApiResponse>('/api/jobs/sync/status');
  },

  async getRecommendedJobs(): Promise<{
    recommendations: JobRecommendationItem[];
    notifications: InAppJobNotification[];
    hasResumeAnalysis: boolean;
    hasPreferences: boolean;
    smtpConfigured: boolean;
  }> {
    return fetchAuthedJson('/api/jobs/recommended');
  },

  async triggerAdminJobSync(options: {
    sources?: ExternalJobSourceProvider[];
    force?: boolean;
  } = {}): Promise<{ log: JobSyncLogRecord; sources: JobSourceConfigRecord[] }> {
    return fetchAuthedJson('/api/admin/jobs/sync', {
      method: 'POST',
      body: JSON.stringify(options),
    });
  },

  async updateAdminJobSource(payload: {
    sourceId: ExternalJobSourceProvider;
    enabled?: boolean;
    greenhouseBoardTokens?: string[];
    leverCompanySlugs?: string[];
    companyFeedUrls?: string[];
  }): Promise<{ source: JobSourceConfigRecord }> {
    return fetchAuthedJson('/api/admin/jobs/sources', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
