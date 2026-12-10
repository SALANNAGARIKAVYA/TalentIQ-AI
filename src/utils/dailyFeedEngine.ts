import { evaluateDeterministicJobMatch } from '../schemas/jobMatchSchema';
import type {
  AppNotificationRecord,
  DailyFeedCategoryId,
  ExternalJobRecord,
  JobPostingRecord,
  PersonalizedFeedItem,
  PersonalizedJobDigest,
  ResumeAnalysisRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
  StudentJobPreferencesRecord,
  StudentMatchingPreferences,
  UnifiedStudentJobItem,
} from '../types';
import { normalizeSkillName } from './skillCoverage';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const TWO_DAYS_MS = 48 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;
const FOURTEEN_DAYS_MS = 14 * ONE_DAY_MS;

function sanitizeNotifIdPart(value: string, maxLen = 48): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen) || 'item';
}

export function buildDeterministicNotificationId(
  prefix: string,
  uid: string,
  subjectId: string,
): string {
  const raw = `${sanitizeNotifIdPart(prefix, 24)}__${sanitizeNotifIdPart(uid, 32)}__${sanitizeNotifIdPart(subjectId, 56)}`;
  return raw.slice(0, 128);
}

export function formatIstDateKey(ms: number): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms));
    return parts.replace(/[^0-9-]/g, '');
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function formatIstTimestampLabel(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return 'Not yet synced';
  try {
    return `${new Date(ms).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })} IST`;
  } catch {
    return new Date(ms).toISOString();
  }
}

export function isActiveUnexpiredUnifiedJob(
  job: Pick<
    UnifiedStudentJobItem,
    'applicationDeadlineMs' | 'matchCandidateRecord'
  >,
  nowMs = Date.now(),
): boolean {
  const status = job.matchCandidateRecord?.status;
  const eff = job.matchCandidateRecord?.effectiveStatus;
  if (status && status !== 'published') return false;
  if (eff && eff !== 'published') return false;
  if (
    typeof job.applicationDeadlineMs === 'number' &&
    job.applicationDeadlineMs > 0 &&
    job.applicationDeadlineMs <= nowMs
  ) {
    return false;
  }
  return true;
}

export function isFresherOpportunity(job: UnifiedStudentJobItem): boolean {
  if ((job.experienceMin ?? 0) === 0 && (job.experienceMax ?? 1) <= 1) {
    return true;
  }
  const text = `${job.title} ${job.description}`;
  return /\b(fresher|freshers|entry[\s-]level|junior\s+(?:developer|engineer|analyst)|0\s*[-–to]+\s*1\s*yr|0-1\s*years|new\s*grad)\b/i.test(
    text,
  );
}

export function isGraduateTraineeOpportunity(job: UnifiedStudentJobItem): boolean {
  const text = `${job.title} ${job.description}`;
  return /\b(graduate\s*(?:engineer\s*)?trainee|management\s*trainee|graduate\s*program|trainee\s*engineer|apprentice(?:ship)?|fellowship|associate\s*(?:software\s*)?engineer)\b/i.test(
    text,
  );
}

export function isInternshipOpportunity(job: UnifiedStudentJobItem): boolean {
  if (job.employmentType === 'Internship') return true;
  return /\b(intern|internship|summer\s*analyst|co-?op)\b/i.test(job.title);
}

export function isOffCampusDriveOpportunity(job: UnifiedStudentJobItem): boolean {
  const text = `${job.title} ${job.description} ${job.matchCandidateRecord?.additionalInfo ?? ''}`;
  if (
    /\b(off[\s-]?campus|recruitment\s*drive|hiring\s*drive|hiring\s*challenge|walk[\s-]?in|batch\s*(?:of\s*)?202[4-9]|202[4-9]\s*batch)\b/i.test(
      text,
    )
  ) {
    return true;
  }
  const gradYears = job.matchCandidateRecord?.graduationYears ?? [];
  return job.origin === 'recruiter' && gradYears.length > 0 && (job.experienceMin ?? 0) === 0;
}

