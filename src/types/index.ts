import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'recruiter';

export type ModuleAvailability = 'active' | 'coming_soon';

export type ModuleSlug =
  | 'user-management'
  | 'resume-analyzer'
  | 'job-matching'
  | 'mock-interview';

export interface PlatformModule {
  id: string;
  number: string;
  slug: ModuleSlug;
  title: string;
  shortTitle: string;
  summary: string;
  availability: ModuleAvailability;
  availabilityLabel: string;
  targetAudience: 'Students & Recruiters' | 'Students & Candidates' | 'Recruiters & Candidates';
  capabilities: string[];
  architectureNotes: string[];
  iconName: 'layout-dashboard' | 'file-search' | 'briefcase' | 'mic';
}

export interface WorkflowStep {
  number: string;
  title: string;
  description: string;
  moduleReference: string;
}

export interface AudienceTrack {
  id: UserRole;
  title: string;
  kicker: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
  ctaLabel: string;
  ctaRoute: string;
  benefits: {
    heading: string;
    detail: string;
  }[];
}

export interface NavItem {
  label: string;
  href: string;
  sectionId?: string;
}

export interface DashboardNavItem {
  label: string;
  path: string;
  iconName:
    | 'layout-dashboard'
    | 'file-search'
    | 'target'
    | 'book-open'
    | 'file-text'
    | 'briefcase'
    | 'mic'
    | 'sparkles'
    | 'user'
    | 'plus-circle'
    | 'folder-kanban'
    | 'users'
    | 'clipboard-list'
    | 'clipboard-check'
    | 'building'
    | 'bar-chart-3'
    | 'settings'
    | 'globe'
    | 'shield-check'
    | 'bell'
    | 'code-2';
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  role: UserRole;
  institution?: string;
  companyName?: string;
}

export interface UserProfileInput {
  fullName: string;
  role: UserRole;
  institution: string;
  companyName: string;
}

export interface ProfileUpdatePayload {
  fullName: string;
  institution?: string;
  companyName?: string;
}

