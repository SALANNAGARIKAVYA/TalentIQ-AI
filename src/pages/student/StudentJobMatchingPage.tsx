import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  EyeOff,
  Filter,
  Globe,
  GraduationCap,
  IndianRupee,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { AiApplicationAssistantModal } from '../../components/applications/AiApplicationAssistantModal';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { ExternalApplicationTrackerModal } from '../../components/applications/ExternalApplicationTrackerModal';
import { InternalApplicationModal } from '../../components/applications/InternalApplicationModal';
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
  MARKETPLACE_CATEGORY_TABS,
  type MarketplaceCategoryId,
  filterExternalJobsForMarketplace,
  isCampusDriveActiveAndOpen,
  isFresherRole,
  isGraduateTraineeRole,
  isInternshipRole,
  isOffCampusDrive,
  isRemoteRole,
  toJobPostingRecordFromCampusDrive,
} from '../../schemas/marketplaceSchema';
import { evaluateDeterministicJobMatch } from '../../schemas/jobMatchSchema';
import { computeLocalDeterministicReadiness } from '../../services/applicationAssistantService';
import { applicationService } from '../../services/applicationService';
import { campusDriveService } from '../../services/campusDriveService';
import {
  ExternalJobApiError,
  externalJobService,
} from '../../services/externalJobService';
import {
  filterStudentPublishedJobs,
  jobService,
} from '../../services/jobService';
import { resumeService } from '../../services/resumeService';
import { savedJobService } from '../../services/savedJobService';
import { universalProfileService } from '../../services/universalProfileService';
import {
  EMPLOYMENT_TYPES,
  EmploymentType,
  ExperienceFilterPreset,
  ExternalJobsApiResponse,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
  JobPostingRecord,
  PublicExternalJobDto,
  ResumeAnalysisRecord,
  SALARY_CURRENCIES,
  SalaryCurrency,
  SavedExternalJobRecord,
  SavedJobRecord,
  StudentJobSortOrder,
  UniversalStudentProfileRecord,
  WORKPLACE_TYPES,
  WorkplaceType,
  type CampusPlacementDriveRecord,
} from '../../types';
import { ROUTES } from '../../utils/routes';
import { normalizeSkillName } from '../../utils/skillCoverage';

const PAGE_SIZE = 6;

function formatDeadlineDisplay(job: Pick<JobPostingRecord, 'applicationDeadline'>): {
  dateLabel: string;
  remainingLabel: string;
} {
  if (!job.applicationDeadline) {
    return { dateLabel: 'Not specified', remainingLabel: '' };
  }
  const deadlineMs = job.applicationDeadline.toMillis();
  const diffDays = Math.ceil((deadlineMs - Date.now()) / (1000 * 60 * 60 * 24));
  const dateLabel = job.applicationDeadline.toDate().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const remainingLabel =
    diffDays <= 0
      ? 'Closing today'
      : diffDays === 1
        ? '1 day left'
        : `${diffDays} days left`;

  return { dateLabel, remainingLabel };
}

function formatExperienceLabel(min: number, max: number): string {
  if (min === 0 && max === 0) return 'Fresher / Entry-level (0 yrs)';
  return `${min}–${max} yrs`;
}

type AssistantTarget = {
  targetType: 'internal' | 'external' | 'campus';
  jobId: string;
  jobSnapshot: {
    title: string;
    companyName: string;
    location: string;
    workplaceType: WorkplaceType;
    employmentType: EmploymentType;
    requiredSkills: string[];
    description: string;
    graduationYears?: number[];
  };
};