function toMatchingPrefs(
  prefs: StudentJobPreferencesRecord | null | undefined,
): StudentMatchingPreferences {
  const combinedLocations = Array.from(
    new Set([
      ...(prefs?.preferredLocations ?? []),
      ...(prefs?.preferredCountries ?? []),
    ]),
  ).slice(0, 10);

  return {
    preferredLocations: combinedLocations,
    preferredWorkplaceTypes: prefs?.preferredWorkplaceTypes ?? [],
    preferredEmploymentTypes: prefs?.preferredEmploymentTypes ?? [],
    yearsOfExperience:
      prefs?.experienceLevel === 'fresher'
        ? 0
        : prefs?.experienceLevel === '0-2'
          ? 1
          : prefs?.experienceLevel === '2-5'
            ? 3
            : prefs?.experienceLevel === '5+'
              ? 6
              : null,
    graduationYear: prefs?.graduationYear ?? null,
    highestEducation: '',
  };
}

export function evaluatePersonalizedFeedItem(params: {
  job: UnifiedStudentJobItem;
  discoveredAtMs: number | null;
  resume: ResumeAnalysisRecord | null;
  preferences: StudentJobPreferencesRecord | null;
  isSaved: boolean;
  nowMs?: number;
}): PersonalizedFeedItem {
  const nowMs = params.nowMs ?? Date.now();
  const { job, discoveredAtMs, resume, preferences, isSaved } = params;

  const isNewlyPostedToday =
    typeof job.postedAtMs === 'number' &&
    job.postedAtMs > 0 &&
    nowMs - job.postedAtMs <= ONE_DAY_MS;

  const effectiveDiscoveredMs = discoveredAtMs ?? job.postedAtMs;
  const isRecentlyDiscovered =
    typeof effectiveDiscoveredMs === 'number' &&
    effectiveDiscoveredMs > 0 &&
    nowMs - effectiveDiscoveredMs <= TWO_DAYS_MS;

  const isFresherRole = isFresherOpportunity(job);
  const isGraduateTrainee = isGraduateTraineeOpportunity(job);
  const isInternship = isInternshipOpportunity(job);
  const isOffCampusDrive = isOffCampusDriveOpportunity(job);
  const isRemote = job.workplaceType === 'Remote';

  const daysUntilDeadline =
    typeof job.applicationDeadlineMs === 'number' &&
    job.applicationDeadlineMs > nowMs
      ? Math.ceil((job.applicationDeadlineMs - nowMs) / ONE_DAY_MS)
      : null;
  const hasUpcomingDeadline =
    daysUntilDeadline !== null && daysUntilDeadline <= 14;

  const whyRecommended: string[] = [];
  let prefBonus = 0;

  // 1. Resume-grounded deterministic compatibility
  let matchScore: number | null = null;
  let compatibilityBand: PersonalizedFeedItem['compatibilityBand'] = null;
  let matchedSkills: string[] = [];
  let missingSkills: string[] = [...job.requiredSkills];
  let eligibilityConcerns: string[] = [];

  if (resume) {
    const det = evaluateDeterministicJobMatch(
      resume,
      job.matchCandidateRecord,
      toMatchingPrefs(preferences),
    );
    matchScore = det.overallScore;
    compatibilityBand = det.compatibilityBand;
    matchedSkills = det.matchedRequiredSkills;
    missingSkills = det.missingRequiredSkills;
    eligibilityConcerns = det.eligibilityConcerns;

    if (det.matchedRequiredSkills.length > 0) {
      whyRecommended.push(
        `${det.matchedRequiredSkills.length} evidenced resume skill${
          det.matchedRequiredSkills.length > 1 ? 's' : ''
        } align (${det.matchedRequiredSkills.slice(0, 3).join(', ')})`,
      );
    }
  }

  // 2. Career Preferences alignment (explicitly transparent & preference-driven)
  const titleAndDescLower = `${job.title} ${job.description} ${job.matchCandidateRecord?.category ?? ''} ${job.matchCandidateRecord?.department ?? ''}`.toLowerCase();

  if (preferences?.preferredRoles?.length) {
    const matchedRole = preferences.preferredRoles.find((role) =>
      job.title.toLowerCase().includes(role.trim().toLowerCase()),
    );
    if (matchedRole) {
      prefBonus += 14;
      whyRecommended.push(`Matches preferred role: ${matchedRole}`);
    }
  }

  if (preferences?.preferredIndustries?.length) {
    const matchedInd = preferences.preferredIndustries.find((ind) =>
      titleAndDescLower.includes(ind.trim().toLowerCase()),
    );
    if (matchedInd) {
      prefBonus += 8;
      whyRecommended.push(`Matches preferred industry focus: ${matchedInd}`);
    }
  }

  if (preferences?.preferredSkills?.length) {
    const jobSkillSet = new Set(
      [...job.requiredSkills, ...job.preferredSkills].map((s) =>
        normalizeSkillName(s),
      ),
    );
    const prefMatched = preferences.preferredSkills.filter(
      (s) =>
        jobSkillSet.has(normalizeSkillName(s)) ||
        titleAndDescLower.includes(s.trim().toLowerCase()),
    );
    if (prefMatched.length > 0) {
      prefBonus += Math.min(12, prefMatched.length * 4);
      if (!resume) {
        matchedSkills = Array.from(new Set([...matchedSkills, ...prefMatched]));
      }
      whyRecommended.push(
        `Aligns with preferred skills (${prefMatched.slice(0, 3).join(', ')})`,
      );
    }
  }

  const locLower = `${job.location} ${job.country}`.toLowerCase();
  if (
    preferences?.preferredWorkplaceTypes?.includes(job.workplaceType)
  ) {
    prefBonus += 6;
    whyRecommended.push(`Matches ${job.workplaceType} work mode preference`);
  }

  const locationTokens = [
    ...(preferences?.preferredLocations ?? []),
    ...(preferences?.preferredCountries ?? []),
  ].filter(Boolean);
  if (locationTokens.length > 0) {
    const matchedLoc = locationTokens.find((loc) =>
      locLower.includes(loc.trim().toLowerCase()),
    );
    if (matchedLoc || (job.workplaceType === 'Remote' && locationTokens.some((l) => /remote/i.test(l)))) {
      prefBonus += 8;
      whyRecommended.push(
        matchedLoc
          ? `Matches preferred location: ${matchedLoc}`
          : 'Remote opportunity matching location preference',
      );
    }
  }

  if (
    preferences?.preferredEmploymentTypes?.includes(job.employmentType) ||
    (preferences?.openToInternships && isInternship)
  ) {
    prefBonus += 6;
    whyRecommended.push(`Matches ${job.employmentType} preference`);
  }

  if (preferences?.experienceLevel === 'fresher' && isFresherRole) {
    prefBonus += 8;
    whyRecommended.push('Matches Fresher / Entry-level experience preference');
  } else if (
    preferences?.graduationYear &&
    job.matchCandidateRecord?.graduationYears?.includes(preferences.graduationYear)
  ) {
    prefBonus += 8;
    whyRecommended.push(`Eligible for ${preferences.graduationYear} graduating batch`);
  }

  if (
    typeof preferences?.minimumSalary === 'number' &&
    preferences.minimumSalary > 0 &&
    job.salaryVisible &&
    job.currency === preferences.currency &&
    (job.salaryMax ?? job.salaryMin ?? 0) >= preferences.minimumSalary
  ) {
    prefBonus += 6;
    whyRecommended.push(
      `Meets disclosed minimum compensation target (${preferences.currency})`,
    );
  }

  // 3. Freshness boost (never overwrites core compatibility)
  let freshnessBonus = 0;
  if (isNewlyPostedToday) {
    freshnessBonus += 6;
    whyRecommended.push('Newly posted by employer within 24 hours');
  } else if (isRecentlyDiscovered) {
    freshnessBonus += 3;
    whyRecommended.push('Recently discovered during latest feed sync');
  }

  if (job.isVerifiedEmployer) {
    freshnessBonus += 3;
  }

  const baseScore = matchScore !== null ? matchScore * 0.72 : 35;
  const personalizedScore = Math.max(
    0,
    Math.min(100, Math.round(baseScore + prefBonus + freshnessBonus)),
  );

  if (whyRecommended.length === 0) {
    whyRecommended.push(
      job.isIndiaOrRemote
        ? 'Active verified opening in India or Remote track'
        : `Active opportunity via ${job.sourceLabel}`,
    );
  }

  return {
    job,
    discoveredAtMs: effectiveDiscoveredMs ?? null,
    isNewlyPostedToday,
    isRecentlyDiscovered,
    isFresherRole,
    isGraduateTrainee,
    isInternship,
    isOffCampusDrive,
    isRemote,
    hasUpcomingDeadline,
    daysUntilDeadline,
    isSaved,
    matchScore,
    compatibilityBand,
    personalizedScore,
    matchedSkills,
    missingSkills,
    whyRecommended: whyRecommended.slice(0, 5),
    eligibilityConcerns,
  };
}