export interface PlatformUser {
  uid: string;
  fullName: string;
  email: string;
  role: UserRole;
  institution: string;
  companyName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ServiceResult<T = unknown> {
  status: 'success' | 'error' | 'verification_required' | 'profile_pending';
  message: string;
  data?: T;
}

export {
  TARGET_JOB_ROLES,
  type TargetJobRole,
  type RecommendationPriority,
  type ResumeRecommendation,
  type ResumeAnalysisResult,
} from '../schemas/resumeAnalysisSchema.ts';

export {
  type SkillGapPriority,
  type SkillGapImportance,
  type SkillGapItemEvaluation,
  type SkillGapEvaluationResult,
} from '../schemas/skillGapSchema.ts';

export {
  LEARNING_DURATION_OPTIONS,
  DAILY_STUDY_HOUR_OPTIONS,
  LEARNING_LEVEL_OPTIONS,
  LEARNING_STYLE_OPTIONS,
  DEFAULT_LEARNING_PREFERENCES,
  type LearningDurationDays,
  type DailyStudyHours,
  type LearningLevel,
  type LearningStyle,
  type LearningPreferences,
  type RoadmapResourceType,
  type RoadmapResource,
  type RoadmapDayTask,
  type RoadmapMilestone,
  type RoadmapCapstoneDeliverable,
  type RoadmapCapstone,
  type LearningRoadmapData,
} from '../schemas/learningRoadmapSchema.ts';

export {
  COMPANY_SIZE_OPTIONS,
  type CompanySizeOption,
  type RecruiterCompanyProfileFormValues,
  type CompanyProfileCompletionSummary,
} from '../schemas/recruiterProfileSchema.ts';

export {
  JOB_STATUSES,
  EMPLOYMENT_TYPES,
  WORKPLACE_TYPES,
  JOB_CATEGORIES,
  EDUCATION_LEVELS,
  SALARY_CURRENCIES,
  SALARY_FREQUENCIES,
  JOB_FIELD_LIMITS,
  type JobStatus,
  type EmploymentType,
  type WorkplaceType,
  type JobCategory,
  type EducationLevel,
  type SalaryCurrency,
  type SalaryFrequency,
  type JobFormValues,
  type NormalizedJobRequirementsForMatching,
} from '../schemas/jobSchema.ts';

import type { ResumeAnalysisResult } from '../schemas/resumeAnalysisSchema.ts';
import type { SkillGapEvaluationResult } from '../schemas/skillGapSchema.ts';
import type {
  LearningPreferences,
  LearningRoadmapData,
} from '../schemas/learningRoadmapSchema.ts';
import type {
  CompanyProfileCompletionSummary,
  CompanySizeOption,
} from '../schemas/recruiterProfileSchema.ts';
import type {
  EducationLevel,
  EmploymentType,
  JobCategory,
  JobStatus,
  SalaryCurrency,
  SalaryFrequency,
  WorkplaceType,
} from '../schemas/jobSchema.ts';
import type { SkillCoverageMetrics } from '../utils/skillCoverage.ts';

export interface ResumeAnalysisRecord {
  analysisId: string;
  uid: string;
  fileName: string;
  targetRole: string;
  results: ResumeAnalysisResult;
  createdAt?: Timestamp | null;
}

export interface SkillGapAnalysisRecord {
  analysisId: string;
  uid: string;
  sourceResumeAnalysisId: string;
  sourceFileName: string;
  targetRole: string;
  coverageMetrics: SkillCoverageMetrics;
  evaluation: SkillGapEvaluationResult;
  createdAt?: Timestamp | null;
}

export interface LearningRoadmapRecord {
  roadmapId: string;
  uid: string;
  sourceSkillGapAnalysisId: string;
  sourceFileName: string;
  targetRole: string;
  preferences: LearningPreferences;
  roadmap: LearningRoadmapData;
  createdAt?: Timestamp | null;
}

export interface LearningRoadmapProgressPayload {
  roadmapId: string;
  uid: string;
  completedTaskIds: string[];
  completedMilestoneIds: string[];
  completedCapstoneItemIds: string[];
  currentDay: number;
}

export interface LearningRoadmapProgressRecord
  extends LearningRoadmapProgressPayload {
  updatedAt?: Timestamp | null;
}

export interface RecruiterCompanyProfileInput {
  fullName: string;
  companyName: string;
  industry: string;
  companySize: CompanySizeOption;
  website: string;
  location: string;
  description: string;
  designation: string;
  department: string;
  workEmail: string;
  linkedInUrl: string;
}

export interface RecruiterCompanyProfileRecord {
  uid: string;
  companyName: string;
  industry: string;
  companySize: CompanySizeOption;
  website: string;
  location: string;
  description: string;
  designation: string;
  department: string;
  workEmail: string;
  linkedInUrl: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RecruiterDashboardMetrics {
  companyProfileCompletion: CompanyProfileCompletionSummary;
  activeJobsCount: number;
  totalApplicationsCount: number;
  shortlistedCandidatesCount: number;
  openPositionsCount: number;
  interviewCount: number;
  selectedCandidatesCount: number;
}

export interface RecruiterActivityItem {
  id: string;
  title: string;
  detail: string;
  timestampLabel: string;
  category: 'account' | 'company_profile' | 'job_posting';
}

export interface JobPrivateCompensationRecord {
  jobId: string;
  recruiterId: string;
  salaryMin: number | null;
  salaryMax: number | null;
  stipend: number | null;
  currency: SalaryCurrency;
  salaryFrequency: SalaryFrequency;
  updatedAt?: Timestamp | null;
}

export interface JobPostingRecord {
  jobId: string;
  recruiterId: string;
  companyName: string;
  title: string;
  department: string;
  category: JobCategory;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  location: string;
  vacancies: number;
  education: EducationLevel;
  eligibleDegrees: string[];
  graduationYears: number[];
  experienceMin: number;
  experienceMax: number;
  requiredSkills: string[];
  preferredSkills: string[];
  softSkills: string[];
  certifications: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  stipend: number | null;
  currency: SalaryCurrency;
  salaryFrequency: SalaryFrequency;
  salaryVisible: boolean;
  benefits: string[];
  description: string;
  responsibilities: string[];
  qualifications: string[];
  preferredQualifications: string[];
  selectionProcess: string;
  applicationDeadline: Timestamp | null;
  additionalInfo: string;
  status: JobStatus;
  effectiveStatus: JobStatus;
  isVerifiedEmployer?: boolean;
  moderatedByUid?: string | null;
  moderationReason?: string | null;
  moderatedAtMs?: number | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  publishedAt?: Timestamp | null;
  closedAt?: Timestamp | null;
  privateCompensation?: JobPrivateCompensationRecord | null;
}

export interface JobDashboardMetrics {
  totalJobs: number;
  publishedJobs: number;
  draftJobs: number;
  closedJobs: number;
  expiredJobs: number;
  totalVacancies: number;
}

export type JobSortOrder = 'newest' | 'oldest';

export interface JobFilterOptions {
  searchQuery: string;
  status: JobStatus | 'all';
  employmentType: EmploymentType | 'all';
  location: string;
  sortOrder: JobSortOrder;
}

export interface SavedJobRecord {
  jobId: string;
  uid: string;
  jobTitle: string;
  companyName: string;
  location: string;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  applicationDeadline: Timestamp | null;
  savedAt?: Timestamp | null;
}

export type ExperienceFilterPreset = 'all' | 'fresher' | '0-2' | '2-5' | '5+';

export type StudentJobSortOrder = 'deadline_soonest' | 'newest' | 'salary_high';

export interface StudentJobFilterOptions {
  searchQuery: string;
  location: string;
  workplaceType: WorkplaceType | 'all';
  employmentType: EmploymentType | 'all';
  requiredSkill: string;
  experiencePreset: ExperienceFilterPreset;
  disclosedSalaryOnly: boolean;
  minVisibleSalary: number | null;
  currency: SalaryCurrency | 'all';
  sortOrder: StudentJobSortOrder;
}

export interface PublicPublishedJobDto {
  jobId: string;
  companyName: string;
  isVerifiedEmployer?: boolean;
  title: string;
  department: string;
  category: JobCategory;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  location: string;
  vacancies: number;
  education: EducationLevel;
  eligibleDegrees: string[];
  graduationYears: number[];
  experienceMin: number;
  experienceMax: number;
  requiredSkills: string[];
  preferredSkills: string[];
  softSkills: string[];
  certifications: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  stipend: number | null;
  currency: SalaryCurrency;
  salaryFrequency: SalaryFrequency;
  salaryVisible: boolean;
  benefits: string[];
  description: string;
  responsibilities: string[];
  qualifications: string[];
  preferredQualifications: string[];
  selectionProcess: string;
  additionalInfo: string;
  status: 'published';
  applicationDeadlineMs: number | null;
  createdAtMs: number | null;
  updatedAtMs: number | null;
  publishedAtMs: number | null;
}

export {
  MATCH_ALGORITHM_VERSION,
  MATCH_WEIGHTS,
  MATCH_ADVISORY_DISCLAIMER,
  COMPATIBILITY_BANDS,
  CRITERION_STATUSES,
  CRITERION_KEYS,
  EMPTY_STUDENT_MATCHING_PREFERENCES,
  type CompatibilityBand,
  type CriterionMatchStatus,
  type MatchCriterionKey,
  type StudentMatchingPreferences,
  type CriterionScoreDetail,
  type DeterministicJobMatchResult,
  type AiMatchExplanation,
  type JobMatchExplainRequest,
  type JobMatchExplainApiSuccess,
} from '../schemas/jobMatchSchema.ts';

import type {
  AiMatchExplanation,
  CompatibilityBand,
  CriterionScoreDetail,
} from '../schemas/jobMatchSchema.ts';

export interface JobMatchScoreBreakdownSnapshot {
  overallScore: number;
  compatibilityBand: CompatibilityBand;
  evidenceCoverage: number;
  meetsMandatoryRequirements: boolean;
  eligibilityConcerns: string[];
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  matchedPreferredSkills: string[];
  missingPreferredSkills: string[];
  matchedSoftSkills: string[];
  missingSoftSkills: string[];
  criteria: CriterionScoreDetail[];
}

export interface JobMatchAnalysisRecord {
  analysisId: string;
  uid: string;
  jobId: string;
  jobTitle: string;
  companyName: string;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  location: string;
  jobStatusAtAnalysis: 'published';
  applicationDeadline: Timestamp | null;
  sourceResumeAnalysisId: string;
  sourceResumeFileName: string;
  targetRole: string;
  algorithmVersion: string;
  resumeVersion: string;
  jobVersion: string;
  compatibilityScore: number;
  compatibilityBand: CompatibilityBand;
  evidenceCoverage: number;
  meetsMandatoryRequirements: boolean;
  scoreBreakdown: JobMatchScoreBreakdownSnapshot;
  aiExplanation: AiMatchExplanation;
  createdAt?: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Stage 3.4.1: Real-World Job Intelligence & Automated Daily Aggregation
// ---------------------------------------------------------------------------

export {
  EXTERNAL_SOURCE_PROVIDERS,
  ALL_JOB_SOURCE_PROVIDERS,
  SOURCE_TYPES,
  EXTERNAL_JOB_STATUSES,
  SOURCE_CONNECTION_STATUSES,
  IST_SYNC_SCHEDULE_WINDOWS,
  RECRUITMENT_SAFETY_NOTICE,
  JOB_SOURCE_LABELS,
  OFFICIAL_SEARCH_LINK_PLATFORMS,
  type ExternalJobSourceProvider,
  type JobSourceProvider,
  type JobSourceType,
  type ExternalJobStatus,
  type SourceConnectionStatus,
} from '../schemas/externalJobSchema.ts';

import type {
  ExternalJobSourceProvider,
  ExternalJobStatus,
  JobSourceProvider,
  JobSourceType,
  SourceConnectionStatus,
} from '../schemas/externalJobSchema.ts';

export interface ExternalJobRecord {
  jobId: string;
  externalJobId: string;
  dedupKey: string;
  source: ExternalJobSourceProvider;
  sourceType: JobSourceType;
  sourceLabel: string;
  attributionText: string;
  title: string;
  companyName: string;
  companyWebsite: string | null;
  companyLogoUrl: string | null;
  description: string;
  location: string;
  country: string;
  isIndiaOrRemote: boolean;
  workplaceType: WorkplaceType;
  employmentType: EmploymentType;
  experienceMin: number | null;
  experienceMax: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
  educationRequirements: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: SalaryCurrency | null;
  salaryFrequency: SalaryFrequency | null;
  salaryVisible: boolean;
  applicationUrl: string;
  sourceUrl: string;
  postedAtMs: number | null;
  applicationDeadlineMs: number | null;
  fetchedAtMs: number;
  lastSeenAtMs: number;
  lastVerifiedAtMs: number;
  status: ExternalJobStatus;
  moderatedByUid?: string | null;
  moderationReason?: string | null;
  moderatedAtMs?: number | null;
}

export type PublicExternalJobDto = Omit<
  ExternalJobRecord,
  'externalJobId' | 'dedupKey' | 'lastSeenAtMs' | 'moderatedByUid' | 'moderationReason' | 'moderatedAtMs'
>;

export interface JobSourceConfigRecord {
  sourceId: ExternalJobSourceProvider;
  name: string;
  sourceType: JobSourceType;
  enabled: boolean;
  configured: boolean;
  connectionStatus: SourceConnectionStatus;
  statusMessage: string;
  attributionRequired: boolean;
  attributionText: string;
  rateLimitNote: string;
  lastSyncAtMs: number | null;
  lastSuccessAtMs: number | null;
  lastRetrievedCount: number;
  lastNewCount: number;
  lastUpdatedCount: number;
  lastDuplicateCount: number;
  lastFailedCount: number;
  consecutiveFailures: number;
  cooldownUntilMs: number | null;
  lastHttpStatus?: number | null;
  lastErrorMessage?: string | null;
  // Non-secret config allowlists (never stores API keys or tokens)
  greenhouseBoardTokens?: string[];
  leverCompanySlugs?: string[];
  companyFeedUrls?: string[];
  adzunaCountries?: string[];
}

export interface ProviderSyncMetrics {
  sourceId: ExternalJobSourceProvider;
  status: SourceConnectionStatus;
  httpStatus?: number | null;
  retrievedCount: number;
  newCount: number;
  updatedCount: number;
  duplicateCount: number;
  expiredOrStaleCount: number;
  failedCount: number;
  durationMs: number;
  message: string;
}

export interface JobSyncLogRecord {
  syncId: string;
  triggeredBy: string;
  triggerType: 'manual_admin' | 'scheduled_cron';
  startedAtMs: number;
  completedAtMs: number;
  durationMs: number;
  overallStatus: 'success' | 'partial' | 'failed';
  totalRetrieved: number;
  totalNew: number;
  totalUpdated: number;
  totalDuplicatesSkipped: number;
  totalMarkedStaleOrExpired: number;
  totalFailed: number;
  providerResults: ProviderSyncMetrics[];
  errorSummary: string | null;
}

export interface StudentJobPreferencesRecord {
  uid: string;
  preferredRoles: string[];
  preferredIndustries?: string[];
  preferredLocations: string[];
  preferredCountries?: string[];
  preferredWorkplaceTypes: WorkplaceType[];
  preferredEmploymentTypes: EmploymentType[];
  preferredSkills: string[];
  graduationYear?: number | null;
  experienceLevel: ExperienceFilterPreset;
  minimumSalary: number | null;
  currency: SalaryCurrency;
  openToInternships?: boolean;
  inAppAlertsEnabled: boolean;
  deadlineRemindersEnabled?: boolean;
  emailAlertsOptIn: boolean;
  digestFrequency: 'daily' | 'weekly' | 'off';
  updatedAtMs: number;
}

export interface SavedExternalJobRecord {
  jobId: string;
  uid: string;
  jobTitle: string;
  companyName: string;
  location: string;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  source: ExternalJobSourceProvider;
  sourceLabel: string;
  applicationUrl: string;
  applicationDeadlineMs: number | null;
  savedAtMs: number;
}

export interface OfficialPlatformSearchLink {
  platform: 'LinkedIn' | 'Naukri' | 'Indeed' | 'Unstop' | 'Internshala';
  searchUrl: string;
  queryRole: string;
  queryLocation: string;
  note: string;
}

export interface UnifiedStudentJobItem {
  jobId: string;
  origin: 'recruiter' | 'external';
  source: JobSourceProvider;
  sourceType: JobSourceType;
  sourceLabel: string;
  attributionText: string;
  isVerifiedEmployer: boolean;
  title: string;
  companyName: string;
  companyWebsite: string | null;
  companyLogoUrl: string | null;
  description: string;
  location: string;
  country: string;
  isIndiaOrRemote: boolean;
  workplaceType: WorkplaceType;
  employmentType: EmploymentType;
  experienceMin: number | null;
  experienceMax: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
  softSkills: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  stipend: number | null;
  currency: SalaryCurrency | null;
  salaryFrequency: SalaryFrequency | null;
  salaryVisible: boolean;
  applicationUrl: string | null;
  sourceUrl: string | null;
  postedAtMs: number | null;
  applicationDeadlineMs: number | null;
  lastVerifiedAtMs: number | null;
  vacancies: number;
  /** Original recruiter JobPostingRecord or adapted external record for deterministic matching */
  matchCandidateRecord: JobPostingRecord;
}

export interface InAppJobNotification {
  id: string;
  jobId: string;
  title: string;
  companyName: string;
  sourceLabel: string;
  location: string;
  matchScore: number | null;
  postedAtMs: number | null;
  reason: string;
}

export interface JobRecommendationItem {
  job: PublicExternalJobDto;
  matchScore: number | null;
  compatibilityBand: CompatibilityBand | null;
  matchedSkills: string[];
  missingSkills: string[];
  preferenceMatchReasons: string[];
  isNewToday: boolean;
}

export interface ExternalJobsApiResponse {
  jobs: PublicExternalJobDto[];
  totalCount: number;
  activeCount: number;
  newTodayCount: number;
  lastSuccessfulSyncAtMs: number | null;
  isStaleWarning: boolean;
  initialSyncRequired?: boolean;
  syncStatusNote?: string | null;
  schedulerMode?: 'manual_trigger_only' | 'cloud_cron_configured';
  sources: JobSourceConfigRecord[];
  officialSearchLinks: OfficialPlatformSearchLink[];
}

export interface JobSyncStatusApiResponse {
  isAdmin: boolean;
  adminAuthMode?: 'custom_claim' | 'owner_allowlist' | 'none';
  schedulerMode: 'manual_trigger_only' | 'cloud_cron_configured';
  schedulerNote: string;
  timezone: 'Asia/Kolkata';
  cadenceWindowsIst: string[];
  emailDigestStatus: {
    smtpConfigured: boolean;
    note: string;
  };
  lastSuccessfulSyncAtMs: number | null;
  activeExternalJobsCount: number;
  staleOrExpiredCount: number;
  sources: JobSourceConfigRecord[];
  recentLogs: JobSyncLogRecord[];
}

// ---------------------------------------------------------------------------
// Stage 3.5: Advanced Job Application System, Lifecycle Tracking & Notifications
// ---------------------------------------------------------------------------

export {
  APPLICATION_STATUSES,
  ACTIVE_APPLICATION_STATUSES,
  TERMINAL_APPLICATION_STATUSES,
  APPLICATION_AVAILABILITY_OPTIONS,
  INTERVIEW_MODES,
  RESUME_REFERENCE_MODES,
  EXTERNAL_APPLICATION_STATUSES,
  NOTIFICATION_CATEGORIES,
  MAX_APPLICATION_RESUME_BYTES,
  MAX_APPLICATION_RESUME_BASE64_LENGTH,
  APPLICATION_FIELD_LIMITS,
  RECRUITER_STATUS_TRANSITIONS,
  canRecruiterTransitionStatus,
  canStudentWithdrawApplication,
  buildInternalApplicationId,
  buildExternalTrackingId,
  evaluateMandatoryJobEligibility,
  normalizeApplicationSkillsInput,
  type ApplicationStatus,
  type ApplicationAvailability,
  type InterviewMode,
  type ResumeReferenceMode,
  type ExternalApplicationStatus,
  type NotificationCategory,
  type EligibilityValidationResult,
  type ExternalTrackingPayload,
} from '../schemas/applicationSchema.ts';

import type {
  ApplicationAvailability,
  ApplicationStatus,
  ExternalApplicationStatus,
  InterviewMode,
  NotificationCategory,
  ResumeReferenceMode,
} from '../schemas/applicationSchema.ts';

export interface InterviewSchedule {
  roundLabel: string;
  scheduledAtMs: number;
  mode: InterviewMode;
  meetingUrlOrLocation: string;
  interviewerNotes: string;
}

export interface ApplicantDetails {
  fullName: string;
  email: string;
  contactNumber: string;
  university: string;
  degreeSpecialization: string;
  graduationYear: number;
  relevantSkills: string[];
  portfolioUrl: string;
  githubUrl: string;
  linkedInUrl: string;
  availability: ApplicationAvailability;
  consentSharedWithRecruiter: true;
}

export interface ApplicationResumeReference {
  mode: ResumeReferenceMode;
  fileName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  resumeAnalysisId: string | null;
  resumeScore: number | null;
  targetRole: string | null;
  hasPrivateFile: boolean;
}

export interface ApplicationStatusHistoryEntry {
  status: ApplicationStatus;
  changedByUid: string;
  changedByRole: 'student' | 'recruiter';
  changedAtMs: number;
  note: string;
}

export interface ApplicationEligibilitySummary {
  passedMandatoryChecks: boolean;
  advisoryNotes: string[];
}

export interface JobApplicationRecord {
  applicationId: string;
  jobId: string;
  recruiterId: string;
  studentId: string;
  jobTitle: string;
  companyName: string;
  location: string;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  applicationDeadlineMs: number | null;
  applicantDetails: ApplicantDetails;
  resumeReference: ApplicationResumeReference;
  coverLetter: string;
  compatibilityScore: number | null;
  eligibilitySummary: ApplicationEligibilitySummary;
  status: ApplicationStatus;
  recruiterNotes: string;
  interviewSchedule?: InterviewSchedule | null;
  statusHistory: ApplicationStatusHistoryEntry[];
  submittedAtMs: number | null;
  updatedAtMs: number | null;
}

export interface PrivateApplicationResumeDoc {
  applicationId: string;
  studentId: string;
  recruiterId: string;
  fileName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  contentBase64: string;
  createdAtMs: number;
}

export interface ExternalTrackedApplicationRecord {
  applicationId: string;
  uid: string;
  jobId: string;
  source: ExternalJobSourceProvider;
  sourceLabel: string;
  jobTitle: string;
  companyName: string;
  location: string;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  applicationUrl: string;
  status: ExternalApplicationStatus;
  notes: string;
  redirectedAtMs: number | null;
  appliedAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AppNotificationRecord {
  notificationId: string;
  recipientUid: string;
  actorUid: string;
  category: NotificationCategory;
  title: string;
  message: string;
  applicationId: string | null;
  jobId: string | null;
  relatedStatus: ApplicationStatus | null;
  actionPath: string;
  read: boolean;
  readAtMs: number | null;
  createdAtMs: number;
  sourceLabel?: string | null;
  deadlineWindowDays?: number | null;
  persisted?: boolean;
}

export type DailyFeedCategoryId =
  | 'all'
  | 'new_today'
  | 'recently_discovered'
  | 'ai_recommended'
  | 'fresher'
  | 'graduate_trainee'
  | 'internships'
  | 'off_campus'
  | 'remote'
  | 'upcoming_deadlines'
  | 'saved';

export interface PersonalizedFeedItem {
  job: UnifiedStudentJobItem;
  discoveredAtMs: number | null;
  isNewlyPostedToday: boolean;
  isRecentlyDiscovered: boolean;
  isFresherRole: boolean;
  isGraduateTrainee: boolean;
  isInternship: boolean;
  isOffCampusDrive: boolean;
  isRemote: boolean;
  hasUpcomingDeadline: boolean;
  daysUntilDeadline: number | null;
  isSaved: boolean;
  matchScore: number | null;
  compatibilityBand: CompatibilityBand | null;
  personalizedScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  whyRecommended: string[];
  eligibilityConcerns: string[];
}

export interface PersonalizedJobDigest {
  frequency: 'daily' | 'weekly' | 'off';
  periodLabel: string;
  generatedAtMs: number;
  newlyDiscoveredMatchingJobs: PersonalizedFeedItem[];
  relevantInternships: PersonalizedFeedItem[];
  fresherOpportunities: PersonalizedFeedItem[];
  upcomingDeadlines: Array<{
    jobId: string;
    title: string;
    companyName: string;
    origin: 'recruiter' | 'external';
    sourceLabel: string;
    deadlineMs: number;
    daysRemaining: number;
    reminderWindow: 1 | 3 | 7 | null;
    actionPath: string;
  }>;
  topRecommendedJobs: PersonalizedFeedItem[];
  suggestedPrepActivities: string[];
  emailDeliveryStatus: {
    enabledByUser: boolean;
    smtpConfigured: boolean;
    delivered: boolean;
    note: string;
  };
}

export interface DailyJobFeedResponse {
  items: PersonalizedFeedItem[];
  counts: Record<DailyFeedCategoryId, number>;
  digest: PersonalizedJobDigest;
  liveNotifications: AppNotificationRecord[];
  hasResumeAnalysis: boolean;
  hasPreferences: boolean;
  lastSuccessfulSyncAtMs: number | null;
  isStaleWarning: boolean;
  schedulerMode: 'manual_trigger_only' | 'cloud_cron_configured';
  schedulerNote: string;
  timezone: 'Asia/Kolkata';
  cadenceWindowsIst: string[];
  sources: JobSourceConfigRecord[];
  officialSearchLinks: OfficialPlatformSearchLink[];
  notificationPersistenceMode: 'trusted_service_account' | 'live_computed_pending_scheduler';
}

// ---------------------------------------------------------------------------
// Stage 3.6: Professional Recruitment Marketplace, Universal Profile, Campus Drives & Governance
// ---------------------------------------------------------------------------

export {
  MARKETPLACE_CATEGORY_TABS,
  CGPA_SCALES,
  CAMPUS_DRIVE_TYPES,
  CAMPUS_DRIVE_STATUSES,
  CAMPUS_STAGE_MODES,
  CAMPUS_REGISTRATION_STATUSES,
  RECRUITER_VERIFICATION_STATUSES,
  AI_ASSISTANT_FOCUS_AREAS,
  type MarketplaceCategoryId,
  type CgpaScale,
  type CampusDriveType,
  type CampusDriveStatus,
  type CampusStageMode,
  type CampusRegistrationStatus,
  type RecruiterVerificationStatus,
  type AiAssistantFocusArea,
  type AcademicProjectItem,
  type InternshipExperienceItem,
  type CampusDriveStageSchedule,
  type UniversalStudentProfileInput,
  type CampusPlacementDriveInput,
} from '../schemas/marketplaceSchema.ts';

import type {
  AcademicProjectItem,
  AiAssistantFocusArea,
  CampusDriveStageSchedule,
  CampusDriveStatus,
  CampusDriveType,
  CampusRegistrationStatus,
  CgpaScale,
  InternshipExperienceItem,
  RecruiterVerificationStatus,
} from '../schemas/marketplaceSchema.ts';

export interface UniversalStudentProfileRecord {
  uid: string;
  fullName: string;
  email: string;
  contactNumber: string;
  location: string;
  university: string;
  degreeSpecialization: string;
  graduationYear: number | null;
  cgpa: number | null;
  cgpaScale: CgpaScale;
  technicalSkills: string[];
  softSkills: string[];
  academicProjects: AcademicProjectItem[];
  certifications: string[];
  internshipExperience: InternshipExperienceItem[];
  preferredResumeAnalysisId: string | null;
  portfolioUrl: string;
  githubUrl: string;
  linkedInUrl: string;
  preferredRoles: string[];
  preferredLocations: string[];
  availability: ApplicationAvailability;
  updatedAtMs: number;
}

export interface CampusPlacementDriveRecord {
  driveId: string;
  coordinatorUid: string;
  coordinatorEmail: string;
  companyName: string;
  title: string;
  driveType: CampusDriveType;
  location: string;
  workplaceType: WorkplaceType;
  employmentType: EmploymentType;
  eligibleDepartments: string[];
  graduationBatches: number[];
  minCgpa: number | null;
  registrationDeadlineMs: number;
  placementStages: string[];
  scheduledStages?: CampusDriveStageSchedule[];
  compensationVisible: boolean;
  compensationSummary: string;
  requiredSkills: string[];
  description: string;
  officialRegistrationUrl: string;
  status: CampusDriveStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CampusDriveRegistrationRecord {
  registrationId: string;
  driveId: string;
  coordinatorUid: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  university: string;
  degreeSpecialization: string;
  graduationYear: number;
  cgpa: number | null;
  cgpaScale: CgpaScale;
  driveTitle: string;
  companyName: string;
  status: CampusRegistrationStatus;
  stageNote: string;
  registeredAtMs: number;
  updatedAtMs: number;
}

export interface CampusPlacementAnalyticsSummary {
  totalDrives: number;
  activeDrives: number;
  totalRegistrations: number;
  shortlistedCount: number;
  scheduledCount: number;
  selectedCount: number;
  withdrawnCount: number;
  byCompany: Array<{
    companyName: string;
    drivesCount: number;
    registrationsCount: number;
    selectedCount: number;
  }>;
}

export interface RecruiterVerificationRecord {
  recruiterUid: string;
  companyName: string;
  status: RecruiterVerificationStatus;
  verificationNote: string;
  reviewedByUid: string;
  reviewedAtMs: number;
  updatedAtMs: number;
}

export interface AdminAuditLogRecord {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action:
    | 'provider_config_updated'
    | 'job_sync_executed'
    | 'coordinator_granted'
    | 'coordinator_revoked'
    | 'recruiter_verified'
    | 'recruiter_rejected'
    | 'recruiter_pending'
    | 'internal_job_moderated'
    | 'external_job_moderated';
  targetType: 'job_source' | 'coordinator' | 'recruiter' | 'internal_job' | 'external_job';
  targetId: string;
  summary: string;
  createdAtMs: number;
}

export interface AdminUserSummary {
  uid: string;
  fullName: string;
  email: string;
  role: UserRole;
  institution: string;
  companyName: string;
  isPlacementCoordinator?: boolean;
  verificationStatus?: RecruiterVerificationStatus | null;
  createdAtMs: number | null;
}

export interface AdminModerationJobSummary {
  jobId: string;
  kind: 'internal' | 'external';
  title: string;
  companyName: string;
  location: string;
  status: string;
  ownerOrSourceLabel: string;
  updatedAtMs: number | null;
  moderationReason?: string | null;
}

export interface AdminSystemHealthReport {
  checkedAtMs: number;
  projectId: string;
  databaseId: string;
  geminiConfigured: boolean;
  firestoreRestReachable: boolean;
  firestoreRestStatus: string;
  adminCredentialMode: string;
  schedulerMode: 'manual_trigger_only' | 'cloud_cron_configured';
  enabledProvidersCount: number;
  connectedProvidersCount: number;
  activeExternalJobsCount: number;
  totalUsersSampled: number;
  totalInternalJobsSampled: number;
}

export interface RecruiterWorkspaceSettingsRecord {
  uid: string;
  emailAlertsEnabled: boolean;
  newApplicationAlerts: boolean;
  interviewReminderAlerts: boolean;
  defaultWorkplaceType: WorkplaceType;
  defaultLocation: string;
  hiringGuidelines: string;
  updatedAtMs: number;
}

export interface PlacementCoordinatorRecord {
  uid: string;
  email: string;
  fullName: string;
  institution: string;
  grantedByUid: string;
  grantedAtMs: number;
}

export interface AiApplicationAssistantQuestionPrep {
  question: string;
  guidance: string;
  sampleAnswer: string;
}

export interface AiApplicationAssistantRequest {
  targetType: 'internal' | 'external' | 'campus';
  jobId: string;
  resumeAnalysisId?: string;
  focusAreas?: AiAssistantFocusArea[];
  customPromptNote?: string;
  jobSnapshot?: {
    title: string;
    companyName: string;
    location: string;
    workplaceType: WorkplaceType;
    employmentType: EmploymentType;
    requiredSkills: string[];
    description: string;
  };
}

export interface AiApplicationAssistantResponse {
  jobTitle: string;
  companyName: string;
  deterministicSummary: {
    readinessScore: number;
    eligibilityPassed: boolean;
    eligibilityNotes: string[];
    matchedSkills: string[];
    missingSkills: string[];
  };
  summaryHeadline: string;
  tailoredResumeHighlights: string[];
  coverLetterDraft: string;
  likelyApplicationQuestions: AiApplicationAssistantQuestionPrep[];
  interviewPrepRecommendations: string[];
  groundedNotice: string;
}

// ---------------------------------------------------------------------------
// Module 04, Stage 4.1: Advanced AI Mock Interview Dashboard
// ---------------------------------------------------------------------------

export {
  MOCK_INTERVIEW_ADVISORY_NOTICE,
  MOCK_INTERVIEW_CATEGORIES,
  MOCK_INTERVIEW_CATEGORY_METADATA,
  MOCK_INTERVIEW_ROLES,
  MOCK_INTERVIEW_EXPERIENCE_LEVELS,
  MOCK_INTERVIEW_DIFFICULTIES,
  MOCK_INTERVIEW_QUESTION_COUNTS,
  MOCK_INTERVIEW_DURATIONS_MINUTES,
  MOCK_INTERVIEW_LANGUAGES,
  MOCK_INTERVIEW_READINESS_LEVELS,
  MOCK_INTERVIEW_VERDICTS,
  type MockInterviewCategory,
  type MockInterviewCategoryMeta,
  type MockInterviewRole,
  type MockInterviewExperienceLevel,
  type MockInterviewDifficulty,
  type MockInterviewQuestionCount,
  type MockInterviewDurationMinutes,
  type MockInterviewLanguage,
  type MockInterviewReadinessLevel,
  type MockInterviewVerdict,
  type MockInterviewConfig,
  type MockInterviewContextSummary,
  type MockInterviewGenerateRequest,
  type MockInterviewQuestion,
  type MockInterviewSubmittedAnswer,
  type MockInterviewEvaluateRequest,
  type MockInterviewQuestionFeedback,
  type MockInterviewCompetencyScore,
  type MockInterviewEvaluation,
} from '../schemas/mockInterviewSchema.ts';

import type {
  MockInterviewCategory,
  MockInterviewCompetencyScore,
  MockInterviewDifficulty,
  MockInterviewDurationMinutes,
  MockInterviewExperienceLevel,
  MockInterviewLanguage,
  MockInterviewQuestionCount,
  MockInterviewQuestionFeedback,
  MockInterviewReadinessLevel,
  MockInterviewRole,
} from '../schemas/mockInterviewSchema.ts';

export interface MockInterviewSessionRecord {
  sessionId: string;
  uid: string;
  category: MockInterviewCategory;
  targetRole: MockInterviewRole;
  customRoleTitle: string;
  effectiveRole: string;
  experienceLevel: MockInterviewExperienceLevel;
  difficulty: MockInterviewDifficulty;
  questionCount: MockInterviewQuestionCount;
  answeredCount: number;
  durationMinutes: MockInterviewDurationMinutes;
  elapsedSeconds: number;
  language: MockInterviewLanguage;
  companyName: string;
  sourceResumeAnalysisId: string | null;
  sourceSkillGapAnalysisId: string | null;
  sourceSavedJobId: string | null;
  sourceSavedJobTitle: string;
  overallScore: number;
  readinessAssessment: MockInterviewReadinessLevel;
  overallSummary: string;
  strongestCompetencies: string[];
  areasForImprovement: string[];
  recommendedNextSteps: string[];
  competencyScores: MockInterviewCompetencyScore[];
  questionFeedback: MockInterviewQuestionFeedback[];
  advisoryNotice: string;
  createdAtMs: number;
  createdAt?: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Module 04, Stage 4.4: Advanced Aptitude & Placement Assessment Platform
// ---------------------------------------------------------------------------

export {
  ASSESSMENT_CATEGORIES,
  QUANTITATIVE_APTITUDE_TOPICS,
  LOGICAL_REASONING_TOPICS,
  VERBAL_ABILITY_TOPICS,
  DATA_INTERPRETATION_TOPICS,
  TECHNICAL_MCQ_TOPICS,
  MIXED_PLACEMENT_TOPICS,
  TOPICS_BY_ASSESSMENT_CATEGORY,
  ALL_ASSESSMENT_TOPICS,
  ASSESSMENT_DIFFICULTIES,
  ASSESSMENT_LANGUAGES,
  ASSESSMENT_QUESTION_COUNTS,
  ASSESSMENT_DURATIONS_MINUTES,
  ASSESSMENT_MODES,
  NEGATIVE_MARK_RATIOS,
  COMPANY_ORIENTED_PRESETS,
  COMPANY_PRESET_DETAILS,
  COMPANY_PRACTICE_DISCLAIMER,
  TARGET_ASSESSMENT_ROLES,
  ASSESSMENT_STATUSES,
  QUESTION_OPTION_IDS,
  QUESTION_SUBTYPES,
  STUDY_PLAN_PRESETS,
  toStudentSafeAssessmentQuestion,
  normalizeAssessmentQuestionFingerprint,
  verifyAssessmentQuestionConsistency,
  computeDeterministicAssessmentScore,
  type AssessmentCategory,
  type AssessmentDifficulty,
  type AssessmentLanguage,
  type AssessmentQuestionCount,
  type AssessmentDurationMinutes,
  type AssessmentMode,
  type NegativeMarkRatio,
  type CompanyOrientedPreset,
  type AssessmentStatus,
  type QuestionOptionId,
  type QuestionSubType,
  type StudyPlanPreset,
  type AssessmentConfig,
  type DataInterpretationVisual,
  type AssessmentQuestionOption,
  type AssessmentQuestion,
  type StudentAssessmentQuestion,
  type AssessmentResponseInput,
  type AssessmentGenerateRequest,
  type AssessmentGenerateApiResponse,
  type AssessmentVerifyPracticeApiResponse,
  type TopicPerformanceBreakdown,
  type DifficultyPerformanceBreakdown,
  type AssessmentQuestionReviewItem,
  type DeterministicAssessmentMetrics,
  type AssessmentSubmitApiResponse,
  type AssessmentStudyPlanRequest,
  type AssessmentStudyPlanDay,
  type AssessmentStudyPlanData,
} from '../schemas/assessmentSchema.ts';

import type {
  AssessmentConfig,
  AssessmentQuestionReviewItem,
  AssessmentStatus,
  AssessmentStudyPlanData,
  DeterministicAssessmentMetrics,
  QuestionOptionId,
  StudentAssessmentQuestion,
  StudyPlanPreset,
} from '../schemas/assessmentSchema.ts';

export interface AssessmentSessionRecord {
  sessionId: string;
  uid: string;
  title: string;
  config: AssessmentConfig;
  effectiveCompanyLabel: string;
  status: AssessmentStatus;
  startedAtMs: number;
  deadlineAtMs: number;
  submittedAtMs: number | null;
  updatedAtMs: number;
  elapsedSeconds: number;
  currentQuestionIndex: number;
  questions: StudentAssessmentQuestion[];
  sealedAnswerKey: string;
  timedOut: boolean;
  reportId: string | null;
  createdAt?: Timestamp | null;
}

export interface AssessmentResponseRecord {
  questionId: string;
  sessionId: string;
  uid: string;
  selectedOptionId: QuestionOptionId | null;
  markedForReview: boolean;
  timeSpentSec: number;
  answeredAtMs: number | null;
  updatedAtMs: number;
}

export interface AssessmentReportRecord {
  reportId: string;
  sessionId: string;
  uid: string;
  title: string;
  config: AssessmentConfig;
  effectiveCompanyLabel: string;
  status: 'submitted' | 'expired';
  timedOut: boolean;
  startedAtMs: number;
  submittedAtMs: number;
  metrics: DeterministicAssessmentMetrics;
  questionReviews: AssessmentQuestionReviewItem[];
  createdAt?: Timestamp | null;
}

export interface BookmarkedQuestionRecord {
  bookmarkId: string;
  questionId: string;
  uid: string;
  sourceReportId: string;
  assessmentTitle: string;
  category: AssessmentConfig['category'];
  topic: string;
  difficulty: AssessmentConfig['difficulty'];
  questionText: string;
  passageText: string;
  codeSnippet: string;
  options: Array<{ id: QuestionOptionId; text: string }>;
  correctOptionId: QuestionOptionId;
  detailedSolution: string;
  formula: string;
  explanation: string;
  localizedExplanation: string;
  alternativeMethod: string;
  userNote: string;
  bookmarkedAtMs: number;
  createdAt?: Timestamp | null;
}

export interface AssessmentStudyPlanRecord {
  planId: string;
  uid: string;
  sourceReportId: string;
  targetRole: string;
  category: AssessmentConfig['category'];
  preset: StudyPlanPreset;
  durationDays: number;
  plan: AssessmentStudyPlanData;
  completedDays: number[];
  createdAtMs: number;
  updatedAtMs: number;
  createdAt?: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Module 04, Stage 4.5: Placement Readiness & Career Intelligence Dashboard
// ---------------------------------------------------------------------------

export {
  PLACEMENT_READINESS_ADVISORY_NOTICE,
  READINESS_DIMENSION_IDS,
  READINESS_TIERS,
  DIMENSION_STATUS_VALUES,
  type ReadinessDimensionId,
  type ReadinessTier,
  type ReadinessDimensionStatus,
  type ReadinessSignalFact,
  type ReadinessDimensionSummary,
  type PlacementReadinessInsightRequest,
  type CrossModuleCorrelationItem,
  type ReadinessSprintAction,
  type PlacementReadinessAiInsights,
  type PlacementReadinessApiResponse,
} from '../schemas/placementReadinessSchema.ts';

export {
  CAREER_ASSISTANT_CATEGORIES,
  CAREER_ASSISTANT_LANGUAGES,
  CAREER_STUDY_PLAN_PRESETS,
  CAREER_ASSISTANT_ADVISORY_NOTICE,
  type CareerAssistantCategory,
  type CareerAssistantLanguage,
  type CareerStudyPlanPreset,
  type CareerContextFact,
  type CareerAssistantSelectedContext,
  type CareerAssistantTurnInput,
  type CareerAssistantChatRequest,
  type CareerAssistantChatApiResponse,
  type CareerAssistantMessage,
  type CareerStudyPlanRequest,
  type CareerStudyPlanTask,
  type CareerStudyPlanDay,
  type CareerStudyPlanMilestone,
  type CareerStudyPlanData,
  type CareerStudyPlanApiResponse,
} from '../schemas/careerAssistantSchema.ts';

import type {
  CareerAssistantCategory,
  CareerAssistantLanguage,
  CareerAssistantMessage,
  CareerStudyPlanData,
  CareerStudyPlanPreset,
} from '../schemas/careerAssistantSchema.ts';

export interface CareerAssistantThreadRecord {
  threadId: string;
  uid: string;
  title: string;
  category: CareerAssistantCategory;
  language: CareerAssistantLanguage;
  targetRole: string;
  messages: CareerAssistantMessage[];
  messageCount: number;
  lastMessagePreview: string;
  createdAtMs: number;
  updatedAtMs: number;
  createdAt?: Timestamp | null;
}

export interface CareerStudyPlanRecord {
  planId: string;
  uid: string;
  title: string;
  targetRole: string;
  preset: CareerStudyPlanPreset;
  durationDays: number;
  dailyAvailableHours: number;
  language: CareerAssistantLanguage;
  linkedRoadmapId: string | null;
  linkedRoadmapTitle: string | null;
  plan: CareerStudyPlanData;
  completedTaskIds: string[];
  completedMilestoneIds: string[];
  createdAtMs: number;
  updatedAtMs: number;
  createdAt?: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Module 04, Stage 4.5: Coding Interview & Online Coding Practice Platform
// ---------------------------------------------------------------------------

export {
  CODING_LANGUAGES,
  CODE_ONLY_LANGUAGES,
  CODING_LANGUAGE_LABELS,
  CODING_DIFFICULTIES,
  CODING_TOPIC_GROUPS,
  PROGRAMMING_FUNDAMENTAL_TOPICS,
  DATA_STRUCTURE_TOPICS,
  ALGORITHM_TOPICS,
  ADDITIONAL_PLACEMENT_TOPICS,
  ALL_CODING_TOPICS,
  CODING_PRACTICE_MODES,
  CODING_MODE_LABELS,
  CODING_SUBMISSION_STATUSES,
  CODING_COMPANY_PRESETS,
  CODING_COMPANY_PRACTICE_DISCLAIMER,
  CODING_AI_ADVISORY_NOTICE,
  CODING_STUDY_PLAN_PRESETS,
  COMPLEXITY_REFERENCE_CATALOG,
  type CodingLanguage,
  type CodeOnlyLanguage,
  type CodingDifficulty,
  type CodingTopicGroup,
  type CodingTopic,
  type CodingPracticeMode,
  type CodingSubmissionStatus,
  type CodingCompanyPreset,
  type CodingStudyPlanPreset,
  type ComplexityGuideEntry,
  type CodingTestCase,
  type CodingExample,
  type SqlSchemaTableDoc,
  type CodingProblemPublic,
  type CodingProblemSecret,
  type TestCaseExecutionResult,
  type CodingRunRequest,
  type CodingRunResponse,
  type CodingSubmitRequest,
  type CodingSubmitResponse,
  type CodingHintRequest,
  type CodingHintResponse,
  type CodingReviewRequest,
  type CodingAiReview,
  type CodingCompanyPracticeRequest,
  type CodingAssessmentStartRequest,
  type CodingStudyPlanRequest,
  type CodingStudyPlanDay,
  type CodingStudyPlanData,
  type AdminCodingProblemInput,
  type CodingProblemIssueInput,
  type ExecutionProviderStatus,
} from '../schemas/codingSchema.ts';

import type {
  CodingAiReview,
  CodingCompanyPreset,
  CodingDifficulty,
  CodingLanguage,
  CodingPracticeMode,
  CodingProblemPublic,
  CodingStudyPlanData,
  CodingStudyPlanPreset,
  CodingSubmissionStatus,
} from '../schemas/codingSchema.ts';

export interface CodingSubmissionRecord {
  submissionId: string;
  uid: string;
  problemId: string;
  problemTitle: string;
  topicGroup: string;
  topicTags: string[];
  difficulty: CodingDifficulty;
  language: CodingLanguage;
  mode: CodingPracticeMode;
  code: string;
  status: CodingSubmissionStatus;
  passedTests: number;
  totalTests: number;
  executionTimeMs: number;
  memoryKb: number | null;
  compileError: string;
  runtimeError: string;
  aiReview: CodingAiReview | null;
  assessmentId: string | null;
  submittedAtMs: number;
  createdAt?: Timestamp | null;
}

export interface CodingDraftRecord {
  draftId: string;
  uid: string;
  problemId: string;
  language: CodingLanguage;
  code: string;
  customInput: string;
  updatedAtMs: number;
}

export interface CodingProgressRecord {
  progressId: string;
  uid: string;
  problemId: string;
  problemTitle: string;
  topicGroup: string;
  topicTags: string[];
  difficulty: CodingDifficulty;
  status: 'attempted' | 'solved';
  attemptsCount: number;
  successfulSubmissionsCount: number;
  bestExecutionTimeMs: number | null;
  lastLanguage: CodingLanguage;
  firstAttemptAtMs: number;
  lastAttemptAtMs: number;
  solvedAtMs: number | null;
}

export interface CodingAssessmentSessionRecord {
  assessmentId: string;
  uid: string;
  title: string;
  companyPreset: CodingCompanyPreset;
  customCompanyName: string;
  difficultyFilter: CodingDifficulty | 'Mixed';
  problems: CodingProblemPublic[];
  sealedExamKey: string;
  durationMinutes: number;
  startedAtMs: number;
  deadlineAtMs: number;
  submittedAtMs: number | null;
  status: 'in_progress' | 'submitted' | 'expired';
  timedOut: boolean;
  submissionIdsByProblem: Record<string, string>;
  solvedProblemIds: string[];
  overallScorePct: number | null;
  updatedAtMs: number;
  createdAt?: Timestamp | null;
}

export interface CodingReportRecord {
  reportId: string;
  uid: string;
  title: string;
  assessmentId: string | null;
  mode: CodingPracticeMode;
  totalAttempted: number;
  problemsSolved: number;
  totalSubmissions: number;
  successfulSubmissions: number;
  acceptanceRate: number;
  preferredLanguage: CodingLanguage | null;
  scorePct: number | null;
  summaryNote: string;
  createdAtMs: number;
  createdAt?: Timestamp | null;
}

export interface CodingStudyPlanRecord {
  planId: string;
  uid: string;
  targetRole: string;
  preset: CodingStudyPlanPreset;
  durationDays: number;
  preferredLanguage: CodingLanguage;
  plan: CodingStudyPlanData;
  completedDays: number[];
  createdAtMs: number;
  updatedAtMs: number;
  createdAt?: Timestamp | null;
}

export interface CodingProblemIssueRecord {
  issueId: string;
  uid: string;
  reporterEmail: string;
  problemId: string;
  problemTitle: string;
  category:
    | 'Incorrect Test Case'
    | 'Unclear Statement'
    | 'Starter Code Issue'
    | 'Wrong Constraint'
    | 'Other';
  description: string;
  status: 'open' | 'reviewed' | 'resolved';
  adminNotes: string;
  createdAtMs: number;
  updatedAtMs: number;
}




