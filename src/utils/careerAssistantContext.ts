import {
  CAREER_ASSISTANT_CATEGORIES,
  CAREER_CONTEXT_LIMITS,
  type CareerAssistantCategory,
  type CareerAssistantChatRequest,
  CareerAssistantChatRequestSchema,
  type CareerAssistantLanguage,
  type CareerAssistantSelectedContext,
  CareerAssistantSelectedContextSchema,
  type CareerAssistantTurnInput,
  type CareerContextFact,
  type CareerStudyPlanRequest,
  CareerStudyPlanRequestSchema,
} from '../schemas/careerAssistantSchema.ts';
import { formatZodIssuePaths } from '../schemas/resumeAnalysisSchema.ts';
import type {
  CareerStudyPlanRecord,
  PlatformUser,
  UniversalStudentProfileRecord,
} from '../types/index.ts';
import { computeAssessmentDashboardStats } from './assessmentAnalytics.ts';
import { computeMockInterviewDashboardMetrics } from './mockInterviewAnalytics.ts';
import {
  type CareerReadinessReport,
  type PlacementReadinessInputBundle,
  computeCareerReadinessReport,
} from './placementReadinessAnalytics.ts';
import { computeRoadmapProgress } from './roadmapProgress.ts';

export function normalizeContextText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'string') {
    return raw.replace(/\s+/g, ' ').trim();
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw) : '';
  }
  if (typeof raw === 'boolean') {
    return raw ? 'Yes' : 'No';
  }
  return '';
}

export function boundTextCleanly(rawText: string, maxLength: number): string {
  const clean = normalizeContextText(rawText);
  if (!clean) return '';
  if (clean.length <= maxLength) return clean;
  if (maxLength <= 3) return clean.slice(0, maxLength);

  const ellipsis = '...';
  const budget = maxLength - ellipsis.length;
  const slice = clean.slice(0, budget);
  const lastSpace = slice.lastIndexOf(' ');
  const boundary =
    lastSpace >= Math.floor(budget * 0.55) ? slice.slice(0, lastSpace).trimEnd() : slice.trimEnd();
  return `${boundary}${ellipsis}`;
}

function splitLongUnitAtWords(unit: string, maxLength: number): string[] {
  const clean = normalizeContextText(unit);
  if (!clean) return [];
  if (clean.length <= maxLength) return [clean];

  const words = clean.split(' ');
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    if (!word) continue;
    if (word.length > maxLength) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(boundTextCleanly(word, maxLength));
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxLength) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = word;
    }
  }

  if (current) {
    chunks.push(current);
  }
  return chunks;
}

function splitWithDelimiter(
  text: string,
  delimiter: string,
  maxLength: number,
  fallbackSplit: (segment: string, limit: number) => string[],
): string[] {
  const rawSegments = text
    .split(delimiter)
    .map((s) => normalizeContextText(s))
    .filter(Boolean);

  if (rawSegments.length <= 1) {
    return fallbackSplit(text, maxLength);
  }

  const expandedUnits: string[] = [];
  for (const segment of rawSegments) {
    if (segment.length <= maxLength) {
      expandedUnits.push(segment);
    } else {
      expandedUnits.push(...fallbackSplit(segment, maxLength));
    }
  }

  const chunks: string[] = [];
  let current = '';
  for (const unit of expandedUnits) {
    const candidate = current ? `${current}${delimiter}${unit}` : unit;
    if (candidate.length <= maxLength) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = unit;
    }
  }

  if (current) {
    chunks.push(current);
  }
  return chunks;
}

/**
 * Splits oversized context values along meaningful boundaries (pipe lists,
 * semicolons, comma lists, sentences, or word boundaries) so important
 * student details are preserved rather than silently truncated.
 */