export function filterDailyFeedItems(
  items: readonly PersonalizedFeedItem[],
  category: DailyFeedCategoryId,
): PersonalizedFeedItem[] {
  switch (category) {
    case 'new_today':
      return items.filter((i) => i.isNewlyPostedToday);
    case 'recently_discovered':
      return items.filter((i) => i.isRecentlyDiscovered);
    case 'ai_recommended':
      return items.filter(
        (i) =>
          (i.matchScore !== null && i.matchScore >= 50) ||
          i.personalizedScore >= 55,
      );
    case 'fresher':
      return items.filter((i) => i.isFresherRole);
    case 'graduate_trainee':
      return items.filter((i) => i.isGraduateTrainee);
    case 'internships':
      return items.filter((i) => i.isInternship);
    case 'off_campus':
      return items.filter((i) => i.isOffCampusDrive);
    case 'remote':
      return items.filter((i) => i.isRemote);
    case 'upcoming_deadlines':
      return items
        .filter((i) => i.hasUpcomingDeadline)
        .sort(
          (a, b) =>
            (a.daysUntilDeadline ?? 999) - (b.daysUntilDeadline ?? 999),
        );
    case 'saved':
      return items.filter((i) => i.isSaved);
    case 'all':
    default:
      return [...items];
  }
}

