import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileSearch,
  Filter,
  Globe,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ExternalApplicationTrackerModal } from '../../components/applications/ExternalApplicationTrackerModal';
import { InternalApplicationModal } from '../../components/applications/InternalApplicationModal';
import { MatchDetailPanel } from '../../components/jobMatch/MatchDetailPanel';
import { formatCompensationSummary } from '../../components/recruiter/JobPreviewCard';
import {
  classifyFirebaseError,
  getFirebaseErrorLabel,
  mapFirebaseError,
} from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  EXTERNAL_SOURCE_PROVIDERS,
  JOB_SOURCE_LABELS,
  isExternalJobActiveAndUnexpired,
  isSafeExternalHttpUrl,
  toJobPostingRecordFromExternal,
} from '../../schemas/externalJobSchema';
import {
  EMPTY_STUDENT_MATCHING_PREFERENCES,
  evaluateDeterministicJobMatch,
} from '../../schemas/jobMatchSchema';
import { EDUCATION_LEVELS, EMPLOYMENT_TYPES, WORKPLACE_TYPES } from '../../schemas/jobSchema';
import {
  isCampusDriveActiveAndOpen,
  toJobPostingRecordFromCampusDrive,
} from '../../schemas/marketplaceSchema';
import { applicationService } from '../../services/applicationService';
import { campusDriveService } from '../../services/campusDriveService';
import {
  ExternalJobApiError,
  externalJobService,
} from '../../services/externalJobService';
import {
  JobMatchServiceError,
  SavedMatchStatus,
  computeMatchRecordStatus,
  findReusableSavedMatch,
  formatJobMatchFirestoreError,
  isJobMatchPermissionError,
  jobMatchService,
} from '../../services/jobMatchService';
import { jobService } from '../../services/jobService';
import { resumeService } from '../../services/resumeService';
import { savedJobService } from '../../services/savedJobService';
import {
  AiMatchExplanation,
  CampusPlacementDriveRecord,
  DeterministicJobMatchResult,
  EducationLevel,
  EmploymentType,
  ExternalJobsApiResponse,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
  JobMatchAnalysisRecord,
  JobPostingRecord,
  JobSourceProvider,
  MATCH_ADVISORY_DISCLAIMER,
  PublicExternalJobDto,
  ResumeAnalysisRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
  StudentMatchingPreferences,
  WorkplaceType,
} from '../../types';
import { ROUTES } from '../../utils/routes';

const PAGE_SIZE = 6;

type MatchPortalTab = 'recommended' | 'history';
type MatchSortOrder = 'score_desc' | 'deadline_soonest' | 'newest';
type ScoreThreshold = 'all' | '85' | '70' | '50';
type SourceFilterValue =
  | 'all'
  | 'internal'
  | 'external_all'
  | 'campus'
  | JobSourceProvider;

interface CategorizedAlert {
  title: string;
  message: string;
}

interface EvaluatedJobCandidate {
  origin: 'internal' | 'external' | 'campus';
  sourceKey: JobSourceProvider | 'campus_drive';
  sourceLabel: string;
  attributionText: string;
  job: JobPostingRecord;
  match: DeterministicJobMatchResult;
  postedAtMs: number | null;
  deadlineMs: number | null;
  applicationUrl: string | null;
  compensationText: string;
  experienceText: string;
  externalJob: PublicExternalJobDto | null;
  campusDrive: CampusPlacementDriveRecord | null;
}

function getPreferencesStorageKey(uid: string): string {
  return `talentiq_match_prefs_${uid}`;
}

function loadStoredPreferences(uid: string): StudentMatchingPreferences {
  if (!uid || typeof window === 'undefined') {
    return EMPTY_STUDENT_MATCHING_PREFERENCES;
  }
  try {
    const raw = window.localStorage.getItem(getPreferencesStorageKey(uid));
    if (!raw) return EMPTY_STUDENT_MATCHING_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<StudentMatchingPreferences>;
    return {
      preferredLocations: Array.isArray(parsed.preferredLocations)
        ? parsed.preferredLocations.filter((v): v is string => typeof v === 'string')
        : [],
      preferredWorkplaceTypes: Array.isArray(parsed.preferredWorkplaceTypes)
        ? parsed.preferredWorkplaceTypes.filter((v): v is WorkplaceType =>
            (WORKPLACE_TYPES as readonly string[]).includes(v),
          )
        : [],
      preferredEmploymentTypes: Array.isArray(parsed.preferredEmploymentTypes)
        ? parsed.preferredEmploymentTypes.filter((v): v is EmploymentType =>
            (EMPLOYMENT_TYPES as readonly string[]).includes(v),
          )
        : [],
      yearsOfExperience:
        typeof parsed.yearsOfExperience === 'number' &&
        Number.isFinite(parsed.yearsOfExperience) &&
        parsed.yearsOfExperience >= 0
          ? parsed.yearsOfExperience
          : null,
      graduationYear:
        typeof parsed.graduationYear === 'number' && Number.isInteger(parsed.graduationYear)
          ? parsed.graduationYear
          : null,
      highestEducation:
        typeof parsed.highestEducation === 'string' &&
        (EDUCATION_LEVELS as readonly string[]).includes(parsed.highestEducation)
          ? (parsed.highestEducation as EducationLevel)
          : '',
    };
  } catch {
    return EMPTY_STUDENT_MATCHING_PREFERENCES;
  }
}

function categorizeAiMatchError(error: unknown): CategorizedAlert {
  if (error instanceof JobMatchServiceError) {
    if (error.source === 'firestore' || error.isPermissionDenied) {
      return {
        title: 'Cloud Firestore Permission Error',
        message: error.message,
      };
    }
    if (error.source === 'auth') {
      return {
        title: 'Authentication Verification Required',
        message: error.message,
      };
    }
    if (error.source === 'network') {
      return {
        title: 'Server Connection Error',
        message: error.message,
      };
    }
    return {
      title: 'Gemini AI Match Explanation Error',
      message: error.message,
    };
  }

  if (isJobMatchPermissionError(error)) {
    const formatted = formatJobMatchFirestoreError(error);
    return {
      title: 'Cloud Firestore Permission Error',
      message: formatted.message,
    };
  }

  return {
    title: 'Gemini AI Match Explanation Error',
    message:
      error instanceof Error
        ? error.message
        : 'Unable to generate AI match explanation right now.',
  };
}

function getScoreTextStyle(score: number): string {
  if (score >= 85) return 'text-emerald-700';
  if (score >= 70) return 'text-indigo-700';
  if (score >= 50) return 'text-amber-700';
  return 'text-slate-700';
}

function getHistoryStatusLabel(status: SavedMatchStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'current':
      return {
        label: 'Up to Date',
        classes: 'border-emerald-200 bg-emerald-50 text-emerald-900',
      };
    case 'outdated':
      return {
        label: 'Outdated (Job or Resume Updated)',
        classes: 'border-amber-300 bg-amber-50 text-amber-950',
      };
    case 'job_closed_or_expired':
      return {
        label: 'Job Closed or Expired',
        classes: 'border-slate-300 bg-slate-100 text-slate-800',
      };
    case 'resume_deleted':
      return {
        label: 'Source Resume Deleted',
        classes: 'border-rose-200 bg-rose-50 text-rose-900',
      };
  }
}