export function StudentJobMatchingPage() {
  useDocumentTitle('Recruitment Marketplace — TalentIQ AI');
  const {
    userProfile,
    firebaseUser,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [publishedJobs, setPublishedJobs] = useState<JobPostingRecord[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJobRecord[]>([]);
  const [savedExternalJobs, setSavedExternalJobs] = useState<
    SavedExternalJobRecord[]
  >([]);
  const [campusDrives, setCampusDrives] = useState<CampusPlacementDriveRecord[]>([]);
  const [isCoordinatorOrAdmin, setIsCoordinatorOrAdmin] = useState(false);
  const [universalProfile, setUniversalProfile] =
    useState<UniversalStudentProfileRecord | null>(null);
  const [latestResume, setLatestResume] = useState<ResumeAnalysisRecord | null>(
    null,
  );
  const [studentApplications, setStudentApplications] = useState<
    JobApplicationRecord[]
  >([]);
  const [externalJobs, setExternalJobs] = useState<PublicExternalJobDto[]>([]);
  const [externalJobsMeta, setExternalJobsMeta] = useState<Pick<
    ExternalJobsApiResponse,
    | 'activeCount'
    | 'newTodayCount'
    | 'lastSuccessfulSyncAtMs'
    | 'isStaleWarning'
    | 'sources'
    | 'officialSearchLinks'
  > | null>(null);
  const [externalJobsLoaded, setExternalJobsLoaded] = useState(false);
  const [externalJobsError, setExternalJobsError] = useState<{
    categoryLabel: string;
    message: string;
  } | null>(null);
  const [externalTrackedApps, setExternalTrackedApps] = useState<
    ExternalTrackedApplicationRecord[]
  >([]);
  const [applyingInternalJob, setApplyingInternalJob] =
    useState<JobPostingRecord | null>(null);
  const [trackingExternalJob, setTrackingExternalJob] =
    useState<PublicExternalJobDto | null>(null);
  const [assistantTarget, setAssistantTarget] = useState<AssistantTarget | null>(
    null,
  );

  const [isLoading, setIsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<{
    categoryLabel: string;
    message: string;
  } | null>(null);
  const [savedJobsError, setSavedJobsError] = useState<{
    categoryLabel: string;
    message: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [togglingJobId, setTogglingJobId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MarketplaceCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [workplaceFilter, setWorkplaceFilter] = useState<WorkplaceType | 'all'>(
    'all',
  );
  const [employmentFilter, setEmploymentFilter] = useState<
    EmploymentType | 'all'
  >('all');
  const [requiredSkillFilter, setRequiredSkillFilter] = useState('');
  const [experiencePreset, setExperiencePreset] =
    useState<ExperienceFilterPreset>('all');
  const [disclosedSalaryOnly, setDisclosedSalaryOnly] = useState(false);
  const [minVisibleSalaryInput, setMinVisibleSalaryInput] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<SalaryCurrency | 'all'>(
    'all',
  );
  const [sortOrder, setSortOrder] =
    useState<StudentJobSortOrder>('deadline_soonest');
  const [currentPage, setCurrentPage] = useState(1);

  const loadPortalData = useCallback(async () => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setJobsError(null);
    setSavedJobsError(null);
    setExternalJobsError(null);
    setExternalJobsLoaded(false);
    try {
      const [
        jobsResult,
        savedResult,
        savedExternalResult,
        internalAppsResult,
        externalJobsResult,
        externalTrackedResult,
        campusDrivesResult,
        universalProfileResult,
        resumesResult,
      ] = await Promise.allSettled([
        jobService.getPublishedJobsForStudents(),
        savedJobService.getSavedJobs(uid),
        savedJobService.getSavedExternalJobs(uid).catch(() => []),
        applicationService.getStudentApplications().catch(() => []),
        externalJobService.getExternalJobs({ limit: 200 }),
        applicationService.listExternalTrackedApplications(uid).catch(() => []),
        campusDriveService
          .listOpenCampusDrives()
          .catch(() => ({ drives: [], isPlacementCoordinator: false })),
        universalProfileService.getUniversalProfile(uid).catch(() => null),
        resumeService.getResumeAnalysisHistory(uid).catch(() => []),
      ]);

      if (jobsResult.status === 'fulfilled') {
        setPublishedJobs(jobsResult.value);
      } else {
        setPublishedJobs([]);
        setJobsError({
          categoryLabel: getFirebaseErrorLabel(
            classifyFirebaseError(jobsResult.reason),
          ),
          message: mapFirebaseError(jobsResult.reason),
        });
      }

      if (savedResult.status === 'fulfilled') {
        setSavedJobs(savedResult.value);
      } else {
        setSavedJobs([]);
        setSavedJobsError({
          categoryLabel: getFirebaseErrorLabel(
            classifyFirebaseError(savedResult.reason),
          ),
          message: mapFirebaseError(savedResult.reason),
        });
      }

      if (savedExternalResult.status === 'fulfilled') {
        setSavedExternalJobs(savedExternalResult.value);
      }

      if (internalAppsResult.status === 'fulfilled') {
        setStudentApplications(internalAppsResult.value);
      }

      if (campusDrivesResult.status === 'fulfilled') {
        setCampusDrives(campusDrivesResult.value.drives);
        setIsCoordinatorOrAdmin(campusDrivesResult.value.isPlacementCoordinator);
      }

      if (universalProfileResult.status === 'fulfilled') {
        setUniversalProfile(universalProfileResult.value);
      }

      if (resumesResult.status === 'fulfilled') {
        setLatestResume(resumesResult.value[0] ?? null);
      }

      if (externalJobsResult.status === 'fulfilled') {
        const extData = externalJobsResult.value;
        setExternalJobs(Array.isArray(extData?.jobs) ? extData.jobs : []);
        setExternalJobsMeta({
          activeCount: extData?.activeCount ?? 0,
          newTodayCount: extData?.newTodayCount ?? 0,
          lastSuccessfulSyncAtMs: extData?.lastSuccessfulSyncAtMs ?? null,
          isStaleWarning: Boolean(extData?.isStaleWarning),
          sources: Array.isArray(extData?.sources) ? extData.sources : [],
          officialSearchLinks: Array.isArray(extData?.officialSearchLinks)
            ? extData.officialSearchLinks
            : [],
        });
        setExternalJobsLoaded(true);
      } else {
        setExternalJobs([]);
        setExternalJobsMeta(null);
        const reason = externalJobsResult.reason;
        const isRelativeUrlParseError =
          reason instanceof TypeError && /failed to parse url/i.test(reason.message);
        if (!isRelativeUrlParseError) {
          let categoryLabel = 'External Jobs Error';
          if (reason instanceof ExternalJobApiError) {
            if (reason.status === 403 && reason.code === 'permission-denied') {
              categoryLabel = 'External Jobs · Firestore Security Rules';
            } else if (reason.status === 412 || reason.code === 'failed-precondition') {
              categoryLabel = 'External Jobs · Firestore Index';
            } else if (reason.status === 401 || reason.code === 'unauthenticated') {
              categoryLabel = 'External Jobs · Authentication';
            } else if (reason.status === 500 && reason.stage === 'database_config') {
              categoryLabel = 'External Jobs · Database Config';
            }
          }
          setExternalJobsError({
            categoryLabel,
            message:
              reason instanceof Error && reason.message
                ? reason.message
                : 'Unable to load authorized external opportunities right now.',
          });
        }
      }

      if (externalTrackedResult.status === 'fulfilled') {
        setExternalTrackedApps(externalTrackedResult.value);
      }
    } finally {
      setIsLoading(false);
    }
  }, [uid, isAuthLoading, isProfileLoading]);

  useEffect(() => {
    void loadPortalData();
  }, [loadPortalData]);

  const appliedJobMap = useMemo(() => {
    const map = new Map<string, JobApplicationRecord>();
    for (const app of studentApplications) {
      map.set(app.jobId, app);
    }
    return map;
  }, [studentApplications]);

  const externalTrackedMap = useMemo(() => {
    const map = new Map<string, ExternalTrackedApplicationRecord>();
    for (const item of externalTrackedApps) {
      map.set(item.jobId, item);
    }
    return map;
  }, [externalTrackedApps]);

  const savedJobIdSet = useMemo(
    () => new Set(savedJobs.map((item) => item.jobId)),
    [savedJobs],
  );

  const savedExternalJobIdSet = useMemo(
    () => new Set(savedExternalJobs.map((item) => item.jobId)),
    [savedExternalJobs],
  );

  const publishedJobMap = useMemo(() => {
    const map = new Map<string, JobPostingRecord>();
    for (const job of publishedJobs) {
      map.set(job.jobId, job);
    }
    return map;
  }, [publishedJobs]);

  const externalJobMap = useMemo(() => {
    const map = new Map<string, PublicExternalJobDto>();
    for (const job of externalJobs) {
      map.set(job.jobId, job);
    }
    return map;
  }, [externalJobs]);

  const openCampusDrives = useMemo(
    () => campusDrives.filter((d) => isCampusDriveActiveAndOpen(d)),
    [campusDrives],
  );

  const availableSkillOptions = useMemo(() => {
    const skillMap = new Map<string, string>();
    for (const job of publishedJobs) {
      for (const skill of job.requiredSkills) {
        const key = normalizeSkillName(skill);
        if (key && !skillMap.has(key)) {
          skillMap.set(key, skill.trim());
        }
      }
    }
    for (const ext of externalJobs) {
      for (const skill of ext.requiredSkills) {
        const key = normalizeSkillName(skill);
        if (key && !skillMap.has(key)) {
          skillMap.set(key, skill.trim());
        }
      }
    }
    return Array.from(skillMap.values()).sort((a, b) => a.localeCompare(b));
  }, [publishedJobs, externalJobs]);

  const parsedMinVisibleSalary = useMemo(() => {
    const trimmed = minVisibleSalaryInput.trim();
    if (!trimmed) return null;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
  }, [minVisibleSalaryInput]);

  const baseFilteredInternalJobs = useMemo(
    () =>
      filterStudentPublishedJobs(publishedJobs, {
        searchQuery,
        location: locationFilter,
        workplaceType: workplaceFilter,
        employmentType: employmentFilter,
        requiredSkill: requiredSkillFilter,
        experiencePreset,
        disclosedSalaryOnly,
        minVisibleSalary: parsedMinVisibleSalary,
        currency: currencyFilter,
        sortOrder,
      }),
    [
      publishedJobs,
      searchQuery,
      locationFilter,
      workplaceFilter,
      employmentFilter,
      requiredSkillFilter,
      experiencePreset,
      disclosedSalaryOnly,
      parsedMinVisibleSalary,
      currencyFilter,
      sortOrder,
    ],
  );

  const baseFilteredExternalJobs = useMemo(
    () =>
      filterExternalJobsForMarketplace(externalJobs, {
        searchQuery,
        location: locationFilter,
        workplaceType: workplaceFilter,
        employmentType: employmentFilter,
        requiredSkill: requiredSkillFilter,
        experiencePreset,
        disclosedSalaryOnly,
        minVisibleSalary: parsedMinVisibleSalary,
        currency: currencyFilter,
        sortOrder,
      }),
    [
      externalJobs,
      searchQuery,
      locationFilter,
      workplaceFilter,
      employmentFilter,
      requiredSkillFilter,
      experiencePreset,
      disclosedSalaryOnly,
      parsedMinVisibleSalary,
      currencyFilter,
      sortOrder,
    ],
  );

  const filteredCampusDrives = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const loc = locationFilter.trim().toLowerCase();
    const skill = requiredSkillFilter.trim().toLowerCase();

    return openCampusDrives.filter((drive) => {
      if (q) {
        const hay = [
          drive.title,
          drive.companyName,
          drive.location,
          drive.driveType,
          ...drive.requiredSkills,
          ...drive.eligibleDepartments,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (loc && !drive.location.toLowerCase().includes(loc)) return false;
      if (workplaceFilter !== 'all' && drive.workplaceType !== workplaceFilter) {
        return false;
      }
      if (
        employmentFilter !== 'all' &&
        drive.employmentType !== employmentFilter
      ) {
        return false;
      }
      if (
        skill &&
        !drive.requiredSkills.some((s) => s.toLowerCase().includes(skill))
      ) {
        return false;
      }
      if (disclosedSalaryOnly && !drive.compensationVisible) return false;
      return true;
    });
  }, [
    openCampusDrives,
    searchQuery,
    locationFilter,
    workplaceFilter,
    employmentFilter,
    requiredSkillFilter,
    disclosedSalaryOnly,
  ]);

  const categoryMatchesInternal = useCallback(
    (job: JobPostingRecord, category: MarketplaceCategoryId): boolean => {
      switch (category) {
        case 'all':
          return true;
        case 'fresher':
          return isFresherRole(job);
        case 'internship':
          return isInternshipRole(job);
        case 'off_campus':
          return isOffCampusDrive(job);
        case 'graduate_trainee':
          return isGraduateTraineeRole(job);
        case 'remote':
          return isRemoteRole(job);
        case 'campus':
          return false;
        default:
          return true;
      }
    },
    [],
  );

  const categoryMatchesExternal = useCallback(
    (job: PublicExternalJobDto, category: MarketplaceCategoryId): boolean => {
      switch (category) {
        case 'all':
          return true;
        case 'fresher':
          return isFresherRole(job);
        case 'internship':
          return isInternshipRole(job);
        case 'off_campus':
          return isOffCampusDrive(job) || isFresherRole(job);
        case 'graduate_trainee':
          return isGraduateTraineeRole(job);
        case 'remote':
          return isRemoteRole(job);
        case 'campus':
          return false;
        default:
          return true;
      }
    },
    [],
  );

  const activeInternalJobs = useMemo(() => {
    if (
      activeTab === 'saved' ||
      activeTab === 'applications' ||
      activeTab === 'campus'
    ) {
      return [];
    }
    return baseFilteredInternalJobs.filter((j) =>
      categoryMatchesInternal(j, activeTab),
    );
  }, [baseFilteredInternalJobs, activeTab, categoryMatchesInternal]);

  const activeExternalJobs = useMemo(() => {
    if (
      activeTab === 'saved' ||
      activeTab === 'applications' ||
      activeTab === 'campus'
    ) {
      return [];
    }
    return baseFilteredExternalJobs.filter((j) =>
      categoryMatchesExternal(j, activeTab),
    );
  }, [baseFilteredExternalJobs, activeTab, categoryMatchesExternal]);

  const aiRecommendedEntries = useMemo(() => {
    const profileSkills = [
      ...(universalProfile?.technicalSkills ?? []),
      ...(latestResume?.results.technicalSkills ?? []),
    ];

    const entries: Array<{
      kind: 'internal' | 'external' | 'campus';
      id: string;
      score: number;
      matchedSkills: string[];
      missingSkills: string[];
      internalJob?: JobPostingRecord;
      externalJob?: PublicExternalJobDto;
      campusDrive?: CampusPlacementDriveRecord;
    }> = [];

    for (const job of baseFilteredInternalJobs) {
      if (latestResume) {
        const match = evaluateDeterministicJobMatch(latestResume, job);
        entries.push({
          kind: 'internal',
          id: job.jobId,
          score: match.overallScore,
          matchedSkills: match.matchedRequiredSkills,
          missingSkills: match.missingRequiredSkills,
          internalJob: job,
        });
      } else {
        const r = computeLocalDeterministicReadiness({
          requiredSkills: job.requiredSkills,
          graduationYears: job.graduationYears,
          universalProfile,
          resumeSkills: profileSkills,
        });
        entries.push({
          kind: 'internal',
          id: job.jobId,
          score: r.readinessPercentage ?? 50,
          matchedSkills: r.matchedSkills,
          missingSkills: r.missingSkills,
          internalJob: job,
        });
      }
    }

    for (const ext of baseFilteredExternalJobs) {
      const r = computeLocalDeterministicReadiness({
        requiredSkills: ext.requiredSkills,
        universalProfile,
        resumeSkills: profileSkills,
      });
      entries.push({
        kind: 'external',
        id: ext.jobId,
        score: r.readinessPercentage ?? 50,
        matchedSkills: r.matchedSkills,
        missingSkills: r.missingSkills,
        externalJob: ext,
      });
    }

    for (const drive of filteredCampusDrives) {
      if (latestResume) {
        const match = evaluateDeterministicJobMatch(
          latestResume,
          toJobPostingRecordFromCampusDrive(drive),
        );
        entries.push({
          kind: 'campus',
          id: drive.driveId,
          score: match.overallScore,
          matchedSkills: match.matchedRequiredSkills,
          missingSkills: match.missingRequiredSkills,
          campusDrive: drive,
        });
      } else {
        const r = computeLocalDeterministicReadiness({
          requiredSkills: drive.requiredSkills,
          graduationYears: drive.graduationBatches,
          universalProfile,
          resumeSkills: profileSkills,
        });
        entries.push({
          kind: 'campus',
          id: drive.driveId,
          score: r.readinessPercentage ?? 50,
          matchedSkills: r.matchedSkills,
          missingSkills: r.missingSkills,
          campusDrive: drive,
        });
      }
    }

    return entries.sort((a, b) => b.score - a.score);
  }, [
    baseFilteredInternalJobs,
    baseFilteredExternalJobs,
    filteredCampusDrives,
    latestResume,
    universalProfile,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    searchQuery,
    locationFilter,
    workplaceFilter,
    employmentFilter,
    requiredSkillFilter,
    experiencePreset,
    disclosedSalaryOnly,
    minVisibleSalaryInput,
    currencyFilter,
    sortOrder,
  ]);

  const totalSavedCount = savedJobs.length + savedExternalJobs.length;
  const totalApplicationsCount =
    studentApplications.length + externalTrackedApps.length;

  const activeListCount =
    activeTab === 'saved'
      ? savedJobs.length
      : activeInternalJobs.length;
  const totalPages = Math.max(1, Math.ceil(activeListCount / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedInternalJobs = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return activeInternalJobs.slice(start, start + PAGE_SIZE);
  }, [activeInternalJobs, safePage]);

  const paginatedSavedJobs = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return savedJobs.slice(start, start + PAGE_SIZE);
  }, [savedJobs, safePage]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    locationFilter.trim() !== '' ||
    workplaceFilter !== 'all' ||
    employmentFilter !== 'all' ||
    requiredSkillFilter.trim() !== '' ||
    experiencePreset !== 'all' ||
    disclosedSalaryOnly ||
    minVisibleSalaryInput.trim() !== '' ||
    currencyFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setLocationFilter('');
    setWorkplaceFilter('all');
    setEmploymentFilter('all');
    setRequiredSkillFilter('');
    setExperiencePreset('all');
    setDisclosedSalaryOnly(false);
    setMinVisibleSalaryInput('');
    setCurrencyFilter('all');
    setSortOrder('deadline_soonest');
    setCurrentPage(1);
  };

  const handleToggleSaveJob = async (job: JobPostingRecord) => {
    if (!uid || togglingJobId) return;
    setActionError(null);
    setActionNotice(null);
    setTogglingJobId(job.jobId);

    const alreadySaved = savedJobIdSet.has(job.jobId);
    try {
      if (alreadySaved) {
        await savedJobService.removeSavedJob(uid, job.jobId);
        setSavedJobs((prev) => prev.filter((item) => item.jobId !== job.jobId));
        setActionNotice(`Removed "${job.title}" from Saved Jobs.`);
      } else {
        const created = await savedJobService.saveJob(uid, job);
        setSavedJobs((prev) => [
          created,
          ...prev.filter((item) => item.jobId !== job.jobId),
        ]);
        setActionNotice(`Saved "${job.title}" to your Saved Jobs list.`);
      }
    } catch (error) {
      setActionError(mapFirebaseError(error));
    } finally {
      setTogglingJobId(null);
    }
  };

  const handleToggleSaveExternalJob = async (job: PublicExternalJobDto) => {
    if (!uid || togglingJobId) return;
    setActionError(null);
    setActionNotice(null);
    setTogglingJobId(job.jobId);

    const alreadySaved = savedExternalJobIdSet.has(job.jobId);
    try {
      if (alreadySaved) {
        await savedJobService.removeSavedExternalJob(uid, job.jobId);
        setSavedExternalJobs((prev) =>
          prev.filter((item) => item.jobId !== job.jobId),
        );
        setActionNotice(`Removed "${job.title}" from Saved Jobs.`);
      } else {
        const created = await savedJobService.saveExternalJob(uid, job);
        setSavedExternalJobs((prev) => [
          created,
          ...prev.filter((item) => item.jobId !== job.jobId),
        ]);
        setActionNotice(`Saved "${job.title}" to your Saved Jobs list.`);
      }
    } catch (error) {
      setActionError(mapFirebaseError(error));
    } finally {
      setTogglingJobId(null);
    }
  };

  const handleRemoveSavedRecord = async (record: SavedJobRecord) => {
    if (!uid || togglingJobId) return;
    setActionError(null);
    setActionNotice(null);
    setTogglingJobId(record.jobId);

    try {
      await savedJobService.removeSavedJob(uid, record.jobId);
      setSavedJobs((prev) => prev.filter((item) => item.jobId !== record.jobId));
      setActionNotice(`Removed "${record.jobTitle}" from Saved Jobs.`);
    } catch (error) {
      setActionError(mapFirebaseError(error));
    } finally {
      setTogglingJobId(null);
    }
  };

  const handleRemoveSavedExternalRecord = async (
    record: SavedExternalJobRecord,
  ) => {
    if (!uid || togglingJobId) return;
    setActionError(null);
    setActionNotice(null);
    setTogglingJobId(record.jobId);

    try {
      await savedJobService.removeSavedExternalJob(uid, record.jobId);
      setSavedExternalJobs((prev) =>
        prev.filter((item) => item.jobId !== record.jobId),
      );
      setActionNotice(`Removed "${record.jobTitle}" from Saved Jobs.`);
    } catch (error) {
      setActionError(mapFirebaseError(error));
    } finally {
      setTogglingJobId(null);
    }
  };

  const remoteOrHybridCount = useMemo(
    () =>
      publishedJobs.filter(
        (job) => job.workplaceType === 'Remote' || job.workplaceType === 'Hybrid',
      ).length +
      externalJobs.filter(
        (job) => job.workplaceType === 'Remote' || job.workplaceType === 'Hybrid',
      ).length,
    [publishedJobs, externalJobs],
  );

  const showFilterControls =
    activeTab !== 'saved' && activeTab !== 'applications';

  const getTabCount = (id: MarketplaceCategoryId): number | null => {
    switch (id) {
      case 'all':
        return publishedJobs.length + externalJobs.length + openCampusDrives.length;
      case 'campus':
        return openCampusDrives.length;
      case 'saved':
        return totalSavedCount;
      case 'applications':
        return totalApplicationsCount;
      default:
        return null;
    }
  };

  const renderExternalJobCard = (extJob: PublicExternalJobDto) => {
    const tracked = externalTrackedMap.get(extJob.jobId);
    const isExtSaved = savedExternalJobIdSet.has(extJob.jobId);
    const isBusy = togglingJobId === extJob.jobId;

    return (
      <article
        key={extJob.jobId}
        className="rounded-xl border border-slate-200 bg-slate-50/50 p-5 flex flex-col justify-between gap-3 hover:border-indigo-300 transition-colors"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="font-medium text-sky-800">
              {extJob.sourceLabel} &middot; External Redirect &middot;{' '}
              {extJob.employmentType}
            </p>
            <div className="flex items-center gap-2">
              {tracked && (
                <span className="text-xs font-medium text-slate-700">
                  {tracked.status}
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleToggleSaveExternalJob(extJob)}
                disabled={isBusy}
                aria-label={
                  isExtSaved
                    ? `Remove ${extJob.title} from saved jobs`
                    : `Save ${extJob.title}`
                }
                aria-pressed={isExtSaved}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                  isExtSaved
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isExtSaved ? (
                  <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isExtSaved ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          </div>

          <h4 className="font-display text-base font-bold text-slate-900">
            <Link
              to={ROUTES.studentExternalJobDetailPath(extJob.jobId)}
              className="hover:text-indigo-700 transition-colors"
            >
              {extJob.title}
            </Link>
          </h4>
          <p className="text-xs text-slate-600 font-medium">
            {extJob.companyName} &middot; {extJob.location} ({extJob.workplaceType}) &middot;{' '}
            {extJob.experienceMin !== null
              ? `Experience: ${extJob.experienceMin}${extJob.experienceMax !== null ? `–${extJob.experienceMax}` : '+'} yrs`
              : 'Experience: Not specified on ATS'}
          </p>
          {extJob.requiredSkills.length > 0 && (
            <p className="text-xs text-slate-700">
              <strong className="font-medium text-slate-500">Skills:</strong>{' '}
              {extJob.requiredSkills.slice(0, 5).join(' · ')}
            </p>
          )}
          <p className="text-[11px] text-slate-500">{extJob.attributionText}</p>
        </div>

        <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={extJob.applicationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4"
            >
              <span>Official Application Site</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <Link
              to={ROUTES.studentExternalJobDetailPath(extJob.jobId)}
              className="font-medium text-slate-700 hover:text-indigo-700"
            >
              Full Details
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setAssistantTarget({
                  targetType: 'external',
                  jobId: extJob.jobId,
                  jobSnapshot: {
                    title: extJob.title,
                    companyName: extJob.companyName,
                    location: extJob.location,
                    workplaceType: extJob.workplaceType,
                    employmentType: extJob.employmentType,
                    requiredSkills: extJob.requiredSkills,
                    description: extJob.description,
                  },
                })
              }
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
              <span>AI Prep</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setTrackingExternalJob(extJob)}
            >
              {tracked ? 'Update Tracker' : 'Apply / Track External'}
            </Button>
          </div>
        </div>
      </article>
    );
  };

  const renderCampusDriveCard = (drive: CampusPlacementDriveRecord) => (
    <article
      key={drive.driveId}
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-indigo-300 transition-colors"
    >
      <div className="space-y-2.5">
        <p className="text-xs font-medium text-indigo-700">
          {drive.driveType} Campus Placement &middot; {drive.employmentType} &middot;{' '}
          {drive.workplaceType}
        </p>
        <h3 className="font-display text-lg font-bold text-slate-900">
          {drive.title}
        </h3>
        <p className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
          <Building2 className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          <span>
            {drive.companyName} &middot; {drive.location}
          </span>
        </p>

        <div className="text-xs text-slate-600 space-y-1">
          <p className="flex items-center gap-1.5">
            <GraduationCap className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>
              Batches: {drive.graduationBatches.join(', ')} &middot; Eligible:{' '}
              {drive.eligibleDepartments.join(', ')}
              {drive.minCgpa !== null ? ` · Min CGPA ${drive.minCgpa}` : ''}
            </span>
          </p>
          <p>
            <strong>Stages:</strong> {drive.placementStages.join(' → ')}
          </p>
          {drive.compensationVisible && drive.compensationSummary && (
            <p className="font-medium text-slate-900">
              Package: {drive.compensationSummary}
            </p>
          )}
          {drive.requiredSkills.length > 0 && (
            <p>
              <strong>Skills:</strong> {drive.requiredSkills.join(' · ')}
            </p>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-slate-600 tabular-nums">
          <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>
            Due{' '}
            {new Date(drive.registrationDeadlineMs).toLocaleDateString('en-IN', {
              dateStyle: 'medium',
            })}
          </span>
        </span>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setAssistantTarget({
                targetType: 'campus',
                jobId: drive.driveId,
                jobSnapshot: {
                  title: drive.title,
                  companyName: drive.companyName,
                  location: drive.location,
                  workplaceType: drive.workplaceType,
                  employmentType: drive.employmentType,
                  requiredSkills: drive.requiredSkills,
                  description: drive.description,
                  graduationYears: drive.graduationBatches,
                },
              })
            }
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
            <span>AI Prep</span>
          </Button>
          {drive.officialRegistrationUrl && (
            <a
              href={drive.officialRegistrationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-800 transition-colors"
            >
              <span>Campus Registration</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </article>
  );

  return (
    <DashboardLayout
      pageTitle="Job Matching"
      breadcrumb="Student Workspace / Recruitment Marketplace"
    >
      <div className="space-y-6">
        {/* Header & Primary KPI Strip */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-indigo-700">
                Student Recruitment Marketplace &middot; Internal, External &amp; Campus Roles
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Available Jobs Dashboard
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                Discover verified internal postings, authorized external company feeds, and campus placement drives with Easy Apply pre-filled from your Universal Student Profile.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isCoordinatorOrAdmin && (
                <Button to={ROUTES.CAMPUS_PLACEMENTS} variant="secondary" size="sm">
                  Coordinator Console
                </Button>
              )}
              <Button to={ROUTES.STUDENT_PROFILE} variant="secondary" size="sm">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                <span>Universal Profile</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadPortalData()}
                disabled={isLoading}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh Jobs</span>
              </Button>
            </div>
          </div>

          <dl className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Available Opportunities
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {publishedJobs.length + externalJobs.length + openCampusDrives.length}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Saved Jobs
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-indigo-700 tabular-nums">
                {totalSavedCount}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Remote &amp; Hybrid Roles
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {remoteOrHybridCount}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">
                Active Applications
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {totalApplicationsCount}
              </dd>
            </div>
          </dl>
        </section>

        {/* AI Job Matching & Direct Applications Banner */}
        <section
          aria-label="AI job matching and direct application tools"
          className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <Sparkles
              className="h-5 w-5 text-indigo-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="text-xs sm:text-sm text-slate-700 space-y-0.5">
              <p className="font-medium text-slate-900">
                Universal Profile Easy Apply &amp; AI Job Matching Live
              </p>
              <p>
                {universalProfile
                  ? `Universal Profile ready (${universalProfile.technicalSkills.length} skills synced) for one-click Easy Apply pre-fill and AI Application Assistant.`
                  : 'Complete your Universal Student Profile once to auto-fill direct applications and unlock tailored AI cover letter and Q&A preparation.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              to={ROUTES.STUDENT_MY_APPLICATIONS}
              variant="secondary"
              size="sm"
            >
              My Applications ({totalApplicationsCount})
            </Button>
            <Button
              to={ROUTES.STUDENT_AI_JOB_MATCHING}
              variant="primary"
              size="sm"
            >
              Open AI Job Matching
            </Button>
          </div>
        </section>

        {/* Action / Error Notices */}
        {actionNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-3"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {(jobsError || savedJobsError || actionError) && (
          <div className="space-y-3">
            {jobsError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="h-4 w-4 text-rose-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-rose-950">
                      Available Jobs &middot; {jobsError.categoryLabel}
                    </p>
                    <p>{jobsError.message}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadPortalData()}
                >
                  Retry
                </Button>
              </div>
            )}

            {savedJobsError && (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="h-4 w-4 text-amber-800 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-amber-950">
                      Saved Jobs &middot; {savedJobsError.categoryLabel}
                    </p>
                    <p>{savedJobsError.message}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadPortalData()}
                >
                  Retry
                </Button>
              </div>
            )}

            {actionError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-900 flex items-start gap-2.5"
              >
                <AlertCircle
                  className="h-4 w-4 text-rose-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{actionError}</span>
              </div>
            )}
          </div>
        )}

        {/* 10 Marketplace Category Tabs + Filters */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div
              role="tablist"
              aria-label="Recruitment marketplace categories"
              className="flex flex-wrap gap-1.5"
            >
              {MARKETPLACE_CATEGORY_TABS.map((tab) => {
                const count = getTabCount(tab.id);
                const selected = activeTab === tab.id;
                const labelText =
                  count !== null ? `${tab.label} (${count})` : tab.label;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                      selected
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {labelText}
                  </button>
                );
              })}
            </div>

            {showFilterControls && hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer whitespace-nowrap self-start lg:self-auto"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>

          {showFilterControls && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Search */}
                <div className="lg:col-span-2">
                  <label
                    htmlFor="student-job-search"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Search Jobs, Company, or Skills
                  </label>
                  <div className="relative">
                    <Search
                      className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="student-job-search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="e.g. Frontend Engineer, React, Bengaluru, Acme..."
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                    />
                  </div>
                </div>

                {/* Location */}
                <div>
                  <label
                    htmlFor="student-location-filter"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Location
                  </label>
                  <div className="relative">
                    <MapPin
                      className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="student-location-filter"
                      type="text"
                      value={locationFilter}
                      onChange={(e) => setLocationFilter(e.target.value)}
                      placeholder="City or region..."
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                    />
                  </div>
                </div>

                {/* Workplace Mode */}
                <div>
                  <label
                    htmlFor="student-workplace-filter"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Workplace Mode
                  </label>
                  <select
                    id="student-workplace-filter"
                    value={workplaceFilter}
                    onChange={(e) =>
                      setWorkplaceFilter(e.target.value as WorkplaceType | 'all')
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="all">All Workplaces</option>
                    {WORKPLACE_TYPES.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Employment Type */}
                <div>
                  <label
                    htmlFor="student-employment-filter"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Employment Type
                  </label>
                  <select
                    id="student-employment-filter"
                    value={employmentFilter}
                    onChange={(e) =>
                      setEmploymentFilter(
                        e.target.value as EmploymentType | 'all',
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="all">All Employment Types</option>
                    {EMPLOYMENT_TYPES.map((emp) => (
                      <option key={emp} value={emp}>
                        {emp}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Required Skill Filter */}
                <div>
                  <label
                    htmlFor="student-skill-filter"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Required Skill
                  </label>
                  <select
                    id="student-skill-filter"
                    value={requiredSkillFilter}
                    onChange={(e) => setRequiredSkillFilter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="">All Required Skills</option>
                    {availableSkillOptions.map((skill) => (
                      <option key={skill} value={skill}>
                        {skill}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Experience Level Filter */}
                <div>
                  <label
                    htmlFor="student-experience-filter"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Experience Level
                  </label>
                  <select
                    id="student-experience-filter"
                    value={experiencePreset}
                    onChange={(e) =>
                      setExperiencePreset(
                        e.target.value as ExperienceFilterPreset,
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="all">Any Experience</option>
                    <option value="fresher">Fresher / Entry-level (0 yrs)</option>
                    <option value="0-2">0 – 2 Years</option>
                    <option value="2-5">2 – 5 Years</option>
                    <option value="5+">5+ Years</option>
                  </select>
                </div>

                {/* Sort Order */}
                <div>
                  <label
                    htmlFor="student-sort-order"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Sort By
                  </label>
                  <select
                    id="student-sort-order"
                    value={sortOrder}
                    onChange={(e) =>
                      setSortOrder(e.target.value as StudentJobSortOrder)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    <option value="deadline_soonest">
                      Deadline (Soonest First)
                    </option>
                    <option value="newest">Recently Published</option>
                    <option value="salary_high">
                      Highest Disclosed Salary
                    </option>
                  </select>
                </div>
              </div>

              {/* Visible Salary Filter Row */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                  <div className="flex items-center gap-2 sm:pt-5">
                    <input
                      id="student-disclosed-salary-only"
                      type="checkbox"
                      checked={disclosedSalaryOnly}
                      onChange={(e) => setDisclosedSalaryOnly(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600 cursor-pointer"
                    />
                    <label
                      htmlFor="student-disclosed-salary-only"
                      className="text-xs font-medium text-slate-800 cursor-pointer"
                    >
                      Disclosed salary only
                    </label>
                  </div>

                  <div>
                    <label
                      htmlFor="student-salary-currency"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Visible Salary Currency
                    </label>
                    <select
                      id="student-salary-currency"
                      value={currencyFilter}
                      onChange={(e) =>
                        setCurrencyFilter(
                          e.target.value as SalaryCurrency | 'all',
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                    >
                      <option value="all">Any Currency</option>
                      {SALARY_CURRENCIES.map((curr) => (
                        <option key={curr} value={curr}>
                          {curr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="student-min-salary"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Min Disclosed Amount
                    </label>
                    <input
                      id="student-min-salary"
                      type="number"
                      min={0}
                      step="1000"
                      value={minVisibleSalaryInput}
                      onChange={(e) => setMinVisibleSalaryInput(e.target.value)}
                      placeholder="e.g. 600000"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                    />
                  </div>
                </div>

                <p className="text-xs text-slate-500 flex items-center gap-1.5 shrink-0">
                  <Filter className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>
                    Salary filters apply exclusively to jobs with employer-disclosed pay.
                  </span>
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Loading State */}
        {isLoading ? (
          <div
            aria-label="Loading published jobs"
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 animate-pulse"
              >
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-6 w-3/4 rounded bg-slate-200" />
                <div className="h-4 w-1/2 rounded bg-slate-200" />
                <div className="flex gap-2 pt-2">
                  <div className="h-6 w-16 rounded bg-slate-200" />
                  <div className="h-6 w-20 rounded bg-slate-200" />
                  <div className="h-6 w-14 rounded bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'saved' ? (
          /* Saved Jobs Tab Content (Internal + External) */
          savedJobsError ? (
            <section className="rounded-xl border border-amber-200 bg-white p-10 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-800">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Unable to load saved jobs
              </h3>
              <p className="text-sm text-slate-600 max-w-lg mx-auto">
                {savedJobsError.message}
              </p>
              <div className="pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadPortalData()}
                >
                  Retry Loading Saved Jobs
                </Button>
              </div>
            </section>
          ) : totalSavedCount === 0 ? (
            <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-indigo-700">
                <Bookmark className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                No saved jobs yet
              </h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Bookmark internal or external roles from All Jobs to compare deadlines, required skills, and apply later.
              </p>
              <div className="pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveTab('all')}
                >
                  Browse Available Jobs
                </Button>
              </div>
            </section>
          ) : (
            <div className="space-y-6">
              {savedJobs.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {paginatedSavedJobs.map((saved) => {
                    const liveJob = publishedJobMap.get(saved.jobId);
                    const isBusy = togglingJobId === saved.jobId;
                    const deadline = formatDeadlineDisplay({
                      applicationDeadline:
                        liveJob?.applicationDeadline ?? saved.applicationDeadline,
                    });

                    return (
                      <article
                        key={saved.jobId}
                        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <p className="text-xs font-medium text-indigo-700">
                                Internal Role &middot; {saved.employmentType} &middot;{' '}
                                {saved.workplaceType}
                              </p>
                              <h3 className="font-display text-lg font-bold text-slate-900 break-words">
                                {liveJob ? (
                                  <Link
                                    to={ROUTES.studentJobDetailPath(saved.jobId)}
                                    className="hover:text-indigo-700 transition-colors"
                                  >
                                    {liveJob.title}
                                  </Link>
                                ) : (
                                  saved.jobTitle
                                )}
                              </h3>
                              <p className="text-sm text-slate-700 flex items-center gap-1.5 font-medium">
                                <Building2
                                  className="h-4 w-4 text-slate-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{liveJob?.companyName ?? saved.companyName}</span>
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleRemoveSavedRecord(saved)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                            >
                              <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Remove Saved</span>
                            </button>
                          </div>

                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>{liveJob?.location ?? saved.location}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>Apply by {deadline.dateLabel}</span>
                            </span>
                          </div>

                          {!liveJob && (
                            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                              This job posting is no longer active (closed or expired) and cannot be opened. You can remove it from Saved Jobs.
                            </p>
                          )}
                        </div>

                        {liveJob && (
                          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                            {!appliedJobMap.has(liveJob.jobId) && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setApplyingInternalJob(liveJob)}
                              >
                                Apply Directly
                              </Button>
                            )}
                            <Link
                              to={ROUTES.studentJobDetailPath(saved.jobId)}
                              className="inline-flex items-center justify-center rounded-lg bg-indigo-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-800 transition-colors whitespace-nowrap"
                            >
                              View Details
                            </Link>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {savedExternalJobs.length > 0 && (
                <section className="space-y-3">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Saved External Opportunities ({savedExternalJobs.length})
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {savedExternalJobs.map((savedExt) => {
                      const liveExt = externalJobMap.get(savedExt.jobId);
                      const isBusy = togglingJobId === savedExt.jobId;
                      return (
                        <article
                          key={savedExt.jobId}
                          className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="text-xs font-medium text-sky-800">
                                  {savedExt.sourceLabel} &middot; External Redirect
                                </p>
                                <h4 className="font-display text-base font-bold text-slate-900">
                                  <Link
                                    to={ROUTES.studentExternalJobDetailPath(savedExt.jobId)}
                                    className="hover:text-indigo-700"
                                  >
                                    {savedExt.jobTitle}
                                  </Link>
                                </h4>
                                <p className="text-xs font-medium text-slate-600">
                                  {savedExt.companyName} &middot; {savedExt.location}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRemoveSavedExternalRecord(savedExt)
                                }
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-800 cursor-pointer"
                              >
                                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Remove Saved</span>
                              </button>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
                            <a
                              href={savedExt.applicationUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline"
                            >
                              <span>Official Site</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                            {liveExt && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setTrackingExternalJob(liveExt)}
                              >
                                Apply / Track External
                              </Button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )
        ) : activeTab === 'applications' ? (
          /* My Applications Tab */
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  My Applications Overview ({totalApplicationsCount})
                </h3>
                <p className="text-xs text-slate-600">
                  Direct TalentIQ applications show verified recruiter pipeline statuses; external jobs remain clearly labeled Student-Reported.
                </p>
              </div>
              <Button to={ROUTES.STUDENT_MY_APPLICATIONS} variant="primary" size="sm">
                Open Full Applications Workspace
              </Button>
            </div>

            {totalApplicationsCount === 0 ? (
              <p className="text-sm text-slate-600 py-4 text-center">
                No direct or tracked external applications submitted yet. Browse opportunities and use Easy Apply or Track External.
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {studentApplications.map((app) => (
                  <article
                    key={app.applicationId}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-indigo-700">
                          TalentIQ Direct Application
                        </p>
                        <h4 className="font-display text-base font-bold text-slate-900">
                          {app.jobTitle}
                        </h4>
                        <p className="text-xs text-slate-600">
                          {app.companyName} &middot; {app.location}
                        </p>
                      </div>
                      <ApplicationStatusBadge status={app.status} />
                    </div>
                  </article>
                ))}
                {externalTrackedApps.map((extApp) => (
                  <article
                    key={extApp.applicationId}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-sky-800">
                          Student-Reported External Tracker &middot; {extApp.sourceLabel}
                        </p>
                        <h4 className="font-display text-base font-bold text-slate-900">
                          {extApp.jobTitle}
                        </h4>
                        <p className="text-xs text-slate-600">
                          {extApp.companyName} &middot; {extApp.location}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-slate-700">
                        {extApp.status}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : activeTab === 'campus' ? (
          /* Campus Placements Tab */
          <section className="space-y-4">
            {filteredCampusDrives.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2">
                <GraduationCap className="h-8 w-8 text-indigo-700 mx-auto" aria-hidden="true" />
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  No active campus placement drives
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Verified campus placement drives published by your authorized campus placement coordinator will appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredCampusDrives.map(renderCampusDriveCard)}
              </div>
            )}
          </section>
        ) : activeTab === 'ai_recommended' ? (
          /* AI Recommended Tab */
          <section className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-white p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  AI Recommended Roles Ranked by Profile &amp; Resume Alignment
                </h3>
                <p className="text-xs text-slate-600">
                  Ranked across internal, external, and campus drives using your Universal Student Profile and latest Resume Analysis.
                </p>
              </div>
              <Button to={ROUTES.STUDENT_AI_JOB_MATCHING} variant="primary" size="sm">
                Full AI Match Breakdown
              </Button>
            </div>

            {aiRecommendedEntries.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                No matching roles available under your current filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {aiRecommendedEntries.slice(0, 12).map((entry) => {
                  const title =
                    entry.internalJob?.title ??
                    entry.externalJob?.title ??
                    entry.campusDrive?.title ??
                    '';
                  const company =
                    entry.internalJob?.companyName ??
                    entry.externalJob?.companyName ??
                    entry.campusDrive?.companyName ??
                    '';
                  const location =
                    entry.internalJob?.location ??
                    entry.externalJob?.location ??
                    entry.campusDrive?.location ??
                    '';
                  const employmentType =
                    entry.internalJob?.employmentType ??
                    entry.externalJob?.employmentType ??
                    entry.campusDrive?.employmentType ??
                    'Full-time';
                  const workplaceType =
                    entry.internalJob?.workplaceType ??
                    entry.externalJob?.workplaceType ??
                    entry.campusDrive?.workplaceType ??
                    'On-site';
                  const description =
                    entry.internalJob?.description ??
                    entry.externalJob?.description ??
                    entry.campusDrive?.description ??
                    '';
                  const requiredSkills =
                    entry.internalJob?.requiredSkills ??
                    entry.externalJob?.requiredSkills ??
                    entry.campusDrive?.requiredSkills ??
                    [];

                  return (
                    <article
                      key={`${entry.kind}_${entry.id}`}
                      className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-medium text-indigo-700">
                            {entry.kind === 'internal'
                              ? 'TalentIQ Verified Role'
                              : entry.kind === 'campus'
                                ? 'Campus Drive'
                                : entry.externalJob?.sourceLabel}
                          </p>
                          <h4 className="font-display text-base font-bold text-slate-900">
                            {title}
                          </h4>
                          <p className="text-xs text-slate-600">
                            {company} &middot; {location}
                          </p>
                        </div>
                        <span className="font-display text-sm font-bold text-indigo-700 tabular-nums shrink-0">
                          {entry.score}% Match
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 space-y-1">
                        {entry.matchedSkills.length > 0 && (
                          <p>
                            <strong className="text-emerald-800">Matched:</strong>{' '}
                            {entry.matchedSkills.slice(0, 5).join(', ')}
                          </p>
                        )}
                        {entry.missingSkills.length > 0 && (
                          <p>
                            <strong className="text-amber-800">Gap:</strong>{' '}
                            {entry.missingSkills.slice(0, 4).join(', ')}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setAssistantTarget({
                              targetType: entry.kind,
                              jobId: entry.id,
                              jobSnapshot: {
                                title,
                                companyName: company,
                                location,
                                workplaceType,
                                employmentType,
                                requiredSkills,
                                description,
                              },
                            })
                          }
                        >
                          <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                          <span>AI Prep</span>
                        </Button>

                        {entry.internalJob ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setApplyingInternalJob(entry.internalJob!)}
                          >
                            Easy Apply
                          </Button>
                        ) : entry.externalJob ? (
                          <a
                            href={entry.externalJob.applicationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline"
                          >
                            <span>Official Application Site</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          /* All Jobs & Category Views (Fresher, Internships, Off-Campus, Graduate Trainee, Remote) */
          <>
            {jobsError ? (
              <section className="rounded-xl border border-rose-200 bg-white p-10 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700">
                  <AlertCircle className="h-6 w-6" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Unable to load published job opportunities
                </h3>
                <p className="text-sm text-slate-600 max-w-lg mx-auto">
                  {jobsError.message}
                </p>
                <div className="pt-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void loadPortalData()}
                  >
                    Retry Loading Jobs
                  </Button>
                </div>
              </section>
            ) : publishedJobs.length === 0 && activeTab === 'all' ? (
              <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-indigo-700">
                  <Briefcase className="h-6 w-6" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  No job opportunities available yet.
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Active published positions from email-verified recruiter accounts will appear here as soon as openings go live. In the meantime, refine your skills using Resume Analyzer and Learning Roadmap.
                </p>
                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <Button to={ROUTES.STUDENT_RESUME_ANALYZER} variant="secondary" size="sm">
                    Open Resume Analyzer
                  </Button>
                  <Button to={ROUTES.STUDENT_SKILL_GAP} variant="secondary" size="sm">
                    Open Skill Gap Analysis
                  </Button>
                </div>
              </section>
            ) : activeInternalJobs.length === 0 &&
              activeExternalJobs.length === 0 ? (
              <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  No jobs match your active filters
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Try broadening your location, required skill, experience preset, or visible salary filters to view all{' '}
                  <span className="font-semibold tabular-nums">
                    {publishedJobs.length + externalJobs.length}
                  </span>{' '}
                  active openings.
                </p>
                <div className="pt-1">
                  <Button type="button" variant="secondary" size="sm" onClick={resetFilters}>
                    Reset All Filters
                  </Button>
                </div>
              </section>
            ) : activeInternalJobs.length > 0 ? (
              <>
                <div className="flex items-center justify-between text-xs text-slate-600 px-1">
                  <span className="tabular-nums">
                    Showing {paginatedInternalJobs.length} of {activeInternalJobs.length}{' '}
                    {activeInternalJobs.length === 1 ? 'opportunity' : 'opportunities'}
                  </span>
                  <span className="tabular-nums">
                    Page {safePage} of {totalPages}
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {paginatedInternalJobs.map((job) => {
                    const isSaved = savedJobIdSet.has(job.jobId);
                    const isBusy = togglingJobId === job.jobId;
                    const deadline = formatDeadlineDisplay(job);
                    const visibleSkills = job.requiredSkills.slice(0, 5);
                    const overflowSkills = job.requiredSkills.length - visibleSkills.length;

                    return (
                      <article
                        key={job.jobId}
                        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-indigo-300 transition-colors"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <p className="text-xs font-medium text-indigo-700">
                                {job.category} &middot; {job.employmentType}
                              </p>
                              <h3 className="font-display text-lg font-bold text-slate-900 break-words">
                                <Link
                                  to={ROUTES.studentJobDetailPath(job.jobId)}
                                  className="hover:text-indigo-700 transition-colors"
                                >
                                  {job.title}
                                </Link>
                              </h3>
                              <p className="text-sm text-slate-700 flex items-center gap-1.5 font-medium">
                                <Building2
                                  className="h-4 w-4 text-slate-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{job.companyName}</span>
                                {job.department && (
                                  <span className="text-slate-500 font-normal truncate">
                                    &middot; {job.department}
                                  </span>
                                )}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleToggleSaveJob(job)}
                              disabled={isBusy}
                              aria-label={
                                isSaved
                                  ? `Remove ${job.title} from saved jobs`
                                  : `Save ${job.title}`
                              }
                              aria-pressed={isSaved}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                                isSaved
                                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {isSaved ? (
                                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{isSaved ? 'Saved' : 'Save Job'}</span>
                            </button>
                          </div>

                          {/* Metadata strip */}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>
                                {job.location} &middot; {job.workplaceType}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Briefcase className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>
                                {formatExperienceLabel(job.experienceMin, job.experienceMax)}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>
                                {job.vacancies}{' '}
                                {job.vacancies === 1 ? 'vacancy' : 'vacancies'}
                              </span>
                            </span>
                          </div>

                          {/* Salary / Undisclosed */}
                          <div className="text-xs">
                            {job.salaryVisible ? (
                              <p className="inline-flex items-center gap-1.5 font-medium text-slate-900 tabular-nums">
                                <IndianRupee
                                  className="h-3.5 w-3.5 text-indigo-700 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {formatCompensationSummary({
                                    salaryMin: job.salaryMin,
                                    salaryMax: job.salaryMax,
                                    stipend: job.stipend,
                                    currency: job.currency,
                                    salaryFrequency: job.salaryFrequency,
                                  })}
                                </span>
                              </p>
                            ) : (
                              <p className="inline-flex items-center gap-1.5 text-slate-500">
                                <EyeOff
                                  className="h-3.5 w-3.5 text-slate-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Compensation undisclosed by employer</span>
                              </p>
                            )}
                          </div>

                          {visibleSkills.length > 0 && (
                            <p className="text-xs text-slate-700">
                              <strong className="font-medium text-slate-500">Required:</strong>{' '}
                              {visibleSkills.join(' · ')}
                              {overflowSkills > 0 ? ` (+${overflowSkills} more)` : ''}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="text-xs text-slate-600 flex items-center gap-1.5 tabular-nums">
                            <Calendar
                              className="h-3.5 w-3.5 text-slate-400 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              Apply by <strong className="font-medium text-slate-900">{deadline.dateLabel}</strong>
                              {deadline.remainingLabel ? ` (${deadline.remainingLabel})` : ''}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setAssistantTarget({
                                  targetType: 'internal',
                                  jobId: job.jobId,
                                  jobSnapshot: {
                                    title: job.title,
                                    companyName: job.companyName,
                                    location: job.location,
                                    workplaceType: job.workplaceType,
                                    employmentType: job.employmentType,
                                    requiredSkills: job.requiredSkills,
                                    description: job.description,
                                    graduationYears: job.graduationYears,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                              <span>AI Prep</span>
                            </button>

                            {appliedJobMap.has(job.jobId) ? (
                              <Link
                                to={ROUTES.STUDENT_MY_APPLICATIONS}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Applied ({appliedJobMap.get(job.jobId)?.status})</span>
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setApplyingInternalJob(job)}
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Apply Directly</span>
                              </button>
                            )}

                            <Link
                              to={ROUTES.studentJobDetailPath(job.jobId)}
                              className="inline-flex items-center justify-center rounded-lg bg-indigo-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-800 transition-colors whitespace-nowrap"
                            >
                              View Details
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            ) : null}

            {/* Pagination for internal/saved jobs */}
            {activeListCount > PAGE_SIZE && (
              <nav
                aria-label="Job listings pagination"
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs"
              >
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
                <span className="font-medium text-slate-700 tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </nav>
            )}

            {/* External Opportunities Error State (Never misclassified as empty state) */}
            {externalJobsError && (
              <section
                role="alert"
                aria-label="External opportunities loading error"
                className="rounded-xl border border-red-200 bg-red-50/70 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle
                    className="h-5 w-5 text-red-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
                      {externalJobsError.categoryLabel}
                    </p>
                    <p className="text-sm font-medium text-red-900">
                      {externalJobsError.message}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadPortalData()}
                  className="shrink-0 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry External Jobs</span>
                </Button>
              </section>
            )}

            {/* Aggregated External Opportunities Empty / Unconfigured / Pending / Failed State */}
            {!externalJobsError &&
              externalJobsLoaded &&
              externalJobs.length === 0 &&
              (() => {
                const sources = externalJobsMeta?.sources ?? [];
                const erroredSources = sources.filter(
                  (s) =>
                    s.enabled &&
                    (s.connectionStatus === 'error' ||
                      s.connectionStatus === 'rate_limited'),
                );
                const configuredEnabledSources = sources.filter(
                  (s) => s.enabled && s.configured,
                );
                const hasSourcesMeta = sources.length > 0;
                const neverSynced = externalJobsMeta?.lastSuccessfulSyncAtMs === null;

                let badgeLabel = 'External Aggregated Roles · Synced Empty State';
                let containerClasses = 'border-slate-200 bg-slate-50/70';
                let labelClasses = 'text-sky-800';
                let detailLine =
                  '0 active external opportunities are currently available from authorized external feeds.';

                if (erroredSources.length > 0) {
                  badgeLabel = 'External Aggregated Roles · Provider Sync Failed';
                  containerClasses = 'border-amber-200 bg-amber-50/70';
                  labelClasses = 'text-amber-900';
                  const failedList = erroredSources
                    .map((s) => `${s.name}: ${s.lastErrorMessage || s.statusMessage}`)
                    .join(' | ');
                  detailLine = `0 active external opportunities are currently available because external provider sync reported errors (${failedList}).`;
                } else if (hasSourcesMeta && configuredEnabledSources.length === 0) {
                  badgeLabel = 'External Aggregated Roles · Providers Unconfigured';
                  containerClasses = 'border-amber-200 bg-amber-50/50';
                  labelClasses = 'text-amber-900';
                  detailLine =
                    '0 active external opportunities are currently available because external job providers are not configured or enabled yet.';
                } else if (neverSynced) {
                  badgeLabel = 'External Aggregated Roles · Sync Pending';
                  containerClasses = 'border-slate-200 bg-slate-50/90';
                  labelClasses = 'text-slate-700';
                  detailLine =
                    '0 active external opportunities are currently available. Authorized providers are waiting for an administrator to execute the first sync.';
                }

                const officialLinks = externalJobsMeta?.officialSearchLinks ?? [];

                return (
                  <section
                    aria-label="No active external opportunities"
                    className={`rounded-xl border ${containerClasses} p-5 space-y-3`}
                  >
                    <div className="space-y-1">
                      <p className={`text-xs font-medium flex items-center gap-1.5 ${labelClasses}`}>
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{badgeLabel}</span>
                      </p>
                      <p className="text-sm font-medium text-slate-800">{detailLine}</p>
                    </div>

                    {officialLinks.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-500 font-medium">
                          Official External Search Portals:
                        </span>
                        {officialLinks.map((link) => (
                          <a
                            key={link.platform}
                            href={link.searchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <span>{link.platform}</span>
                            <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })()}

            {/* Aggregated External Opportunities (Official Redirect Workflow) */}
            {!externalJobsError && activeExternalJobs.length > 0 && (
              <section
                aria-label="External opportunities from authorized job feeds"
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-4">
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-sky-800 flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        External Aggregated Roles &middot;{' '}
                        {externalJobsMeta?.activeCount ?? activeExternalJobs.length} Active
                        {externalJobsMeta?.newTodayCount
                          ? ` · ${externalJobsMeta.newTodayCount} New Today`
                          : ''}
                      </span>
                    </p>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Authorized External Opportunities ({activeExternalJobs.length})
                    </h3>
                    <p className="text-xs text-slate-600">
                      These listings redirect to the official employer website. TalentIQ AI never submits external applications automatically; optional tracking stays labeled Student-Reported.
                    </p>
                  </div>
                  <Link
                    to={ROUTES.STUDENT_MY_APPLICATIONS}
                    className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    View External Tracker
                  </Link>
                </div>

                {externalJobsMeta?.isStaleWarning && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                    External feed cache has not been refreshed in over 36 hours. Verify live availability on the official employer application page.
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {activeExternalJobs.map(renderExternalJobCard)}
                </div>

                {(externalJobsMeta?.officialSearchLinks?.length ?? 0) > 0 && (
                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500 font-medium">
                      More Official Job Portals:
                    </span>
                    {(externalJobsMeta?.officialSearchLinks ?? []).map((link) => (
                      <a
                        key={link.platform}
                        href={link.searchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <span>{link.platform}</span>
                        <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Open Campus Placement Drives inline preview when viewing All Jobs */}
            {activeTab === 'all' && filteredCampusDrives.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Active Campus Placement Drives ({filteredCampusDrives.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('campus')}
                    className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                  >
                    View All Campus Drives
                  </button>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredCampusDrives.slice(0, 4).map(renderCampusDriveCard)}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {applyingInternalJob && (
        <InternalApplicationModal
          job={applyingInternalJob}
          onClose={() => setApplyingInternalJob(null)}
          onSubmitted={(created) => {
            setStudentApplications((prev) => [
              created,
              ...prev.filter((item) => item.applicationId !== created.applicationId),
            ]);
            setApplyingInternalJob(null);
            setActionNotice(
              `Submitted direct application for "${created.jobTitle}". View updates in My Applications.`,
            );
          }}
        />
      )}

      {trackingExternalJob && (
        <ExternalApplicationTrackerModal
          job={trackingExternalJob}
          existingRecord={externalTrackedMap.get(trackingExternalJob.jobId) ?? null}
          universalProfile={universalProfile}
          onClose={() => setTrackingExternalJob(null)}
          onSaved={(saved) => {
            setExternalTrackedApps((prev) => [
              saved,
              ...prev.filter((item) => item.applicationId !== saved.applicationId),
            ]);
            setTrackingExternalJob(null);
            setActionNotice(
              `Saved external tracker entry for "${saved.jobTitle}" (${saved.status}).`,
            );
          }}
        />
      )}

      {assistantTarget && (
        <AiApplicationAssistantModal
          targetType={assistantTarget.targetType}
          jobId={assistantTarget.jobId}
          universalProfile={universalProfile}
          jobSnapshot={assistantTarget.jobSnapshot}
          onClose={() => setAssistantTarget(null)}
        />
      )}
    </DashboardLayout>
  );
}