export function splitTextIntoBoundedChunks(
  rawText: unknown,
  maxLength: number = CAREER_CONTEXT_LIMITS.factValueMax,
): string[] {
  const clean = normalizeContextText(rawText);
  if (!clean) return [];
  if (clean.length <= maxLength) return [clean];

  if (clean.includes(' | ')) {
    return splitWithDelimiter(clean, ' | ', maxLength, (seg, limit) =>
      splitTextIntoBoundedChunks(seg, limit),
    );
  }

  if (clean.includes('; ')) {
    return splitWithDelimiter(clean, '; ', maxLength, (seg, limit) =>
      splitTextIntoBoundedChunks(seg, limit),
    );
  }

  if (clean.includes(', ')) {
    return splitWithDelimiter(clean, ', ', maxLength, (seg, limit) =>
      splitTextIntoBoundedChunks(seg, limit),
    );
  }

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => normalizeContextText(s))
    .filter(Boolean);

  if (sentences.length > 1) {
    const chunks: string[] = [];
    let current = '';
    for (const sentence of sentences) {
      const units =
        sentence.length <= maxLength
          ? [sentence]
          : splitLongUnitAtWords(sentence, maxLength);
      for (const unit of units) {
        const candidate = current ? `${current} ${unit}` : unit;
        if (candidate.length <= maxLength) {
          current = candidate;
        } else {
          if (current) chunks.push(current);
          current = unit;
        }
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  return splitLongUnitAtWords(clean, maxLength);
}

function formatPartLabel(
  baseLabel: string,
  partIndex: number,
  totalParts: number,
  maxLabelLength: number = CAREER_CONTEXT_LIMITS.factLabelMax,
): string {
  const cleanBase = normalizeContextText(baseLabel) || 'Context Detail';
  if (totalParts <= 1) {
    return boundTextCleanly(cleanBase, maxLabelLength);
  }
  const suffix = ` (${partIndex + 1}/${totalParts})`;
  const baseBudget = Math.max(8, maxLabelLength - suffix.length);
  return `${boundTextCleanly(cleanBase, baseBudget)}${suffix}`;
}

function summarizeOverflowChunks(
  tailChunks: string[],
  maxLength: number,
): string {
  const combined = tailChunks.join(' | ');
  if (combined.length <= maxLength) return combined;
  const suffix = ` (+${tailChunks.length} items summarized)`;
  const headBudget = Math.max(16, maxLength - suffix.length - 1);
  return `${boundTextCleanly(tailChunks[0] ?? combined, headBudget)}${suffix}`.slice(
    0,
    maxLength,
  );
}

export interface RawCareerContextFactInput {
  label?: unknown;
  value?: unknown;
  sourceType?: unknown;
}

export function normalizeCareerContextFacts(
  rawFacts: readonly RawCareerContextFactInput[] | null | undefined,
  defaultSourceType: CareerContextFact['sourceType'],
  maxItems: number = CAREER_CONTEXT_LIMITS.factsMaxCount,
): CareerContextFact[] {
  if (!Array.isArray(rawFacts) || rawFacts.length === 0) {
    return [];
  }

  const normalized: CareerContextFact[] = [];

  for (const raw of rawFacts) {
    if (normalized.length >= maxItems) break;
    if (!raw || typeof raw !== 'object') continue;

    const cleanLabel = normalizeContextText(raw.label);
    const cleanValue = normalizeContextText(raw.value);
    if (!cleanLabel || !cleanValue) continue;

    const sourceType: CareerContextFact['sourceType'] =
      raw.sourceType === 'calculated_metric' || raw.sourceType === 'student_provided'
        ? raw.sourceType
        : defaultSourceType;

    const remainingBudget = maxItems - normalized.length;
    const chunks = splitTextIntoBoundedChunks(
      cleanValue,
      CAREER_CONTEXT_LIMITS.factValueMax,
    );
    if (chunks.length === 0) continue;

    let finalChunks = chunks;
    if (chunks.length > remainingBudget) {
      if (remainingBudget === 1) {
        finalChunks = [
          summarizeOverflowChunks(chunks, CAREER_CONTEXT_LIMITS.factValueMax),
        ];
      } else {
        const head = chunks.slice(0, remainingBudget - 1);
        const tailSummary = summarizeOverflowChunks(
          chunks.slice(remainingBudget - 1),
          CAREER_CONTEXT_LIMITS.factValueMax,
        );
        finalChunks = [...head, tailSummary];
      }
    }

    for (let idx = 0; idx < finalChunks.length; idx++) {
      if (normalized.length >= maxItems) break;
      const chunkValue = finalChunks[idx].slice(0, CAREER_CONTEXT_LIMITS.factValueMax).trim();
      if (!chunkValue) continue;
      normalized.push({
        label: formatPartLabel(
          cleanLabel,
          idx,
          finalChunks.length,
          CAREER_CONTEXT_LIMITS.factLabelMax,
        ),
        value: chunkValue,
        sourceType,
      });
    }
  }

  return normalized.slice(0, maxItems);
}

export function normalizeCareerSelectedContext(
  raw: Omit<
    Partial<CareerAssistantSelectedContext>,
    'studentProvidedFacts' | 'calculatedMetrics'
  > & {
    category: CareerAssistantCategory;
    language: CareerAssistantLanguage;
    studentProvidedFacts?: readonly RawCareerContextFactInput[] | null;
    calculatedMetrics?: readonly RawCareerContextFactInput[] | null;
  },
): CareerAssistantSelectedContext {
  const targetRole =
    boundTextCleanly(
      normalizeContextText(raw.targetRole) || 'General Placement Preparation',
      CAREER_CONTEXT_LIMITS.targetRoleMax,
    ) || 'General Placement Preparation';

  const contextSourcesUsed = Array.from(
    new Set(
      (Array.isArray(raw.contextSourcesUsed) ? raw.contextSourcesUsed : [])
        .map((item) => boundTextCleanly(normalizeContextText(item), CAREER_CONTEXT_LIMITS.sourceLabelMax))
        .filter(Boolean),
    ),
  ).slice(0, CAREER_CONTEXT_LIMITS.sourcesMaxCount);

  const studentProvidedFacts = normalizeCareerContextFacts(
    raw.studentProvidedFacts,
    'student_provided',
    CAREER_CONTEXT_LIMITS.factsMaxCount,
  );

  const calculatedMetrics = normalizeCareerContextFacts(
    raw.calculatedMetrics,
    'calculated_metric',
    CAREER_CONTEXT_LIMITS.metricsMaxCount,
  );

  const unavailableSignals = Array.from(
    new Set(
      (Array.isArray(raw.unavailableSignals) ? raw.unavailableSignals : [])
        .map((item) =>
          boundTextCleanly(
            normalizeContextText(item),
            CAREER_CONTEXT_LIMITS.unavailableSignalMax,
          ),
        )
        .filter(Boolean),
    ),
  ).slice(0, CAREER_CONTEXT_LIMITS.unavailableMaxCount);

  return CareerAssistantSelectedContextSchema.parse({
    category: raw.category,
    language: raw.language,
    targetRole,
    contextSourcesUsed,
    studentProvidedFacts,
    calculatedMetrics,
    unavailableSignals,
  });
}

function normalizeHistoryTurns(
  rawHistory: readonly CareerAssistantTurnInput[] | undefined,
): CareerAssistantTurnInput[] {
  if (!Array.isArray(rawHistory)) return [];
  const validTurns: CareerAssistantTurnInput[] = [];
  for (const turn of rawHistory) {
    if (!turn || (turn.role !== 'user' && turn.role !== 'assistant')) continue;
    const boundedContent = boundTextCleanly(
      normalizeContextText(turn.content),
      CAREER_CONTEXT_LIMITS.historyContentMax,
    );
    if (!boundedContent) continue;
    validTurns.push({
      role: turn.role,
      content: boundedContent,
    });
  }
  return validTurns.slice(-CAREER_CONTEXT_LIMITS.historyMaxCount);
}

export function validateAndPrepareChatRequest(
  raw: CareerAssistantChatRequest,
):
  | { ok: true; data: CareerAssistantChatRequest }
  | { ok: false; error: string; fields: string[] } {
  const normalizedSelectedContext = normalizeCareerSelectedContext({
    ...raw.selectedContext,
    category: raw.category,
    language: raw.language,
  });

  const candidate: CareerAssistantChatRequest = {
    threadId: normalizeContextText(raw.threadId).slice(
      0,
      CAREER_CONTEXT_LIMITS.threadIdMax,
    ),
    category: raw.category,
    language: raw.language,
    userMessage: normalizeContextText(raw.userMessage),
    history: normalizeHistoryTurns(raw.history),
    selectedContext: normalizedSelectedContext,
    ...(raw.stream !== undefined ? { stream: raw.stream } : {}),
  };

  const parsed = CareerAssistantChatRequestSchema.safeParse(candidate);
  if (!parsed.success) {
    const fields = formatZodIssuePaths(parsed.error);
    return {
      ok: false,
      fields,
      error: `Invalid Career Assistant request (fields: ${fields.join(', ')}).`,
    };
  }
  return { ok: true, data: parsed.data };
}

export function validateAndPrepareStudyPlanRequest(
  raw: CareerStudyPlanRequest,
):
  | { ok: true; data: CareerStudyPlanRequest }
  | { ok: false; error: string; fields: string[] } {
  const cleanTargetRole = boundTextCleanly(
    normalizeContextText(raw.targetRole),
    CAREER_CONTEXT_LIMITS.targetRoleMax,
  );
  const cleanFocusPriority = raw.focusPriority
    ? boundTextCleanly(
        normalizeContextText(raw.focusPriority),
        CAREER_CONTEXT_LIMITS.focusPriorityMax,
      )
    : undefined;

  const normalizedSelectedContext = normalizeCareerSelectedContext({
    ...raw.selectedContext,
    targetRole: cleanTargetRole || raw.selectedContext.targetRole,
    language: raw.language,
  });

  const candidate: CareerStudyPlanRequest = {
    targetRole: cleanTargetRole,
    preset: raw.preset,
    durationDays: raw.durationDays,
    dailyAvailableHours: raw.dailyAvailableHours,
    language: raw.language,
    ...(cleanFocusPriority ? { focusPriority: cleanFocusPriority } : {}),
    ...(raw.linkedRoadmapId !== undefined
      ? { linkedRoadmapId: raw.linkedRoadmapId }
      : {}),
    ...(raw.linkedRoadmapTitle !== undefined
      ? {
          linkedRoadmapTitle: raw.linkedRoadmapTitle
            ? boundTextCleanly(raw.linkedRoadmapTitle, 160)
            : null,
        }
      : {}),
    selectedContext: normalizedSelectedContext,
  };

  const parsed = CareerStudyPlanRequestSchema.safeParse(candidate);
  if (!parsed.success) {
    const fields = formatZodIssuePaths(parsed.error);
    return {
      ok: false,
      fields,
      error: `Invalid study plan configuration (fields: ${fields.join(', ')}).`,
    };
  }
  return { ok: true, data: parsed.data };
}

function computeProfileCompletenessPct(
  userProfile: PlatformUser | null,
  universalProfile: UniversalStudentProfileRecord | null,
): number | null {
  if (!userProfile && !universalProfile) {
    return null;
  }
  let score = 0;
  if (userProfile?.fullName?.trim() || universalProfile?.fullName?.trim()) score += 15;
  if (userProfile?.institution?.trim() || universalProfile?.university?.trim()) score += 15;
  if (universalProfile?.degreeSpecialization?.trim()) score += 10;
  if (typeof universalProfile?.cgpa === 'number' && universalProfile.cgpa > 0) score += 10;
  if ((universalProfile?.technicalSkills?.length ?? 0) >= 3) score += 15;
  if ((universalProfile?.academicProjects?.length ?? 0) >= 1) score += 15;
  if ((universalProfile?.preferredRoles?.length ?? 0) >= 1) score += 10;
  if (
    universalProfile?.githubUrl?.trim() ||
    universalProfile?.portfolioUrl?.trim() ||
    universalProfile?.linkedInUrl?.trim()
  ) {
    score += 10;
  }
  return Math.min(100, score);
}

export function selectRelevantCareerContext(params: {
  category: CareerAssistantCategory;
  language: CareerAssistantLanguage;
  userQuery?: string;
  bundle: PlacementReadinessInputBundle;
  userProfile?: PlatformUser | null;
  careerStudyPlans?: CareerStudyPlanRecord[];
  readinessReport?: CareerReadinessReport;
}): CareerAssistantSelectedContext {
  const { category, language, userQuery = '', bundle, userProfile = null } = params;
  const careerStudyPlans = params.careerStudyPlans ?? [];
  const report = params.readinessReport ?? computeCareerReadinessReport(bundle);
  const queryLower = userQuery.toLowerCase();

  const includeResume =
    [
      'Career guidance',
      'Resume improvement',
      'Skill development',
      'Placement preparation',
      'Interview preparation',
      'Job search guidance',
      'Internship preparation',
      'Professional communication',
    ].includes(category) ||
    /\b(resume|cv|ats|project|bullet|experience|profile)\b/.test(queryLower);

  const includeSkillAndRoadmap =
    [
      'Career guidance',
      'Skill development',
      'Placement preparation',
      'Technical learning',
      'Daily study planning',
      'Career roadmap recommendations',
      'Internship preparation',
    ].includes(category) ||
    /\b(skill|gap|roadmap|study|learn|plan|milestone|course)\b/.test(queryLower);

  const includeAssessments =
    [
      'Career guidance',
      'Placement preparation',
      'Aptitude preparation',
      'Technical learning',
      'Daily study planning',
      'Internship preparation',
    ].includes(category) ||
    /\b(aptitude|quant|logical|verbal|mcq|assessment|test|score|accuracy|exam)\b/.test(queryLower);

  const includeInterviews =
    [
      'Career guidance',
      'Placement preparation',
      'Interview preparation',
      'Daily study planning',
      'Professional communication',
      'Internship preparation',
    ].includes(category) ||
    /\b(interview|hr|behavioral|star|mock|communication|coding round)\b/.test(queryLower);

  const includeJobsAndApps =
    [
      'Career guidance',
      'Placement preparation',
      'Job search guidance',
      'Internship preparation',
      'Professional communication',
    ].includes(category) ||
    /\b(job|apply|application|campus|drive|company|opening|role|match|internship)\b/.test(
      queryLower,
    );

  const contextSourcesUsed: string[] = [];
  const studentProvidedFacts: RawCareerContextFactInput[] = [];
  const calculatedMetrics: RawCareerContextFactInput[] = [];
  const unavailableSignals: string[] = [];

  // Always include Profile + Readiness baseline
  const profilePct = computeProfileCompletenessPct(userProfile, bundle.universalProfile);
  contextSourcesUsed.push('Student Profile');
  studentProvidedFacts.push({
    label: 'Target Career Role',
    value: report.primaryTargetRole || 'General Placement Preparation',
    sourceType: 'student_provided',
  });
  if (bundle.universalProfile) {
    if (bundle.universalProfile.university) {
      studentProvidedFacts.push({
        label: 'University / Degree',
        value: `${bundle.universalProfile.university}${
          bundle.universalProfile.degreeSpecialization
            ? ` · ${bundle.universalProfile.degreeSpecialization}`
            : ''
        }`,
        sourceType: 'student_provided',
      });
    }
    if (
      typeof bundle.universalProfile.cgpa === 'number' &&
      Number.isFinite(bundle.universalProfile.cgpa) &&
      bundle.universalProfile.cgpa > 0
    ) {
      studentProvidedFacts.push({
        label: 'Academic CGPA',
        value: `${bundle.universalProfile.cgpa} / ${bundle.universalProfile.cgpaScale || 10}`,
        sourceType: 'student_provided',
      });
    }
    if (
      Array.isArray(bundle.universalProfile.technicalSkills) &&
      bundle.universalProfile.technicalSkills.length > 0
    ) {
      studentProvidedFacts.push({
        label: 'Profile Listed Skills',
        value: bundle.universalProfile.technicalSkills
          .map((s) => normalizeContextText(s))
          .filter(Boolean)
          .slice(0, 12)
          .join(', '),
        sourceType: 'student_provided',
      });
    }
  } else {
    unavailableSignals.push('Universal Student Profile details');
  }

  calculatedMetrics.push({
    label: 'Profile Completeness',
    value:
      profilePct !== null
        ? `${profilePct}%`
        : 'Unavailable (student profile not loaded)',
    sourceType: 'calculated_metric',
  });
  calculatedMetrics.push({
    label:
      report.signalCoveragePct < 100
        ? 'Provisional Placement Readiness'
        : 'Overall Placement Readiness',
    value:
      report.overallReadinessScore !== null
        ? `${report.overallReadinessScore}/100 (${report.readinessTier}, ${report.signalCoveragePct}% evidence coverage across ${report.startedDimensionsCount}/${report.totalDimensionsCount} modules)`
        : `Insufficient Data (${report.signalCoveragePct}% evidence coverage)`,
    sourceType: 'calculated_metric',
  });

  if (includeResume) {
    const latestResume = bundle.resumes[0];
    if (latestResume) {
      contextSourcesUsed.push('Resume Analyzer');
      studentProvidedFacts.push({
        label: 'Latest Analyzed Resume',
        value: `${latestResume.fileName || 'Uploaded Resume'} (Target: ${latestResume.targetRole || report.primaryTargetRole})`,
        sourceType: 'student_provided',
      });
      if (
        Array.isArray(latestResume.results?.technicalSkills) &&
        latestResume.results.technicalSkills.length > 0
      ) {
        studentProvidedFacts.push({
          label: 'Resume Evidenced Skills',
          value: latestResume.results.technicalSkills
            .map((s) => normalizeContextText(s))
            .filter(Boolean)
            .slice(0, 14)
            .join(', '),
          sourceType: 'student_provided',
        });
      }
      const hasScore =
        typeof latestResume.results?.overallScore === 'number' &&
        Number.isFinite(latestResume.results.overallScore);
      calculatedMetrics.push({
        label: 'Latest Resume Advisory Score',
        value: hasScore
          ? `${Math.round(latestResume.results.overallScore)}/100 (Role ${
              Number.isFinite(latestResume.results.roleRelevanceScore)
                ? `${Math.round(latestResume.results.roleRelevanceScore)}/100`
                : 'Unavailable'
            }, Structure ${
              Number.isFinite(latestResume.results.resumeStructureScore)
                ? `${Math.round(latestResume.results.resumeStructureScore)}/100`
                : 'Unavailable'
            }, Projects ${
              Number.isFinite(latestResume.results.projectExperienceScore)
                ? `${Math.round(latestResume.results.projectExperienceScore)}/100`
                : 'Unavailable'
            })`
          : 'Unavailable (resume score pending)',
        sourceType: 'calculated_metric',
      });
      const weaknesses = (latestResume.results?.weaknesses ?? [])
        .map((w) => normalizeContextText(w))
        .filter(Boolean)
        .slice(0, 3);
      if (weaknesses.length > 0) {
        calculatedMetrics.push({
          label: 'Flagged Resume Weaknesses',
          value: weaknesses.join(' | '),
          sourceType: 'calculated_metric',
        });
      }
    } else {
      unavailableSignals.push('Resume Analysis reports');
    }
  }

  if (includeSkillAndRoadmap) {
    const latestGap = bundle.skillGaps[0];
    if (latestGap) {
      contextSourcesUsed.push('Skill Gap Analysis');
      const skillCoveragePct = report.statsHighlights.skillCoveragePct;
      calculatedMetrics.push({
        label: 'Role Skill Coverage',
        value:
          skillCoveragePct !== null
            ? `${skillCoveragePct}% (${latestGap.targetRole})`
            : `Unavailable (${latestGap.targetRole} skill coverage pending)`,
        sourceType: 'calculated_metric',
      });
      if (report.missingRoleSkills.length > 0) {
        calculatedMetrics.push({
          label: 'Unverified / Missing Role Skills',
          value: report.missingRoleSkills.slice(0, 10).join(', '),
          sourceType: 'calculated_metric',
        });
      }
    } else {
      unavailableSignals.push('Skill Gap evaluations');
    }

    const latestRoadmap = bundle.roadmaps[0];
    if (latestRoadmap) {
      contextSourcesUsed.push('Learning Roadmap');
      const prog = computeRoadmapProgress(
        latestRoadmap.roadmap,
        bundle.roadmapProgressMap[latestRoadmap.roadmapId] ?? null,
      );
      calculatedMetrics.push({
        label: 'Learning Roadmap Progress',
        value:
          prog.totalTasksCount > 0
            ? `${prog.overallProgressPercentage}% (${prog.completedTasksCount}/${prog.totalTasksCount} tasks completed for ${latestRoadmap.targetRole})`
            : `Unavailable (no trackable tasks in ${latestRoadmap.targetRole} roadmap)`,
        sourceType: 'calculated_metric',
      });
    } else {
      unavailableSignals.push('Learning Roadmap');
    }

    if (careerStudyPlans.length > 0) {
      contextSourcesUsed.push('Study Planner');
      const activePlan = careerStudyPlans[0];
      const totalTasks = activePlan.plan.days.reduce(
        (sum, d) =>
          sum +
          d.learningTasks.length +
          d.practicalExercises.length +
          d.revisionSessions.length,
        0,
      );
      calculatedMetrics.push({
        label: 'Active Career Study Plan',
        value:
          totalTasks > 0
            ? `${activePlan.title} (${activePlan.completedTaskIds.length}/${totalTasks} tasks done)`
            : `${activePlan.title} (schedule tasks unavailable)`,
        sourceType: 'calculated_metric',
      });
    }
  }

  if (includeAssessments) {
    if (bundle.assessmentReports.length > 0) {
      const stats = computeAssessmentDashboardStats(
        bundle.assessmentSessions,
        bundle.assessmentReports,
      );
      if (stats.completedAssessmentsCount > 0) {
        contextSourcesUsed.push('Placement Assessments');
        const avgLabel =
          stats.averageScorePercentage !== null
            ? `${stats.averageScorePercentage}%`
            : 'Unavailable';
        const accLabel =
          stats.overallAccuracyPercentage !== null
            ? `${stats.overallAccuracyPercentage}%`
            : 'Unavailable';
        const paceLabel =
          stats.averageResponseTimeSec !== null
            ? `${stats.averageResponseTimeSec}s/Q`
            : 'Unavailable';
        calculatedMetrics.push({
          label: 'Assessment Performance',
          value: `${stats.completedAssessmentsCount} completed · Avg ${avgLabel} · Accuracy ${accLabel} · Pace ${paceLabel}`,
          sourceType: 'calculated_metric',
        });
        if (stats.bestPerformingSubject || stats.weakestSubject) {
          calculatedMetrics.push({
            label: 'Assessment Subject Extremes',
            value: `Best: ${stats.bestPerformingSubject ?? 'Unavailable'} | Weakest: ${stats.weakestSubject ?? 'Unavailable'}`,
            sourceType: 'calculated_metric',
          });
        }
        if (report.weakAssessmentTopics.length > 0) {
          calculatedMetrics.push({
            label: 'Weak Assessment Topics',
            value: report.weakAssessmentTopics.slice(0, 6).join(', '),
            sourceType: 'calculated_metric',
          });
        }
      } else {
        unavailableSignals.push('Completed Placement Assessments');
      }
    } else {
      unavailableSignals.push('Completed Placement Assessments');
    }
  }

  if (includeInterviews) {
    if (bundle.mockInterviews.length > 0) {
      const metrics = computeMockInterviewDashboardMetrics(bundle.mockInterviews);
      if (metrics.totalInterviewsCompleted > 0) {
        contextSourcesUsed.push('Mock Interviews');
        const avgScoreText =
          metrics.averageScore !== null ? `${metrics.averageScore}/100` : 'Unavailable';
        calculatedMetrics.push({
          label: 'Mock Interview Performance',
          value: `${metrics.totalInterviewsCompleted} completed · Avg ${avgScoreText} · Level: ${metrics.readinessAssessment.level}`,
          sourceType: 'calculated_metric',
        });
        if (report.interviewImprovementAreas.length > 0) {
          calculatedMetrics.push({
            label: 'Interview Areas to Sharpen',
            value: report.interviewImprovementAreas.slice(0, 5).join(', '),
            sourceType: 'calculated_metric',
          });
        }
      } else {
        unavailableSignals.push('Mock Interview sessions');
      }
    } else {
      unavailableSignals.push('Mock Interview sessions');
    }
  }

  if (includeJobsAndApps) {
    contextSourcesUsed.push('Jobs & Applications');
    const savedCount =
      bundle.savedInternalJobs.length + bundle.savedExternalJobs.length;
    const appliedCount =
      bundle.internalApplications.length + bundle.externalApplications.length;
    studentProvidedFacts.push({
      label: 'Saved Jobs & Submitted Applications',
      value: `${savedCount} saved opportunities, ${appliedCount} tracked/submitted applications`,
      sourceType: 'student_provided',
    });
    if (bundle.jobMatches.length > 0) {
      const topMatch = [...bundle.jobMatches].sort(
        (a, b) => b.compatibilityScore - a.compatibilityScore,
      )[0];
      const matchFitText =
        typeof topMatch.compatibilityScore === 'number' &&
        Number.isFinite(topMatch.compatibilityScore)
          ? `${topMatch.compatibilityScore}% fit`
          : 'fit score unavailable';
      calculatedMetrics.push({
        label: 'Top Saved AI Job Match',
        value: `${topMatch.jobTitle} at ${topMatch.companyName} (${matchFitText})`,
        sourceType: 'calculated_metric',
      });
    } else {
      unavailableSignals.push('Saved AI Job Match analyses');
    }
    if (bundle.openCampusDrives.length > 0) {
      studentProvidedFacts.push({
        label: 'Open Campus Placement Drives',
        value: bundle.openCampusDrives
          .slice(0, 4)
          .map((d) => `${d.companyName} (${d.title})`)
          .join(', '),
        sourceType: 'student_provided',
      });
    }
  }

  return normalizeCareerSelectedContext({
    category,
    language,
    targetRole: report.primaryTargetRole,
    contextSourcesUsed,
    studentProvidedFacts,
    calculatedMetrics,
    unavailableSignals,
  });
}

export function getSuggestedPromptsForCategory(
  category: CareerAssistantCategory,
  language: CareerAssistantLanguage,
  report: CareerReadinessReport,
): string[] {
  const role = report.primaryTargetRole || 'Software Engineer';
  const weakTopic = report.weakAssessmentTopics[0]?.split(' (')[0] || 'weak topics';
  const missingSkill = report.missingRoleSkills[0] || 'key target skills';

  if (language === 'Telugu') {
    return [
      `${role} ఉద్యోగానికి నా ప్రస్తుత Readiness (${report.overallReadinessScore ?? 'N/A'}/100) ఆధారంగా తదుపరి 3 అడుగులు ఏమిటి?`,
      `నా Resume score ను ${role} పాత్రకు తగినట్లుగా ఎలా మెరుగుపరచాలి?`,
      `${missingSkill} మరియు ${weakTopic} పై 7 రోజుల అభ్యాస ప్రణాళిక సూచించండి.`,
      `నా Mock Interview మరియు Assessment ఫలితాలను బట్టి ఇంటర్వ్యూలో ఎలా సిద్ధం కావాలి?`,
    ];
  }

  if (language === 'Hindi') {
    return [
      `${role} भूमिका के लिए मेरी वर्तमान तैयारी (${report.overallReadinessScore ?? 'N/A'}/100) के आधार पर अगले 3 प्राथमिकता वाले कदम क्या हैं?`,
      `${role} के लिए अपने Resume के कमजोर हिस्सों को कैसे मजबूत करूं?`,
      `${missingSkill} और ${weakTopic} को सुधारने के लिए एक व्यावहारिक अभ्यास रणनीति बताएं।`,
      `मेरी Mock Interview और Assessment रिपोर्ट के अनुसार मुझे किन विषयों पर ध्यान देना चाहिए?`,
    ];
  }

  const byCategory: Partial<Record<CareerAssistantCategory, string[]>> = {
    'Resume improvement': [
      `Which sections of my resume should I strengthen first for ${role}?`,
      `Rewrite 2 impact-focused project bullet templates tailored to ${role} without exaggerating metrics.`,
      `Which missing keywords from my ${missingSkill} gap should I genuinely build projects around before adding to my resume?`,
    ],
    'Aptitude preparation': [
      `Build a focused drill strategy for ${weakTopic} to improve timed placement cutoff accuracy.`,
      `How can I reduce average time per question in Quantitative and Logical Reasoning without losing accuracy?`,
      `Analyze my aptitude vs technical assessment balance and tell me which category needs priority practice.`,
    ],
    'Interview preparation': [
      `Based on my Mock Interview history, what are my top 3 communication or technical depth gaps for ${role}?`,
      `Give me a STAR behavioral answer framework for an academic project challenge.`,
      `Create 5 follow-up technical drill questions targeting ${missingSkill}.`,
    ],
    'Daily study planning': [
      `Design a balanced 2-hour daily routine combining ${missingSkill}, ${weakTopic}, and mock interview revision.`,
      `How should I split weekday vs weekend study blocks while keeping my Learning Roadmap on track?`,
      `What measurable milestone should I verify at the end of this week?`,
    ],
    'Job search guidance': [
      `Compare my current readiness against requirements for ${role} and advise which jobs to apply for first.`,
      `How should I follow up professionally after submitting job applications?`,
      `Should I apply immediately or close my ${missingSkill} gap first?`,
    ],
  };

  if (byCategory[category]) {
    return byCategory[category]!;
  }

  const fallbackIdx = CAREER_ASSISTANT_CATEGORIES.indexOf(category) % 3;
  const genericSets = [
    [
      `Given my current TalentIQ data for ${role}, what are my top 3 highest-ROI actions this week?`,
      `How can I bridge my ${missingSkill} skill gap using practical mini-projects?`,
      `What should I practice next before taking another Placement Assessment or Mock Interview?`,
    ],
    [
      `Review my readiness score (${report.overallReadinessScore ?? 'Insufficient Data'}) and explain where my biggest bottleneck is.`,
      `Suggest concrete portfolio projects that prove ${missingSkill} competency for ${role}.`,
      `Draft a concise recruiter outreach message highlighting my actual evidenced skills.`,
    ],
    [
      `Create a realistic placement preparation checklist for ${role} tailored to my current gaps.`,
      `How do my Resume, Assessment, and Mock Interview signals align right now?`,
      `Recommend practical revision routines for ${weakTopic} and core interview fundamentals.`,
    ],
  ];
  return genericSets[fallbackIdx];
}