function formatShortDateMs(ms: number | null | undefined, fallback: string): string {
  if (!ms || !Number.isFinite(ms)) return fallback;
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatExperienceSummary(
  minExp: number | null | undefined,
  maxExp: number | null | undefined,
): string {
  if (typeof minExp !== 'number' && typeof maxExp !== 'number') {
    return 'Not specified';
  }
  const lo = typeof minExp === 'number' ? minExp : 0;
  const hi = typeof maxExp === 'number' ? maxExp : lo;
  if (lo === 0 && hi === 0) return 'Fresher / 0 yrs';
  if (lo === 0 && hi <= 2) return `0–${hi} yrs (Entry)`;
  return `${lo}–${hi} yrs`;
}

export function StudentAiJobMatchingPage() {
  useDocumentTitle('AI Job Matching Engine — TalentIQ AI');
  const location = useLocation();
  const locationState = location.state as { preselectedJobId?: string } | null;

  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const isAdmin =
    firebaseUser?.email?.toLowerCase() === 'kavyasalannagari@gmail.com';

  const [resumeReports, setResumeReports] = useState<ResumeAnalysisRecord[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [publishedJobs, setPublishedJobs] = useState<JobPostingRecord[]>([]);
  const [externalJobs, setExternalJobs] = useState<PublicExternalJobDto[]>([]);
  const [externalJobsMeta, setExternalJobsMeta] = useState<Omit<
    ExternalJobsApiResponse,
    'jobs'
  > | null>(null);
  const [campusDrives, setCampusDrives] = useState<CampusPlacementDriveRecord[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJobRecord[]>([]);
  const [savedExternalJobs, setSavedExternalJobs] = useState<SavedExternalJobRecord[]>([]);
  const [savedMatchHistory, setSavedMatchHistory] = useState<JobMatchAnalysisRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [resumesError, setResumesError] = useState<CategorizedAlert | null>(null);
  const [jobsError, setJobsError] = useState<CategorizedAlert | null>(null);
  const [externalJobsWarning, setExternalJobsWarning] = useState<CategorizedAlert | null>(null);
  const [historyWarning, setHistoryWarning] = useState<CategorizedAlert | null>(null);

  const [preferences, setPreferences] = useState<StudentMatchingPreferences>(
    EMPTY_STUDENT_MATCHING_PREFERENCES,
  );
  const [locationPrefInput, setLocationPrefInput] = useState('');
  const [showPreferencesPanel, setShowPreferencesPanel] = useState(false);

  const [activeTab, setActiveTab] = useState<MatchPortalTab>('recommended');
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilterValue>('all');
  const [scoreThreshold, setScoreThreshold] = useState<ScoreThreshold>('all');
  const [workplaceFilter, setWorkplaceFilter] = useState<WorkplaceType | 'all'>('all');
  const [employmentFilter, setEmploymentFilter] = useState<EmploymentType | 'all'>('all');
  const [locationFilter, setLocationFilter] = useState('');
  const [sortOrder, setSortOrder] = useState<MatchSortOrder>('score_desc');
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedJobId, setSelectedJobId] = useState<string>(
    locationState?.preselectedJobId ?? '',
  );
  const [explanationCache, setExplanationCache] = useState<
    Record<string, AiMatchExplanation>
  >({});
  const [isGeneratingExplanation, setIsGeneratingExplanation] = useState(false);
  const [isSavingAnalysis, setIsSavingAnalysis] = useState(false);
  const [togglingBookmarkJobId, setTogglingBookmarkJobId] = useState<string | null>(null);
  const [aiError, setAiError] = useState<CategorizedAlert | null>(null);
  const [saveError, setSaveError] = useState<CategorizedAlert | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [studentApplications, setStudentApplications] = useState<
    JobApplicationRecord[]
  >([]);
  const [externalTrackedApps, setExternalTrackedApps] = useState<
    ExternalTrackedApplicationRecord[]
  >([]);
  const [applyingJob, setApplyingJob] = useState<JobPostingRecord | null>(null);
  const [trackingExternalJob, setTrackingExternalJob] =
    useState<PublicExternalJobDto | null>(null);

  const detailSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!uid) return;
    const loaded = loadStoredPreferences(uid);
    setPreferences(loaded);
    setLocationPrefInput(loaded.preferredLocations.join(', '));
  }, [uid]);

  const updateAndStorePreferences = useCallback(
    (next: StudentMatchingPreferences) => {
      setPreferences(next);
      if (uid && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            getPreferencesStorageKey(uid),
            JSON.stringify(next),
          );
        } catch {
          // Ignore storage quota issues cleanly.
        }
      }
    },
    [uid],
  );

  const loadWorkspaceData = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setResumesError(null);
    setJobsError(null);
    setExternalJobsWarning(null);
    setHistoryWarning(null);

    try {
      const [
        resumesRes,
        jobsRes,
        savedJobsRes,
        savedExtJobsRes,
        matchHistoryRes,
        appsRes,
        extTrackedRes,
        extJobsRes,
        campusRes,
      ] = await Promise.allSettled([
        resumeService.getResumeAnalysisHistory(uid),
        jobService.getPublishedJobsForStudents(),
        savedJobService.getSavedJobs(uid),
        typeof savedJobService.getSavedExternalJobs === 'function'
          ? savedJobService.getSavedExternalJobs(uid).catch(() => [])
          : Promise.resolve([] as SavedExternalJobRecord[]),
        jobMatchService.getSavedJobMatchHistory(uid),
        typeof applicationService.getStudentApplications === 'function'
          ? applicationService.getStudentApplications().catch(() => [])
          : Promise.resolve([] as JobApplicationRecord[]),
        typeof applicationService.listExternalTrackedApplications === 'function'
          ? applicationService.listExternalTrackedApplications(uid).catch(() => [])
          : Promise.resolve([] as ExternalTrackedApplicationRecord[]),
        typeof externalJobService.getExternalJobs === 'function'
          ? externalJobService.getExternalJobs({ limit: 200 })
          : Promise.resolve(null),
        typeof campusDriveService.listOpenCampusDrives === 'function'
          ? campusDriveService
              .listOpenCampusDrives()
              .then((res) => (Array.isArray(res?.drives) ? res.drives : []))
              .catch(() => [] as CampusPlacementDriveRecord[])
          : Promise.resolve([] as CampusPlacementDriveRecord[]),
      ]);

      if (resumesRes.status === 'fulfilled') {
        setResumeReports(resumesRes.value);
        setSelectedResumeId((prev) =>
          prev && resumesRes.value.some((r) => r.analysisId === prev)
            ? prev
            : resumesRes.value[0]?.analysisId ?? '',
        );
      } else {
        setResumeReports([]);
        setResumesError({
          title: getFirebaseErrorLabel(classifyFirebaseError(resumesRes.reason)),
          message: mapFirebaseError(resumesRes.reason),
        });
      }

      if (jobsRes.status === 'fulfilled') {
        setPublishedJobs(jobsRes.value);
      } else {
        setPublishedJobs([]);
        setJobsError({
          title: `Internal Jobs · ${getFirebaseErrorLabel(
            classifyFirebaseError(jobsRes.reason),
          )}`,
          message: mapFirebaseError(jobsRes.reason),
        });
      }

      if (savedJobsRes.status === 'fulfilled') {
        setSavedJobs(savedJobsRes.value);
      } else {
        setSavedJobs([]);
      }

      if (savedExtJobsRes.status === 'fulfilled') {
        setSavedExternalJobs(savedExtJobsRes.value);
      } else {
        setSavedExternalJobs([]);
      }

      if (matchHistoryRes.status === 'fulfilled') {
        setSavedMatchHistory(matchHistoryRes.value);
      } else {
        const formatted = formatJobMatchFirestoreError(matchHistoryRes.reason);
        setSavedMatchHistory([]);
        setHistoryWarning({
          title: formatted.isPermissionDenied
            ? 'Cloud Firestore Permission Error (Match History)'
            : 'Unable to Load Saved Match History',
          message: formatted.message,
        });
      }

      if (appsRes.status === 'fulfilled') {
        setStudentApplications(appsRes.value);
      }

      if (extTrackedRes.status === 'fulfilled') {
        setExternalTrackedApps(extTrackedRes.value);
      }

      if (extJobsRes.status === 'fulfilled' && extJobsRes.value) {
        const { jobs, ...meta } = extJobsRes.value;
        setExternalJobs(Array.isArray(jobs) ? jobs : []);
        setExternalJobsMeta(meta);
      } else if (extJobsRes.status === 'rejected') {
        setExternalJobs([]);
        setExternalJobsMeta(null);
        const reason = extJobsRes.reason;
        if (reason instanceof ExternalJobApiError || Boolean(firebaseUser)) {
          setExternalJobsWarning({
            title: 'External Job Feeds Notice',
            message:
              reason instanceof Error
                ? reason.message
                : 'Unable to fetch aggregated external job feeds right now.',
          });
        }
      } else {
        setExternalJobs([]);
        setExternalJobsMeta(null);
      }

      if (campusRes.status === 'fulfilled') {
        setCampusDrives(Array.isArray(campusRes.value) ? campusRes.value : []);
      } else {
        setCampusDrives([]);
      }
    } finally {
      setIsLoading(false);
    }
  }, [uid, firebaseUser, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const selectedResume = useMemo(
    () =>
      resumeReports.find((r) => r.analysisId === selectedResumeId) ??
      resumeReports[0] ??
      null,
    [resumeReports, selectedResumeId],
  );

  const activePublishedJobs = useMemo(
    () =>
      publishedJobs.filter(
        (job) => job.status === 'published' && job.effectiveStatus === 'published',
      ),
    [publishedJobs],
  );

  const activeExternalJobs = useMemo(() => {
    const now = Date.now();
    return externalJobs.filter((job) => isExternalJobActiveAndUnexpired(job, now));
  }, [externalJobs]);

  const activeCampusDrives = useMemo(() => {
    const now = Date.now();
    return campusDrives.filter((drive) => isCampusDriveActiveAndOpen(drive, now));
  }, [campusDrives]);

  // Unified JobPostingRecord list across external + campus for Saved Match History status checks
  const additionalLiveJobs = useMemo<JobPostingRecord[]>(
    () => [
      ...activeExternalJobs.map((ext) => toJobPostingRecordFromExternal(ext)),
      ...activeCampusDrives.map((drive) => toJobPostingRecordFromCampusDrive(drive)),
    ],
    [activeExternalJobs, activeCampusDrives],
  );

  const totalActiveJobPoolCount =
    activePublishedJobs.length + activeExternalJobs.length + activeCampusDrives.length;

  const evaluatedCandidates = useMemo<EvaluatedJobCandidate[]>(() => {
    if (!selectedResume) return [];

    const seenIds = new Set<string>();
    const results: EvaluatedJobCandidate[] = [];

    for (const job of activePublishedJobs) {
      if (seenIds.has(job.jobId)) continue;
      seenIds.add(job.jobId);
      results.push({
        origin: 'internal',
        sourceKey: 'talentiq_recruiter',
        sourceLabel: JOB_SOURCE_LABELS.talentiq_recruiter,
        attributionText: `Posted directly by ${job.companyName} on TalentIQ AI.`,
        job,
        match: evaluateDeterministicJobMatch(selectedResume, job, preferences),
        postedAtMs: (job.publishedAt ?? job.updatedAt ?? job.createdAt)?.toMillis() ?? null,
        deadlineMs: job.applicationDeadline?.toMillis() ?? null,
        applicationUrl: null,
        compensationText: job.salaryVisible
          ? formatCompensationSummary({
              salaryMin: job.salaryMin,
              salaryMax: job.salaryMax,
              stipend: job.stipend,
              currency: job.currency,
              salaryFrequency: job.salaryFrequency,
            })
          : 'Undisclosed',
        experienceText: formatExperienceSummary(job.experienceMin, job.experienceMax),
        externalJob: null,
        campusDrive: null,
      });
    }

    for (const ext of activeExternalJobs) {
      if (seenIds.has(ext.jobId)) continue;
      seenIds.add(ext.jobId);
      const adapted = toJobPostingRecordFromExternal(ext);
      results.push({
        origin: 'external',
        sourceKey: ext.source,
        sourceLabel: ext.sourceLabel || JOB_SOURCE_LABELS[ext.source],
        attributionText: ext.attributionText,
        job: adapted,
        match: evaluateDeterministicJobMatch(selectedResume, adapted, preferences),
        postedAtMs: ext.postedAtMs ?? ext.fetchedAtMs ?? null,
        deadlineMs: ext.applicationDeadlineMs ?? null,
        applicationUrl: isSafeExternalHttpUrl(ext.applicationUrl)
          ? ext.applicationUrl
          : null,
        compensationText: ext.salaryVisible
          ? formatCompensationSummary({
              salaryMin: ext.salaryMin,
              salaryMax: ext.salaryMax,
              stipend: ext.employmentType === 'Internship' ? ext.salaryMin : null,
              currency: ext.currency ?? 'USD',
              salaryFrequency: ext.salaryFrequency ?? 'Yearly',
            })
          : 'Undisclosed',
        experienceText: formatExperienceSummary(ext.experienceMin, ext.experienceMax),
        externalJob: ext,
        campusDrive: null,
      });
    }

    for (const drive of activeCampusDrives) {
      if (seenIds.has(drive.driveId)) continue;
      seenIds.add(drive.driveId);
      const adapted = toJobPostingRecordFromCampusDrive(drive);
      results.push({
        origin: 'campus',
        sourceKey: 'campus_drive',
        sourceLabel: 'Campus Placement Drive',
        attributionText: `Campus Placement Drive · Coordinator ${drive.coordinatorEmail}`,
        job: adapted,
        match: evaluateDeterministicJobMatch(selectedResume, adapted, preferences),
        postedAtMs: drive.createdAtMs ?? null,
        deadlineMs: drive.registrationDeadlineMs ?? null,
        applicationUrl: isSafeExternalHttpUrl(drive.officialRegistrationUrl)
          ? drive.officialRegistrationUrl
          : null,
        compensationText:
          drive.compensationVisible && drive.compensationSummary
            ? drive.compensationSummary
            : 'Undisclosed',
        experienceText: 'Fresher / Campus Batch',
        externalJob: null,
        campusDrive: drive,
      });
    }

    return results;
  }, [
    activePublishedJobs,
    activeExternalJobs,
    activeCampusDrives,
    selectedResume,
    preferences,
  ]);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const loc = locationFilter.trim().toLowerCase();
    const minScore = scoreThreshold === 'all' ? 0 : Number(scoreThreshold);

    const list = evaluatedCandidates.filter((candidate) => {
      const { job, match, origin, sourceKey, sourceLabel } = candidate;
      if (match.overallScore < minScore) return false;
      if (sourceFilter !== 'all') {
        if (sourceFilter === 'internal' && origin !== 'internal') return false;
        if (sourceFilter === 'external_all' && origin !== 'external') return false;
        if (sourceFilter === 'campus' && origin !== 'campus') return false;
        if (
          sourceFilter !== 'internal' &&
          sourceFilter !== 'external_all' &&
          sourceFilter !== 'campus' &&
          sourceKey !== sourceFilter
        ) {
          return false;
        }
      }
      if (workplaceFilter !== 'all' && job.workplaceType !== workplaceFilter) {
        return false;
      }
      if (employmentFilter !== 'all' && job.employmentType !== employmentFilter) {
        return false;
      }
      if (
        loc &&
        !job.location.toLowerCase().includes(loc) &&
        !job.workplaceType.toLowerCase().includes(loc)
      ) {
        return false;
      }
      if (q) {
        const corpus = [
          job.title,
          job.companyName,
          job.department,
          job.category,
          job.location,
          sourceLabel,
          ...job.requiredSkills,
          ...job.preferredSkills,
        ]
          .join(' ')
          .toLowerCase();
        if (!corpus.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortOrder === 'deadline_soonest') {
        const aMs = a.deadlineMs ?? Number.MAX_SAFE_INTEGER;
        const bMs = b.deadlineMs ?? Number.MAX_SAFE_INTEGER;
        if (aMs !== bMs) return aMs - bMs;
      } else if (sortOrder === 'newest') {
        const aMs = a.postedAtMs ?? 0;
        const bMs = b.postedAtMs ?? 0;
        if (aMs !== bMs) return bMs - aMs;
      }
      if (b.match.overallScore !== a.match.overallScore) {
        return b.match.overallScore - a.match.overallScore;
      }
      if (a.origin !== b.origin) {
        return a.origin === 'internal' ? -1 : b.origin === 'internal' ? 1 : 0;
      }
      return a.job.title.localeCompare(b.job.title);
    });
  }, [
    evaluatedCandidates,
    searchQuery,
    sourceFilter,
    scoreThreshold,
    workplaceFilter,
    employmentFilter,
    locationFilter,
    sortOrder,
  ]);

  useEffect(() => {
    if (filteredCandidates.length === 0) {
      return;
    }
    if (
      !selectedJobId ||
      !evaluatedCandidates.some((c) => c.job.jobId === selectedJobId)
    ) {
      setSelectedJobId(filteredCandidates[0].job.jobId);
    }
  }, [filteredCandidates, evaluatedCandidates, selectedJobId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    searchQuery,
    sourceFilter,
    scoreThreshold,
    workplaceFilter,
    employmentFilter,
    locationFilter,
    sortOrder,
    selectedResumeId,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedCandidates = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredCandidates.slice(start, start + PAGE_SIZE);
  }, [filteredCandidates, safePage]);

  const selectedCandidate = useMemo(
    () =>
      evaluatedCandidates.find((c) => c.job.jobId === selectedJobId) ??
      filteredCandidates[0] ??
      null,
    [evaluatedCandidates, filteredCandidates, selectedJobId],
  );

  const selectedCacheKey =
    selectedCandidate && selectedResume
      ? `${selectedCandidate.job.jobId}:${selectedResume.analysisId}:${selectedCandidate.match.jobVersion}:${selectedCandidate.match.resumeVersion}:${selectedCandidate.match.algorithmVersion}`
      : '';

  const matchingSavedRecord = useMemo(() => {
    if (!selectedCandidate || !selectedResume) return null;
    return findReusableSavedMatch(savedMatchHistory, {
      jobId: selectedCandidate.job.jobId,
      sourceResumeAnalysisId: selectedResume.analysisId,
      jobVersion: selectedCandidate.match.jobVersion,
      resumeVersion: selectedCandidate.match.resumeVersion,
      algorithmVersion: selectedCandidate.match.algorithmVersion,
    });
  }, [selectedCandidate, selectedResume, savedMatchHistory]);

  const activeExplanation = useMemo(() => {
    if (matchingSavedRecord) return matchingSavedRecord.aiExplanation;
    if (selectedCacheKey && explanationCache[selectedCacheKey]) {
      return explanationCache[selectedCacheKey];
    }
    return null;
  }, [matchingSavedRecord, selectedCacheKey, explanationCache]);

  const savedInternalIdSet = useMemo(
    () => new Set(savedJobs.map((item) => item.jobId)),
    [savedJobs],
  );

  const savedExternalIdSet = useMemo(
    () => new Set(savedExternalJobs.map((item) => item.jobId)),
    [savedExternalJobs],
  );

  const isJobBookmarked = useCallback(
    (candidate: EvaluatedJobCandidate): boolean => {
      if (candidate.origin === 'internal') {
        return savedInternalIdSet.has(candidate.job.jobId);
      }
      if (candidate.origin === 'external') {
        return savedExternalIdSet.has(candidate.job.jobId);
      }
      return false;
    },
    [savedInternalIdSet, savedExternalIdSet],
  );

  const strongMatchesCount = useMemo(
    () => evaluatedCandidates.filter((c) => c.match.overallScore >= 70).length,
    [evaluatedCandidates],
  );
  const topMatchScore = useMemo(() => {
    if (evaluatedCandidates.length === 0) return 0;
    return Math.max(...evaluatedCandidates.map((c) => c.match.overallScore));
  }, [evaluatedCandidates]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    sourceFilter !== 'all' ||
    scoreThreshold !== 'all' ||
    workplaceFilter !== 'all' ||
    employmentFilter !== 'all' ||
    locationFilter.trim() !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setSourceFilter('all');
    setScoreThreshold('all');
    setWorkplaceFilter('all');
    setEmploymentFilter('all');
    setLocationFilter('');
    setSortOrder('score_desc');
    setCurrentPage(1);
  };

  const handleSelectCandidate = (jobId: string) => {
    setSelectedJobId(jobId);
    setAiError(null);
    setSaveError(null);
    setSaveNotice(null);
    if (typeof detailSectionRef.current?.scrollIntoView === 'function') {
      detailSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleGenerateExplanation = async () => {
    if (!selectedCandidate || !selectedResume || isGeneratingExplanation) return;

    setAiError(null);
    setSaveError(null);
    setSaveNotice(null);

    if (matchingSavedRecord) {
      setSaveNotice('Loaded existing saved AI match analysis without duplicate AI calls.');
      return;
    }

    if (selectedCacheKey && explanationCache[selectedCacheKey]) {
      return;
    }

    setIsGeneratingExplanation(true);
    try {
      const explanation = await jobMatchService.explainJobMatchWithAI(
        selectedCandidate.job,
        selectedResume,
        selectedCandidate.match,
      );
      if (selectedCacheKey) {
        setExplanationCache((prev) => ({
          ...prev,
          [selectedCacheKey]: explanation,
        }));
      }
    } catch (error) {
      setAiError(categorizeAiMatchError(error));
    } finally {
      setIsGeneratingExplanation(false);
    }
  };

  const handleSaveMatchAnalysis = async () => {
    if (
      !uid ||
      !selectedCandidate ||
      !selectedResume ||
      !activeExplanation ||
      isSavingAnalysis
    ) {
      return;
    }
    setIsSavingAnalysis(true);
    setSaveError(null);
    setSaveNotice(null);

    try {
      const { record, reusedExisting } = await jobMatchService.saveJobMatchAnalysis(
        uid,
        {
          job: selectedCandidate.job,
          resume: selectedResume,
          deterministic: selectedCandidate.match,
          aiExplanation: activeExplanation,
          knownHistory: savedMatchHistory,
        },
      );

      setSavedMatchHistory((prev) => [
        record,
        ...prev.filter((item) => item.analysisId !== record.analysisId),
      ]);
      setSaveNotice(
        reusedExisting
          ? 'This exact job and resume match version is already saved in your Match History.'
          : `Saved AI match analysis for "${selectedCandidate.job.title}" to Cloud Firestore.`,
      );
    } catch (error) {
      setSaveError(categorizeAiMatchError(error));
    } finally {
      setIsSavingAnalysis(false);
    }
  };

  const handleToggleBookmark = async (candidate: EvaluatedJobCandidate) => {
    if (!uid || togglingBookmarkJobId || candidate.origin === 'campus') return;
    setTogglingBookmarkJobId(candidate.job.jobId);
    setSaveError(null);

    try {
      if (candidate.origin === 'internal') {
        if (savedInternalIdSet.has(candidate.job.jobId)) {
          await savedJobService.removeSavedJob(uid, candidate.job.jobId);
          setSavedJobs((prev) =>
            prev.filter((item) => item.jobId !== candidate.job.jobId),
          );
          setSaveNotice(`Removed "${candidate.job.title}" from Saved Jobs.`);
        } else {
          const created = await savedJobService.saveJob(uid, candidate.job);
          setSavedJobs((prev) => [
            created,
            ...prev.filter((item) => item.jobId !== candidate.job.jobId),
          ]);
          setSaveNotice(`Saved "${candidate.job.title}" to your Saved Jobs list.`);
        }
      } else if (candidate.origin === 'external' && candidate.externalJob) {
        const ext = candidate.externalJob;
        if (savedExternalIdSet.has(ext.jobId)) {
          if (typeof savedJobService.removeSavedExternalJob === 'function') {
            await savedJobService.removeSavedExternalJob(uid, ext.jobId);
          }
          setSavedExternalJobs((prev) =>
            prev.filter((item) => item.jobId !== ext.jobId),
          );
          setSaveNotice(`Removed "${ext.title}" from Saved External Jobs.`);
        } else if (typeof savedJobService.saveExternalJob === 'function') {
          const created = await savedJobService.saveExternalJob(uid, {
            jobId: ext.jobId,
            title: ext.title,
            companyName: ext.companyName,
            location: ext.location,
            employmentType: ext.employmentType,
            workplaceType: ext.workplaceType,
            source: ext.source,
            sourceLabel: ext.sourceLabel,
            applicationUrl: ext.applicationUrl,
            applicationDeadlineMs: ext.applicationDeadlineMs,
          });
          setSavedExternalJobs((prev) => [
            created,
            ...prev.filter((item) => item.jobId !== ext.jobId),
          ]);
          setSaveNotice(`Saved "${ext.title}" to your Saved External Jobs list.`);
        }
      }
    } catch (error) {
      setSaveError({
        title: 'Saved Jobs Error',
        message: mapFirebaseError(error),
      });
    } finally {
      setTogglingBookmarkJobId(null);
    }
  };

  const handleDeleteSavedMatch = async (analysisId: string) => {
    if (!uid) return;
    setSaveError(null);
    try {
      await jobMatchService.deleteJobMatchAnalysis(uid, analysisId);
      setSavedMatchHistory((prev) =>
        prev.filter((item) => item.analysisId !== analysisId),
      );
      setSaveNotice('Removed saved match analysis from history.');
    } catch (error) {
      setSaveError(categorizeAiMatchError(error));
    }
  };

  return (
    <DashboardLayout
      pageTitle="AI Job Matching Engine"
      breadcrumb="Student Workspace / AI Job Matching"
    >
      <div className="space-y-6">
        {/* Header & KPI Summary */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-indigo-700">
                Module 03 &middot; Stage 3.4 Unified Compatibility &amp; Explainable AI
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                AI Job Matching Dashboard
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                Evaluates internal recruiter roles, real-world external API &amp; ATS postings, and active campus placement drives against your saved resume analysis.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowPreferencesPanel((v) => !v)}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>
                  {showPreferencesPanel ? 'Hide Preferences' : 'Match Preferences'}
                </span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadWorkspaceData()}
                disabled={isLoading}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Matches</span>
              </Button>
            </div>
          </div>

          <dl className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Active Jobs Evaluated
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {evaluatedCandidates.length}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                High Compatibility (70+)
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                {strongMatchesCount}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Top Match Score
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-indigo-700 tabular-nums">
                {evaluatedCandidates.length > 0 ? `${topMatchScore}%` : '—'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Saved Match Analyses
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {savedMatchHistory.length}
              </dd>
            </div>
          </dl>

          {/* Unified Source & Sync Freshness Strip */}
          {!isLoading && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                  <Globe className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                  <span>
                    Unified Pool: {activePublishedJobs.length} internal &middot;{' '}
                    {activeExternalJobs.length} external &middot;{' '}
                    {activeCampusDrives.length} campus
                  </span>
                </span>
                {externalJobsMeta && (
                  <span className="text-slate-500 tabular-nums">
                    Last sync:{' '}
                    {externalJobsMeta.lastSuccessfulSyncAtMs
                      ? new Date(
                          externalJobsMeta.lastSuccessfulSyncAtMs,
                        ).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })
                      : 'Not synced yet'}
                    {externalJobsMeta.schedulerMode === 'cloud_cron_configured'
                      ? ' · Auto-cron active'
                      : ' · Manual sync mode'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link
                  to={ROUTES.STUDENT_JOB_MATCHING}
                  className="font-medium text-indigo-700 hover:underline"
                >
                  Open Job Marketplace
                </Link>
                {isAdmin && (
                  <Link
                    to={ROUTES.ADMIN_JOB_SOURCES}
                    className="font-medium text-slate-700 hover:text-indigo-700 hover:underline"
                  >
                    Manage Job Sources
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Resume Selector & Optional Preferences Drawer */}
        {resumeReports.length > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <label
                  htmlFor="ai-match-resume-select"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Source Resume Analysis Report
                </label>
                <p className="text-xs text-slate-600">
                  Switch between your saved resume reports to recalculate personalized job match scores across all active internal and external vacancies.
                </p>
              </div>
              <select
                id="ai-match-resume-select"
                value={selectedResume?.analysisId ?? ''}
                onChange={(e) => {
                  setSelectedResumeId(e.target.value);
                  setAiError(null);
                  setSaveError(null);
                  setSaveNotice(null);
                }}
                className="w-full md:w-96 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              >
                {resumeReports.map((report) => {
                  const dateLabel = report.createdAt
                    ? report.createdAt.toDate().toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : 'Saved Report';
                  return (
                    <option key={report.analysisId} value={report.analysisId}>
                      {report.fileName} — {report.targetRole} (Score {report.results.overallScore}/100 &middot; {dateLabel})
                    </option>
                  );
                })}
              </select>
            </div>

            {showPreferencesPanel && (
              <div className="border-t border-slate-200 pt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Student Job &amp; Eligibility Preferences (Optional)
                    </h3>
                    <p className="text-xs text-slate-600">
                      Used to evaluate workplace/location fit (5% weight) and verify optional graduation year or experience details. Empty fields remain marked as missing evidence without penalties.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLocationPrefInput('');
                      updateAndStorePreferences(EMPTY_STUDENT_MATCHING_PREFERENCES);
                    }}
                    className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                  >
                    Clear Preferences
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label
                      htmlFor="pref-locations"
                      className="block font-medium text-slate-700 mb-1"
                    >
                      Preferred Locations (comma-separated)
                    </label>
                    <input
                      id="pref-locations"
                      type="text"
                      value={locationPrefInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setLocationPrefInput(raw);
                        updateAndStorePreferences({
                          ...preferences,
                          preferredLocations: raw
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        });
                      }}
                      placeholder="e.g. Bengaluru, Remote, Hyderabad"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pref-experience"
                      className="block font-medium text-slate-700 mb-1"
                    >
                      Years of Experience Override
                    </label>
                    <input
                      id="pref-experience"
                      type="number"
                      min={0}
                      max={40}
                      step={0.5}
                      value={preferences.yearsOfExperience ?? ''}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        const num = val === '' ? null : Number(val);
                        updateAndStorePreferences({
                          ...preferences,
                          yearsOfExperience:
                            num !== null && Number.isFinite(num) && num >= 0 ? num : null,
                        });
                      }}
                      placeholder="Auto-detected from resume"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pref-graduation-year"
                      className="block font-medium text-slate-700 mb-1"
                    >
                      Graduation Year Override
                    </label>
                    <input
                      id="pref-graduation-year"
                      type="number"
                      min={2010}
                      max={2035}
                      value={preferences.graduationYear ?? ''}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        const num = val === '' ? null : Number(val);
                        updateAndStorePreferences({
                          ...preferences,
                          graduationYear:
                            num !== null && Number.isInteger(num) ? num : null,
                        });
                      }}
                      placeholder="Auto-detected from resume"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-6 text-xs">
                  <fieldset>
                    <legend className="font-medium text-slate-700 mb-1.5">
                      Preferred Workplace Mode
                    </legend>
                    <div className="flex flex-wrap gap-3">
                      {WORKPLACE_TYPES.map((mode) => {
                        const checked = preferences.preferredWorkplaceTypes.includes(mode);
                        return (
                          <label
                            key={mode}
                            className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const nextModes = checked
                                  ? preferences.preferredWorkplaceTypes.filter((m) => m !== mode)
                                  : [...preferences.preferredWorkplaceTypes, mode];
                                updateAndStorePreferences({
                                  ...preferences,
                                  preferredWorkplaceTypes: nextModes,
                                });
                              }}
                              className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                            />
                            <span>{mode}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend className="font-medium text-slate-700 mb-1.5">
                      Preferred Employment Type
                    </legend>
                    <div className="flex flex-wrap gap-3">
                      {EMPLOYMENT_TYPES.map((emp) => {
                        const checked = preferences.preferredEmploymentTypes.includes(emp);
                        return (
                          <label
                            key={emp}
                            className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const nextTypes = checked
                                  ? preferences.preferredEmploymentTypes.filter((m) => m !== emp)
                                  : [...preferences.preferredEmploymentTypes, emp];
                                updateAndStorePreferences({
                                  ...preferences,
                                  preferredEmploymentTypes: nextTypes,
                                });
                              }}
                              className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                            />
                            <span>{emp}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Categorized Workspace Errors & Sync Notices */}
        {(resumesError ||
          jobsError ||
          externalJobsWarning ||
          externalJobsMeta?.syncStatusNote ||
          historyWarning) && (
          <div className="space-y-3">
            {resumesError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-900 flex items-start gap-2.5"
              >
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-rose-950">
                    Resume Reports &middot; {resumesError.title}
                  </p>
                  <p>{resumesError.message}</p>
                </div>
              </div>
            )}

            {jobsError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-rose-950">
                      {jobsError.title}
                    </p>
                    <p>{jobsError.message}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadWorkspaceData()}
                >
                  Retry
                </Button>
              </div>
            )}

            {externalJobsWarning && (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-950 flex items-start gap-2.5"
              >
                <AlertTriangle className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold">{externalJobsWarning.title}</p>
                  <p>{externalJobsWarning.message}</p>
                </div>
              </div>
            )}

            {!externalJobsWarning && externalJobsMeta?.syncStatusNote && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2"
              >
                <span>{externalJobsMeta.syncStatusNote}</span>
                {isAdmin && (
                  <Link
                    to={ROUTES.ADMIN_JOB_SOURCES}
                    className="font-semibold text-indigo-700 hover:underline whitespace-nowrap"
                  >
                    Open Admin Job Sources
                  </Link>
                )}
              </div>
            )}

            {historyWarning && (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-950 flex items-start gap-2.5"
              >
                <AlertTriangle className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold">{historyWarning.title}</p>
                  <p>{historyWarning.message}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {isLoading ? (
          <div
            aria-label="Loading AI job matching workspace"
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-48 rounded-xl border border-slate-200 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : resumeReports.length === 0 ? (
          <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-indigo-700">
              <FileSearch className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Analyze a Resume First to Unlock Personalized Matching
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              TalentIQ AI never fabricates skills or scores. Run the AI Resume Analyzer on your PDF resume first so the matching engine can compare real evidenced skills against active job postings.
            </p>
            <div className="pt-2">
              <Button to={ROUTES.STUDENT_RESUME_ANALYZER} variant="primary" size="sm">
                Open Resume Analyzer
              </Button>
            </div>
          </section>
        ) : (
          <>
            {/* Segmented Tabs + Filters */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div
                  role="tablist"
                  aria-label="AI matching sections"
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'recommended'}
                    onClick={() => setActiveTab('recommended')}
                    className={`rounded-md px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'recommended'
                        ? 'bg-white text-indigo-700 border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Recommended Matches ({filteredCandidates.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'history'}
                    onClick={() => setActiveTab('history')}
                    className={`rounded-md px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'history'
                        ? 'bg-white text-indigo-700 border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Saved Match History ({savedMatchHistory.length})
                  </button>
                </div>

                {activeTab === 'recommended' && hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset Filters</span>
                  </button>
                )}
              </div>

              {activeTab === 'recommended' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <div className="lg:col-span-2">
                    <label
                      htmlFor="ai-match-search"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Search Role, Company, or Skill
                    </label>
                    <div className="relative">
                      <Search
                        className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="ai-match-search"
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="e.g. Full Stack, React, Bengaluru..."
                        className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="ai-match-source"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Job Source
                    </label>
                    <select
                      id="ai-match-source"
                      value={sourceFilter}
                      onChange={(e) =>
                        setSourceFilter(e.target.value as SourceFilterValue)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="all">All Sources</option>
                      <option value="internal">TalentIQ Recruiter</option>
                      <option value="external_all">All External Feeds</option>
                      <option value="campus">Campus Placement Drives</option>
                      {EXTERNAL_SOURCE_PROVIDERS.map((provider) => (
                        <option key={provider} value={provider}>
                          {JOB_SOURCE_LABELS[provider]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ai-match-band"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Compatibility Range
                    </label>
                    <select
                      id="ai-match-band"
                      value={scoreThreshold}
                      onChange={(e) =>
                        setScoreThreshold(e.target.value as ScoreThreshold)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="all">All Scores (0–100)</option>
                      <option value="85">85+ (Very High)</option>
                      <option value="70">70+ (High &amp; Above)</option>
                      <option value="50">50+ (Moderate &amp; Above)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ai-match-workplace"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Workplace Mode
                    </label>
                    <select
                      id="ai-match-workplace"
                      value={workplaceFilter}
                      onChange={(e) =>
                        setWorkplaceFilter(e.target.value as WorkplaceType | 'all')
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="all">All Modes</option>
                      {WORKPLACE_TYPES.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ai-match-employment"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Employment &amp; Sort
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        id="ai-match-employment"
                        aria-label="Employment Type"
                        value={employmentFilter}
                        onChange={(e) =>
                          setEmploymentFilter(e.target.value as EmploymentType | 'all')
                        }
                        className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900"
                      >
                        <option value="all">All Types</option>
                        {EMPLOYMENT_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                      <select
                        id="ai-match-sort"
                        aria-label="Sort By"
                        value={sortOrder}
                        onChange={(e) =>
                          setSortOrder(e.target.value as MatchSortOrder)
                        }
                        className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900"
                      >
                        <option value="score_desc">Top Score</option>
                        <option value="deadline_soonest">Deadline</option>
                        <option value="newest">Newest</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Tab Content */}
            {activeTab === 'recommended' ? (
              totalActiveJobPoolCount === 0 ? (
                <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500">
                    <Briefcase className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    No active published jobs available for matching yet.
                  </h3>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    {jobsError || externalJobsWarning
                      ? 'Active job retrieval encountered an issue above. Resolve it and click Refresh Matches.'
                      : 'Once recruiters publish openings or external job feeds are synchronized, personalized match scores across internal and external roles will appear here automatically.'}
                  </p>
                  <div className="pt-2 flex flex-wrap justify-center gap-2.5">
                    <Button to={ROUTES.STUDENT_JOB_MATCHING} variant="secondary" size="sm">
                      Open Job Portal
                    </Button>
                    {isAdmin && (
                      <Button to={ROUTES.ADMIN_JOB_SOURCES} variant="primary" size="sm">
                        Sync External Job Sources
                      </Button>
                    )}
                  </div>
                </section>
              ) : filteredCandidates.length === 0 ? (
                <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500">
                    <Filter className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    No job matches meet your current filters
                  </h3>
                  <p className="text-sm text-slate-600">
                    Try lowering the minimum compatibility threshold or clearing search filters.
                  </p>
                  <Button type="button" variant="secondary" size="sm" onClick={resetFilters}>
                    Reset Filters
                  </Button>
                </section>
              ) : (
                <div className="space-y-6">
                  {/* Match Cards Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {paginatedCandidates.map((candidate) => {
                      const {
                        origin,
                        sourceLabel,
                        job,
                        match,
                        postedAtMs,
                        deadlineMs,
                        applicationUrl,
                        compensationText,
                        experienceText,
                        externalJob,
                      } = candidate;

                      const isSelected = selectedCandidate?.job.jobId === job.jobId;
                      const isBookmarked = isJobBookmarked(candidate);
                      const postedLabel = formatShortDateMs(postedAtMs, 'Recent');
                      const deadlineLabel = formatShortDateMs(deadlineMs, 'Open');

                      const existingInternalApp =
                        origin === 'internal'
                          ? studentApplications.find((app) => app.jobId === job.jobId) ??
                            null
                          : null;
                      const existingExtApp =
                        origin === 'external'
                          ? externalTrackedApps.find((app) => app.jobId === job.jobId) ??
                            null
                          : null;

                      const detailPath =
                        origin === 'external'
                          ? ROUTES.studentExternalJobDetailPath(job.jobId)
                          : origin === 'campus'
                            ? ROUTES.STUDENT_JOB_MATCHING
                            : ROUTES.studentJobDetailPath(job.jobId);

                      const totalReq =
                        match.matchedRequiredSkills.length +
                        match.missingRequiredSkills.length;

                      return (
                        <article
                          key={job.jobId}
                          className={`rounded-xl border bg-white p-5 flex flex-col justify-between gap-4 transition-colors ${
                            isSelected
                              ? 'border-indigo-500 ring-1 ring-indigo-500/30'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <p className="text-xs font-medium text-indigo-700">
                                  {sourceLabel} &middot; {job.employmentType} &middot;{' '}
                                  {job.workplaceType}
                                </p>
                                <h3 className="font-display text-base font-bold text-slate-900 break-words">
                                  {job.title}
                                </h3>
                                <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                                    <Building2
                                      className="h-3.5 w-3.5 text-slate-400"
                                      aria-hidden="true"
                                    />
                                    {job.companyName}
                                  </span>
                                  <span>&middot;</span>
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin
                                      className="h-3.5 w-3.5 text-slate-400"
                                      aria-hidden="true"
                                    />
                                    {job.location}
                                  </span>
                                </p>
                              </div>

                              <div className="text-right shrink-0">
                                <p
                                  className={`font-display text-2xl font-bold tabular-nums ${getScoreTextStyle(
                                    match.overallScore,
                                  )}`}
                                >
                                  {match.overallScore}%
                                </p>
                                <p className="text-[11px] font-medium text-slate-500">
                                  {match.compatibilityBand}
                                </p>
                              </div>
                            </div>

                            {/* Key Structured Specs */}
                            <dl className="grid grid-cols-3 gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-[11px]">
                              <div className="min-w-0">
                                <dt className="text-slate-500">Experience</dt>
                                <dd className="font-medium text-slate-900 truncate tabular-nums">
                                  {experienceText}
                                </dd>
                              </div>
                              <div className="min-w-0">
                                <dt className="text-slate-500">Salary</dt>
                                <dd className="font-medium text-slate-900 truncate tabular-nums">
                                  {compensationText}
                                </dd>
                              </div>
                              <div className="min-w-0">
                                <dt className="text-slate-500">Posted</dt>
                                <dd className="font-medium text-slate-900 truncate tabular-nums">
                                  {postedLabel}
                                </dd>
                              </div>
                            </dl>

                            {match.meetsMandatoryRequirements ? (
                              <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                                <CheckCircle2
                                  className="h-3.5 w-3.5 text-emerald-700 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  Mandatory eligibility met
                                  {totalReq > 0
                                    ? ` · ${match.matchedRequiredSkills.length}/${totalReq} required skills matched`
                                    : ` · Evidence coverage ${match.evidenceCoverage}%`}
                                </span>
                              </p>
                            ) : (
                              <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950 flex items-center gap-1.5">
                                <AlertTriangle
                                  className="h-3.5 w-3.5 text-amber-700 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {match.eligibilityConcerns[0]}
                                </span>
                              </div>
                            )}

                            {(match.matchedRequiredSkills.length > 0 ||
                              match.missingRequiredSkills.length > 0) && (
                              <div className="flex flex-wrap gap-1.5 text-xs">
                                {match.matchedRequiredSkills.slice(0, 3).map((skill) => (
                                  <span
                                    key={skill}
                                    className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-900"
                                  >
                                    ✓ {skill}
                                  </span>
                                ))}
                                {match.missingRequiredSkills.slice(0, 2).map((skill) => (
                                  <span
                                    key={skill}
                                    className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-950"
                                  >
                                    Missing: {skill}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="pt-3 border-t border-slate-100 space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Deadline: {deadlineLabel}</span>
                              </span>
                              <Link
                                to={detailPath}
                                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-indigo-700 hover:underline"
                              >
                                <span>View Details</span>
                                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </Link>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                {origin !== 'campus' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleBookmark(candidate)}
                                    disabled={togglingBookmarkJobId === job.jobId}
                                    aria-label={
                                      isBookmarked
                                        ? `Remove ${job.title} from saved jobs`
                                        : `Save ${job.title}`
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    {isBookmarked ? (
                                      <BookmarkCheck
                                        className="h-3.5 w-3.5 text-indigo-700"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    <span>{isBookmarked ? 'Saved' : 'Save'}</span>
                                  </button>
                                )}

                                <Button
                                  type="button"
                                  variant={isSelected ? 'primary' : 'secondary'}
                                  size="sm"
                                  onClick={() => handleSelectCandidate(job.jobId)}
                                >
                                  {isSelected ? 'Inspecting' : 'Inspect Match'}
                                </Button>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {origin === 'internal' &&
                                  (existingInternalApp ? (
                                    <Link
                                      to={ROUTES.STUDENT_MY_APPLICATIONS}
                                      className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-900 hover:bg-emerald-100"
                                    >
                                      <CheckCircle2
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Applied</span>
                                    </Link>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="primary"
                                      size="sm"
                                      onClick={() => setApplyingJob(job)}
                                    >
                                      Easy Apply
                                    </Button>
                                  ))}

                                {origin === 'external' && externalJob && (
                                  <>
                                    {applicationUrl && (
                                      <a
                                        href={applicationUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 rounded-md border border-indigo-700 bg-indigo-700 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-800"
                                      >
                                        <span>Apply Now</span>
                                        <ExternalLink
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setTrackingExternalJob(externalJob)}
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                      <ClipboardCheck
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        {existingExtApp ? 'Tracked' : 'Track'}
                                      </span>
                                    </button>
                                  </>
                                )}

                                {origin === 'campus' &&
                                  (applicationUrl ? (
                                    <a
                                      href={applicationUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-indigo-700 bg-indigo-700 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-800"
                                    >
                                      <span>Apply Now</span>
                                      <ExternalLink
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                    </a>
                                  ) : (
                                    <Link
                                      to={ROUTES.STUDENT_JOB_MATCHING}
                                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-800 hover:bg-indigo-100"
                                    >
                                      <span>Campus Portal</span>
                                    </Link>
                                  ))}
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  {totalPages > 1 && (
                    <nav
                      aria-label="Job matches pagination"
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs"
                    >
                      <span className="text-slate-600 tabular-nums">
                        Page {safePage} of {totalPages} ({filteredCandidates.length} matches)
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={safePage <= 1}
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                          <span>Previous</span>
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={safePage >= totalPages}
                          onClick={() =>
                            setCurrentPage((p) => Math.min(totalPages, p + 1))
                          }
                        >
                          <span>Next</span>
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </nav>
                  )}

                  {/* Detailed Match Inspection Panel */}
                  {selectedCandidate && selectedResume && (
                    <div ref={detailSectionRef}>
                      <MatchDetailPanel
                        job={selectedCandidate.job}
                        resume={selectedResume}
                        deterministic={selectedCandidate.match}
                        explanation={activeExplanation}
                        savedMatchRecord={matchingSavedRecord}
                        isSavedBookmark={isJobBookmarked(selectedCandidate)}
                        isTogglingBookmark={
                          togglingBookmarkJobId === selectedCandidate.job.jobId
                        }
                        isGeneratingExplanation={isGeneratingExplanation}
                        isSavingAnalysis={isSavingAnalysis}
                        jobOrigin={selectedCandidate.origin}
                        sourceLabel={selectedCandidate.sourceLabel}
                        attributionText={selectedCandidate.attributionText}
                        postedAtMs={selectedCandidate.postedAtMs}
                        deadlineMs={selectedCandidate.deadlineMs}
                        externalApplicationUrl={
                          selectedCandidate.origin === 'external'
                            ? selectedCandidate.applicationUrl
                            : null
                        }
                        campusRegistrationUrl={
                          selectedCandidate.origin === 'campus'
                            ? selectedCandidate.applicationUrl
                            : null
                        }
                        canBookmark={selectedCandidate.origin !== 'campus'}
                        existingApplication={
                          selectedCandidate.origin === 'internal'
                            ? studentApplications.find(
                                (app) => app.jobId === selectedCandidate.job.jobId,
                              ) ?? null
                            : null
                        }
                        existingExternalApp={
                          selectedCandidate.origin === 'external'
                            ? externalTrackedApps.find(
                                (app) => app.jobId === selectedCandidate.job.jobId,
                              ) ?? null
                            : null
                        }
                        aiError={aiError}
                        saveError={saveError}
                        saveNotice={saveNotice}
                        onToggleBookmark={() =>
                          void handleToggleBookmark(selectedCandidate)
                        }
                        onGenerateExplanation={() => void handleGenerateExplanation()}
                        onSaveMatchAnalysis={() => void handleSaveMatchAnalysis()}
                        onApplyDirectly={() => setApplyingJob(selectedCandidate.job)}
                        onOpenExternalTracker={() => {
                          if (selectedCandidate.externalJob) {
                            setTrackingExternalJob(selectedCandidate.externalJob);
                          }
                        }}
                      />
                    </div>
                  )}
                </div>
              )
            ) : (
              /* Saved Match History Tab */
              <section className="space-y-4">
                {savedMatchHistory.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2.5">
                    <Sparkles className="h-6 w-6 text-slate-400 mx-auto" aria-hidden="true" />
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      No saved AI match analyses yet
                    </h3>
                    <p className="text-sm text-slate-600 max-w-md mx-auto">
                      Inspect any recommended match, generate its Gemini AI explanation, and click &ldquo;Save Match Analysis&rdquo; to store a permanent snapshot here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {savedMatchHistory.map((record) => {
                      const status = computeMatchRecordStatus(
                        record,
                        activePublishedJobs,
                        resumeReports,
                        additionalLiveJobs,
                      );
                      const statusBadge = getHistoryStatusLabel(status);
                      const savedDateLabel = record.createdAt
                        ? record.createdAt.toDate().toLocaleDateString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : 'Saved';

                      return (
                        <article
                          key={record.analysisId}
                          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`rounded-md border px-2 py-0.5 font-medium ${statusBadge.classes}`}
                                >
                                  {statusBadge.label}
                                </span>
                                <span className="text-slate-500 tabular-nums">
                                  Saved {savedDateLabel}
                                </span>
                              </div>
                              <h3 className="font-display text-base font-bold text-slate-900">
                                {record.jobTitle} &middot; {record.companyName}
                              </h3>
                              <p className="text-xs text-slate-600">
                                Resume: {record.sourceResumeFileName} ({record.targetRole}) &middot;{' '}
                                {record.employmentType} &middot; {record.workplaceType}
                              </p>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right">
                                <p className="font-display text-xl font-bold tabular-nums text-indigo-700">
                                  {record.compatibilityScore}%
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {record.compatibilityBand}
                                </p>
                              </div>
                            </div>
                          </div>

                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                            {record.aiExplanation.overallSummary}
                          </p>

                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              {status !== 'job_closed_or_expired' &&
                                status !== 'resume_deleted' && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                      setSelectedResumeId(record.sourceResumeAnalysisId);
                                      setSelectedJobId(record.jobId);
                                      setActiveTab('recommended');
                                    }}
                                  >
                                    <span>
                                      {status === 'outdated'
                                        ? 'Re-evaluate Match'
                                        : 'Inspect Live Match'}
                                    </span>
                                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                                  </Button>
                                )}

                              {!record.meetsMandatoryRequirements && (
                                <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Has Mandatory Eligibility Concerns</span>
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteSavedMatch(record.analysisId)
                              }
                              className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-900 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Delete Snapshot</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            <p className="text-xs text-slate-500 leading-relaxed">
              {MATCH_ADVISORY_DISCLAIMER}
            </p>
          </>
        )}
      </div>

      {applyingJob && (
        <InternalApplicationModal
          job={applyingJob}
          onClose={() => setApplyingJob(null)}
          onSubmitted={(created) => {
            setStudentApplications((prev) => [
              created,
              ...prev.filter((item) => item.applicationId !== created.applicationId),
            ]);
            setApplyingJob(null);
            setSaveNotice(
              `Submitted your direct application for "${created.jobTitle}". Track updates in My Applications.`,
            );
          }}
        />
      )}

      {trackingExternalJob && (
        <ExternalApplicationTrackerModal
          job={trackingExternalJob}
          existingRecord={
            externalTrackedApps.find(
              (item) => item.jobId === trackingExternalJob.jobId,
            ) ?? null
          }
          onClose={() => setTrackingExternalJob(null)}
          onSaved={(savedRecord) => {
            setExternalTrackedApps((prev) => [
              savedRecord,
              ...prev.filter((item) => item.jobId !== savedRecord.jobId),
            ]);
            setTrackingExternalJob(null);
            setSaveNotice(
              `Saved external application tracker for "${savedRecord.jobTitle}" (${savedRecord.status}).`,
            );
          }}
        />
      )}
    </DashboardLayout>
  );
}