export function computeDailyFeedCounts(
  items: readonly PersonalizedFeedItem[],
): Record<DailyFeedCategoryId, number> {
  return {
    all: items.length,
    new_today: items.filter((i) => i.isNewlyPostedToday).length,
    recently_discovered: items.filter((i) => i.isRecentlyDiscovered).length,
    ai_recommended: items.filter(
      (i) =>
        (i.matchScore !== null && i.matchScore >= 50) ||
        i.personalizedScore >= 55,
    ).length,
    fresher: items.filter((i) => i.isFresherRole).length,
    graduate_trainee: items.filter((i) => i.isGraduateTrainee).length,
    internships: items.filter((i) => i.isInternship).length,
    off_campus: items.filter((i) => i.isOffCampusDrive).length,
    remote: items.filter((i) => i.isRemote).length,
    upcoming_deadlines: items.filter((i) => i.hasUpcomingDeadline).length,
    saved: items.filter((i) => i.isSaved).length,
  };
}

export function evaluateSavedJobDeadlines(params: {
  savedInternalJobs: readonly SavedJobRecord[];
  savedExternalJobs: readonly SavedExternalJobRecord[];
  nowMs?: number;
}): PersonalizedJobDigest['upcomingDeadlines'] {
  const nowMs = params.nowMs ?? Date.now();
  const deadlines: PersonalizedJobDigest['upcomingDeadlines'] = [];

  for (const job of params.savedInternalJobs) {
    const deadlineMs = job.applicationDeadline?.toMillis?.() ?? null;
    if (!deadlineMs || deadlineMs <= nowMs) continue;
    const daysRemaining = Math.ceil((deadlineMs - nowMs) / ONE_DAY_MS);
    if (daysRemaining > 7) continue;
    const reminderWindow: 1 | 3 | 7 =
      daysRemaining <= 1 ? 1 : daysRemaining <= 3 ? 3 : 7;
    deadlines.push({
      jobId: job.jobId,
      title: job.jobTitle,
      companyName: job.companyName,
      origin: 'recruiter',
      sourceLabel: 'TalentIQ Recruiter',
      deadlineMs,
      daysRemaining,
      reminderWindow,
      actionPath: `/student/job-matching/${job.jobId}`,
    });
  }

  for (const job of params.savedExternalJobs) {
    const deadlineMs = job.applicationDeadlineMs;
    if (!deadlineMs || deadlineMs <= nowMs) continue;
    const daysRemaining = Math.ceil((deadlineMs - nowMs) / ONE_DAY_MS);
    if (daysRemaining > 7) continue;
    const reminderWindow: 1 | 3 | 7 =
      daysRemaining <= 1 ? 1 : daysRemaining <= 3 ? 3 : 7;
    deadlines.push({
      jobId: job.jobId,
      title: job.jobTitle,
      companyName: job.companyName,
      origin: 'external',
      sourceLabel: job.sourceLabel,
      deadlineMs,
      daysRemaining,
      reminderWindow,
      actionPath: '/student/daily-job-feed',
    });
  }

  return deadlines.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export function generatePersonalizedDigest(params: {
  rankedItems: readonly PersonalizedFeedItem[];
  savedInternalJobs: readonly SavedJobRecord[];
  savedExternalJobs: readonly SavedExternalJobRecord[];
  preferences: StudentJobPreferencesRecord | null;
  smtpConfigured: boolean;
  nowMs?: number;
}): PersonalizedJobDigest {
  const nowMs = params.nowMs ?? Date.now();
  const frequency = params.preferences?.digestFrequency ?? 'daily';
  const windowMs = frequency === 'weekly' ? SEVEN_DAYS_MS : ONE_DAY_MS;
  const cutoffMs = nowMs - windowMs;

  const newlyDiscoveredMatchingJobs = params.rankedItems
    .filter((item) => {
      const ts = item.discoveredAtMs ?? item.job.postedAtMs ?? 0;
      return ts >= cutoffMs && item.personalizedScore >= 45;
    })
    .slice(0, 5);

  const relevantInternships = params.rankedItems
    .filter((item) => item.isInternship)
    .slice(0, 4);

  const fresherOpportunities = params.rankedItems
    .filter((item) => item.isFresherRole || item.isGraduateTrainee || item.isOffCampusDrive)
    .slice(0, 4);

  const upcomingDeadlines = evaluateSavedJobDeadlines({
    savedInternalJobs: params.savedInternalJobs,
    savedExternalJobs: params.savedExternalJobs,
    nowMs,
  });

  const topRecommendedJobs = params.rankedItems.slice(0, 5);

  // Build grounded preparation activities strictly from missing required skills in top active matches
  const missingSkillCounts = new Map<string, number>();
  for (const item of topRecommendedJobs) {
    for (const skill of item.missingSkills.slice(0, 5)) {
      const clean = skill.trim();
      if (!clean) continue;
      missingSkillCounts.set(clean, (missingSkillCounts.get(clean) ?? 0) + 1);
    }
  }
  const topMissingSkills = Array.from(missingSkillCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const suggestedPrepActivities: string[] = [];
  if (topMissingSkills.length > 0) {
    for (const [skill, count] of topMissingSkills) {
      suggestedPrepActivities.push(
        `Strengthen ${skill} — requested by ${count} of your top active matching roles.`,
      );
    }
  }
  if (upcomingDeadlines.length > 0) {
    suggestedPrepActivities.push(
      `Review ${upcomingDeadlines[0].title} (${upcomingDeadlines[0].daysRemaining} day${
        upcomingDeadlines[0].daysRemaining === 1 ? '' : 's'
      } remaining) and finalize tailored resume bullets.`,
    );
  }
  if (suggestedPrepActivities.length === 0) {
    suggestedPrepActivities.push(
      'Run or refresh your AI Skill Gap Analysis and Learning Roadmap to uncover target-role preparation tasks.',
    );
  }

  const enabledByUser = Boolean(params.preferences?.emailAlertsOptIn);
  const periodLabel =
    frequency === 'off'
      ? 'Digest Paused (In-App Preview Available)'
      : frequency === 'weekly'
        ? 'Weekly Career Digest (Last 7 Days)'
        : 'Daily Career Digest (Last 24 Hours)';

  return {
    frequency,
    periodLabel,
    generatedAtMs: nowMs,
    newlyDiscoveredMatchingJobs,
    relevantInternships,
    fresherOpportunities,
    upcomingDeadlines,
    topRecommendedJobs,
    suggestedPrepActivities,
    emailDeliveryStatus: {
      enabledByUser,
      smtpConfigured: params.smtpConfigured,
      delivered: false,
      note: !enabledByUser
        ? 'Email delivery is off in your preferences. Enable opt-in email digests on Job Preferences once SMTP is configured.'
        : params.smtpConfigured
          ? 'Email opt-in saved and SMTP credentials detected; unattended email dispatch runs only via verified scheduled delivery tests.'
          : 'In-app digest is active. Automated email delivery requires SMTP_HOST, SMTP_USER, and SMTP_PASS server configuration.',
    },
  };
}

export function buildDeterministicStudentJobNotifications(params: {
  uid: string;
  rankedItems: readonly PersonalizedFeedItem[];
  savedInternalJobs: readonly SavedJobRecord[];
  savedExternalJobs: readonly SavedExternalJobRecord[];
  activeInternalJobIds?: ReadonlySet<string>;
  activeExternalJobIds?: ReadonlySet<string>;
  preferences: StudentJobPreferencesRecord | null;
  nowMs?: number;
  persistedMode?: boolean;
}): AppNotificationRecord[] {
  const nowMs = params.nowMs ?? Date.now();
  const { uid, preferences } = params;
  const alertsEnabled = preferences?.inAppAlertsEnabled ?? true;
  if (!alertsEnabled) {
    return [];
  }

  const notifications: AppNotificationRecord[] = [];
  const seenIds = new Set<string>();
  const pushUnique = (item: AppNotificationRecord) => {
    if (seenIds.has(item.notificationId)) return;
    seenIds.add(item.notificationId);
    notifications.push(item);
  };

  // 1. Saved job deadline reminders (7d / 3d / 1d windows; only when deadline is known & valid)
  if (preferences?.deadlineRemindersEnabled !== false) {
    const deadlines = evaluateSavedJobDeadlines({
      savedInternalJobs: params.savedInternalJobs,
      savedExternalJobs: params.savedExternalJobs,
      nowMs,
    });
    for (const dl of deadlines.slice(0, 6)) {
      if (!dl.reminderWindow) continue;
      const notificationId = buildDeterministicNotificationId(
        `dl${dl.reminderWindow}d`,
        uid,
        dl.jobId,
      );
      pushUnique({
        notificationId,
        recipientUid: uid,
        actorUid: 'system_job_engine',
        category: 'deadline_reminder',
        title: `Deadline in ${dl.daysRemaining} day${dl.daysRemaining === 1 ? '' : 's'}: ${dl.title}`.slice(0, 160),
        message: `${dl.companyName} (${dl.sourceLabel}) closes on ${new Date(dl.deadlineMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (${dl.reminderWindow}-day reminder).`.slice(0, 400),
        applicationId: null,
        jobId: dl.jobId,
        relatedStatus: null,
        actionPath: dl.actionPath,
        read: false,
        readAtMs: null,
        createdAtMs: nowMs,
        sourceLabel: dl.sourceLabel,
        deadlineWindowDays: dl.reminderWindow,
        persisted: Boolean(params.persistedMode),
      });
    }
  }

  // 2. Saved job status changes (when saved job is no longer in active listings)
  if (params.activeInternalJobIds) {
    for (const saved of params.savedInternalJobs) {
      if (!params.activeInternalJobIds.has(saved.jobId)) {
        const notificationId = buildDeterministicNotificationId(
          'saved_closed',
          uid,
          saved.jobId,
        );
        pushUnique({
          notificationId,
          recipientUid: uid,
          actorUid: 'system_job_engine',
          category: 'saved_job_status',
          title: `Saved job no longer active: ${saved.jobTitle}`.slice(0, 160),
          message: `${saved.companyName} posting is closed or its application deadline passed.`.slice(0, 400),
          applicationId: null,
          jobId: saved.jobId,
          relatedStatus: null,
          actionPath: '/student/job-matching',
          read: false,
          readAtMs: null,
          createdAtMs: nowMs,
          sourceLabel: 'TalentIQ Recruiter',
          persisted: Boolean(params.persistedMode),
        });
      }
    }
  }

  if (params.activeExternalJobIds) {
    for (const savedExt of params.savedExternalJobs) {
      if (!params.activeExternalJobIds.has(savedExt.jobId)) {
        const notificationId = buildDeterministicNotificationId(
          'saved_ext_stale',
          uid,
          savedExt.jobId,
        );
        pushUnique({
          notificationId,
          recipientUid: uid,
          actorUid: 'system_job_engine',
          category: 'saved_job_status',
          title: `Saved external role updated: ${savedExt.jobTitle}`.slice(0, 160),
          message: `${savedExt.companyName} (${savedExt.sourceLabel}) was marked expired or stale during sync.`.slice(0, 400),
          applicationId: null,
          jobId: savedExt.jobId,
          relatedStatus: null,
          actionPath: '/student/daily-job-feed',
          read: false,
          readAtMs: null,
          createdAtMs: nowMs,
          sourceLabel: savedExt.sourceLabel,
          persisted: Boolean(params.persistedMode),
        });
      }
    }
  }

  // 3. New matching job, internship, & fresher/off-campus drive alerts
  for (const item of params.rankedItems) {
    if (notifications.length >= 16) break;
    const isStrongMatch =
      (item.matchScore !== null && item.matchScore >= 60) ||
      item.personalizedScore >= 65;
    const isFresh = item.isNewlyPostedToday || item.isRecentlyDiscovered;
    if (!isFresh && !isStrongMatch) continue;

    if (item.isInternship && preferences?.openToInternships !== false) {
      const notificationId = buildDeterministicNotificationId(
        'intern',
        uid,
        item.job.jobId,
      );
      pushUnique({
        notificationId,
        recipientUid: uid,
        actorUid: 'system_job_engine',
        category: 'new_internship',
        title: `New Internship: ${item.job.title}`.slice(0, 160),
        message: `${item.job.companyName} · ${item.job.location} (${item.job.sourceLabel}). ${item.whyRecommended[0] ?? ''}`.slice(0, 400),
        applicationId: null,
        jobId: item.job.jobId,
        relatedStatus: null,
        actionPath:
          item.job.origin === 'recruiter'
            ? `/student/job-matching/${item.job.jobId}`
            : '/student/daily-job-feed',
        read: false,
        readAtMs: null,
        createdAtMs: item.discoveredAtMs ?? item.job.postedAtMs ?? nowMs,
        sourceLabel: item.job.sourceLabel,
        persisted: Boolean(params.persistedMode),
      });
    } else if (item.isOffCampusDrive || item.isFresherRole) {
      const notificationId = buildDeterministicNotificationId(
        'fresher',
        uid,
        item.job.jobId,
      );
      pushUnique({
        notificationId,
        recipientUid: uid,
        actorUid: 'system_job_engine',
        category: 'fresher_drive',
        title: `${item.isOffCampusDrive ? 'Off-Campus Drive' : 'Fresher Role'}: ${item.job.title}`.slice(0, 160),
        message: `${item.job.companyName} · ${item.job.location} (${item.job.sourceLabel}). ${item.whyRecommended[0] ?? ''}`.slice(0, 400),
        applicationId: null,
        jobId: item.job.jobId,
        relatedStatus: null,
        actionPath:
          item.job.origin === 'recruiter'
            ? `/student/job-matching/${item.job.jobId}`
            : '/student/daily-job-feed',
        read: false,
        readAtMs: null,
        createdAtMs: item.discoveredAtMs ?? item.job.postedAtMs ?? nowMs,
        sourceLabel: item.job.sourceLabel,
        persisted: Boolean(params.persistedMode),
      });
    } else if (isStrongMatch) {
      const notificationId = buildDeterministicNotificationId(
        'match',
        uid,
        item.job.jobId,
      );
      pushUnique({
        notificationId,
        recipientUid: uid,
        actorUid: 'system_job_engine',
        category: 'job_match',
        title: `Matching Role: ${item.job.title}`.slice(0, 160),
        message: `${item.job.companyName} (${item.job.sourceLabel})${
          item.matchScore !== null ? ` · Advisory fit ${item.matchScore}%` : ''
        }. ${item.whyRecommended[0] ?? ''}`.slice(0, 400),
        applicationId: null,
        jobId: item.job.jobId,
        relatedStatus: null,
        actionPath:
          item.job.origin === 'recruiter'
            ? `/student/job-matching/${item.job.jobId}`
            : '/student/daily-job-feed',
        read: false,
        readAtMs: null,
        createdAtMs: item.discoveredAtMs ?? item.job.postedAtMs ?? nowMs,
        sourceLabel: item.job.sourceLabel,
        persisted: Boolean(params.persistedMode),
      });
    }
  }

  // 4. Career prep recommendation alert (deterministic per IST day)
  const topMissing = params.rankedItems
    .slice(0, 5)
    .flatMap((i) => i.missingSkills)
    .filter(Boolean);
  if (topMissing.length > 0) {
    const dateKey = formatIstDateKey(nowMs);
    const uniqueTopMissing = Array.from(new Set(topMissing)).slice(0, 3);
    const notificationId = buildDeterministicNotificationId(
      'prep',
      uid,
      dateKey,
    );
    pushUnique({
      notificationId,
      recipientUid: uid,
      actorUid: 'system_job_engine',
      category: 'career_prep',
      title: `Career Prep Recommendation (${dateKey})`.slice(0, 160),
      message: `Top skill gaps across your recommended live roles: ${uniqueTopMissing.join(', ')}. Review your Learning Roadmap to prepare.`.slice(0, 400),
      applicationId: null,
      jobId: null,
      relatedStatus: null,
      actionPath: '/student/learning-roadmap',
      read: false,
      readAtMs: null,
      createdAtMs: nowMs,
      sourceLabel: 'TalentIQ Career Intelligence',
      persisted: Boolean(params.persistedMode),
    });
  }

  return notifications.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function extractExternalDiscoveredMap(
  externalJobs: readonly ExternalJobRecord[],
): Map<string, number> {
  return new Map(externalJobs.map((j) => [j.jobId, j.fetchedAtMs]));
}

export function extractRecruiterDiscoveredMap(
  internalJobs: readonly JobPostingRecord[],
): Map<string, number> {
  return new Map(
    internalJobs.map((j) => [
      j.jobId,
      j.publishedAt?.toMillis?.() ?? j.createdAt?.toMillis?.() ?? 0,
    ]),
  );
}
