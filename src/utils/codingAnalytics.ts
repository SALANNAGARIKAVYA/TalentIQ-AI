import {
  CODING_DIFFICULTIES,
  CODING_LANGUAGES,
  CODING_TOPIC_GROUPS,
  type CodingDifficulty,
  type CodingLanguage,
  type CodingProblemPublic,
  type CodingTopicGroup,
} from '../schemas/codingSchema';
import type {
  CodingAssessmentSessionRecord,
  CodingDraftRecord,
  CodingProgressRecord,
  CodingSubmissionRecord,
} from '../types';

export interface TopicProgressStat {
  topic: string;
  topicGroup: string;
  availableCount: number;
  attemptedCount: number;
  solvedCount: number;
  masteryPct: number;
}

export interface DifficultyProgressStat {
  difficulty: CodingDifficulty;
  availableCount: number;
  attemptedCount: number;
  solvedCount: number;
  completionPct: number;
}

export interface LanguageUsageStat {
  language: CodingLanguage;
  submissions: number;
  accepted: number;
  acceptanceRate: number;
}

export interface ErrorPatternStat {
  status: string;
  count: number;
  percentage: number;
}

export interface DailyActivityPoint {
  dateKey: string;
  label: string;
  submissions: number;
  accepted: number;
}

export interface CodingDashboardMetrics {
  totalAttempted: number;
  problemsSolved: number;
  totalProblemsAvailable: number;
  successfulSubmissions: number;
  totalSubmissions: number;
  acceptanceRate: number;
  currentStreakDays: number;
  longestStreakDays: number;
  preferredLanguage: CodingLanguage | null;
  avgAttemptsPerSolved: number | null;
  topicGroupProgress: Array<{
    topicGroup: CodingTopicGroup;
    availableCount: number;
    attemptedCount: number;
    solvedCount: number;
    completionPct: number;
  }>;
  topicProgress: TopicProgressStat[];
  difficultyProgress: DifficultyProgressStat[];
  languageDistribution: LanguageUsageStat[];
  frequentErrorTypes: ErrorPatternStat[];
  weeklyActivity: DailyActivityPoint[];
  monthlySubmissionsCount: number;
  strongestTopics: TopicProgressStat[];
  weakestTopics: TopicProgressStat[];
  recentSubmissions: CodingSubmissionRecord[];
  recommendedProblems: CodingProblemPublic[];
  continueSession: {
    problem: CodingProblemPublic;
    language: CodingLanguage;
    updatedAtMs: number;
    source: 'draft' | 'in_progress_exam' | 'attempt';
  } | null;
  activeUnfinishedExam: CodingAssessmentSessionRecord | null;
  completedExamsCount: number;
  averageExamScorePct: number | null;
}

function toUtcDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDay(ms: number): string {
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function computePracticeStreaks(
  submissionTimestampsMs: number[],
  nowMs: number,
): { currentStreakDays: number; longestStreakDays: number } {
  const validDays = Array.from(
    new Set(
      submissionTimestampsMs
        .filter((ms) => Number.isFinite(ms) && ms > 0)
        .map((ms) => toUtcDayKey(ms)),
    ),
  ).sort();

  if (validDays.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0 };
  }

  const dayToEpochDay = (dayKey: string): number => {
    const [y, m, d] = dayKey.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  };

  const epochDays = validDays.map(dayToEpochDay);
  let longest = 1;
  let running = 1;
  for (let i = 1; i < epochDays.length; i += 1) {
    if (epochDays[i] === epochDays[i - 1] + 1) {
      running += 1;
      if (running > longest) longest = running;
    } else {
      running = 1;
    }
  }

  const todayEpoch = Math.floor(
    Date.UTC(
      new Date(nowMs).getUTCFullYear(),
      new Date(nowMs).getUTCMonth(),
      new Date(nowMs).getUTCDate(),
    ) / 86_400_000,
  );
  const lastEpoch = epochDays[epochDays.length - 1];
  let current = 0;
  if (lastEpoch === todayEpoch || lastEpoch === todayEpoch - 1) {
    current = 1;
    for (let i = epochDays.length - 2; i >= 0; i -= 1) {
      if (epochDays[i] === epochDays[i + 1] - 1) {
        current += 1;
      } else {
        break;
      }
    }
  }

  return { currentStreakDays: current, longestStreakDays: longest };
}

export function computeCodingDashboardMetrics(params: {
  problems: CodingProblemPublic[];
  submissions: CodingSubmissionRecord[];
  progressRecords: CodingProgressRecord[];
  drafts: CodingDraftRecord[];
  assessments?: CodingAssessmentSessionRecord[];
  nowMs?: number;
}): CodingDashboardMetrics {
  const { problems, submissions, progressRecords, drafts } = params;
  const assessments = params.assessments ?? [];
  const nowMs = params.nowMs ?? Date.now();

  const publishedProblems = problems.filter((p) => p.isPublished !== false);
  const problemById = new Map(publishedProblems.map((p) => [p.problemId, p]));

  const sortedSubmissions = [...submissions].sort(
    (a, b) => b.submittedAtMs - a.submittedAtMs,
  );

  // Build effective progress map merging explicit progress docs & submissions
  const solvedProblemSet = new Set<string>();
  const attemptedProblemSet = new Set<string>();
  const progressByProblem = new Map<string, CodingProgressRecord>();

  for (const prog of progressRecords) {
    progressByProblem.set(prog.problemId, prog);
    attemptedProblemSet.add(prog.problemId);
    if (prog.status === 'solved') {
      solvedProblemSet.add(prog.problemId);
    }
  }

  for (const sub of sortedSubmissions) {
    attemptedProblemSet.add(sub.problemId);
    if (sub.status === 'Accepted') {
      solvedProblemSet.add(sub.problemId);
    }
  }

  const totalSubmissions = sortedSubmissions.length;
  const successfulSubmissions = sortedSubmissions.filter(
    (s) => s.status === 'Accepted',
  ).length;
  const acceptanceRate =
    totalSubmissions > 0
      ? Math.round((successfulSubmissions / totalSubmissions) * 100)
      : 0;

  // Language distribution & preferred language
  const langCounts = new Map<
    CodingLanguage,
    { submissions: number; accepted: number }
  >();
  for (const lang of CODING_LANGUAGES) {
    langCounts.set(lang, { submissions: 0, accepted: 0 });
  }
  for (const sub of sortedSubmissions) {
    const entry = langCounts.get(sub.language) ?? { submissions: 0, accepted: 0 };
    entry.submissions += 1;
    if (sub.status === 'Accepted') entry.accepted += 1;
    langCounts.set(sub.language, entry);
  }

  const languageDistribution: LanguageUsageStat[] = Array.from(langCounts.entries())
    .filter(([, counts]) => counts.submissions > 0)
    .map(([language, counts]) => ({
      language,
      submissions: counts.submissions,
      accepted: counts.accepted,
      acceptanceRate: Math.round((counts.accepted / counts.submissions) * 100),
    }))
    .sort((a, b) => b.submissions - a.submissions || b.accepted - a.accepted);

  let preferredLanguage: CodingLanguage | null =
    languageDistribution[0]?.language ?? null;
  if (!preferredLanguage && drafts.length > 0) {
    const sortedDrafts = [...drafts].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    preferredLanguage = sortedDrafts[0]?.language ?? null;
  }

  // Avg attempts per solved problem
  let avgAttemptsPerSolved: number | null = null;
  if (solvedProblemSet.size > 0) {
    let totalAttemptsAcrossSolved = 0;
    let countedSolved = 0;
    for (const pid of solvedProblemSet) {
      const prog = progressByProblem.get(pid);
      if (prog && prog.attemptsCount > 0) {
        totalAttemptsAcrossSolved += prog.attemptsCount;
        countedSolved += 1;
      } else {
        const subCount = sortedSubmissions.filter((s) => s.problemId === pid).length;
        if (subCount > 0) {
          totalAttemptsAcrossSolved += subCount;
          countedSolved += 1;
        }
      }
    }
    if (countedSolved > 0) {
      avgAttemptsPerSolved = Number(
        (totalAttemptsAcrossSolved / countedSolved).toFixed(1),
      );
    }
  }

  // Streaks
  const { currentStreakDays, longestStreakDays } = computePracticeStreaks(
    sortedSubmissions.map((s) => s.submittedAtMs),
    nowMs,
  );

  // Difficulty progress
  const difficultyProgress: DifficultyProgressStat[] = CODING_DIFFICULTIES.map(
    (diff) => {
      const inDiff = publishedProblems.filter((p) => p.difficulty === diff);
      const solvedCount = inDiff.filter((p) => solvedProblemSet.has(p.problemId)).length;
      const attemptedCount = inDiff.filter((p) =>
        attemptedProblemSet.has(p.problemId),
      ).length;
      const availableCount = inDiff.length;
      return {
        difficulty: diff,
        availableCount,
        attemptedCount,
        solvedCount,
        completionPct:
          availableCount > 0 ? Math.round((solvedCount / availableCount) * 100) : 0,
      };
    },
  );

  // Topic group progress
  const topicGroupProgress = CODING_TOPIC_GROUPS.map((group) => {
    const inGroup = publishedProblems.filter((p) => p.topicGroup === group);
    const solvedCount = inGroup.filter((p) => solvedProblemSet.has(p.problemId)).length;
    const attemptedCount = inGroup.filter((p) =>
      attemptedProblemSet.has(p.problemId),
    ).length;
    const availableCount = inGroup.length;
    return {
      topicGroup: group,
      availableCount,
      attemptedCount,
      solvedCount,
      completionPct:
        availableCount > 0 ? Math.round((solvedCount / availableCount) * 100) : 0,
    };
  });

  // Topic-tag progress
  const topicMap = new Map<
    string,
    {
      topicGroup: string;
      availableSet: Set<string>;
      attemptedSet: Set<string>;
      solvedSet: Set<string>;
    }
  >();

  for (const p of publishedProblems) {
    for (const tag of p.topicTags) {
      const entry = topicMap.get(tag) ?? {
        topicGroup: p.topicGroup,
        availableSet: new Set<string>(),
        attemptedSet: new Set<string>(),
        solvedSet: new Set<string>(),
      };
      entry.availableSet.add(p.problemId);
      if (attemptedProblemSet.has(p.problemId)) {
        entry.attemptedSet.add(p.problemId);
      }
      if (solvedProblemSet.has(p.problemId)) {
        entry.solvedSet.add(p.problemId);
      }
      topicMap.set(tag, entry);
    }
  }

  const topicProgress: TopicProgressStat[] = Array.from(topicMap.entries())
    .map(([topic, entry]) => {
      const availableCount = entry.availableSet.size;
      const attemptedCount = entry.attemptedSet.size;
      const solvedCount = entry.solvedSet.size;
      return {
        topic,
        topicGroup: entry.topicGroup,
        availableCount,
        attemptedCount,
        solvedCount,
        masteryPct:
          availableCount > 0 ? Math.round((solvedCount / availableCount) * 100) : 0,
      };
    })
    .sort((a, b) => b.solvedCount - a.solvedCount || b.attemptedCount - a.attemptedCount);

  const attemptedTopics = topicProgress.filter((t) => t.attemptedCount > 0);
  const strongestTopics = [...attemptedTopics]
    .filter((t) => t.solvedCount > 0)
    .sort((a, b) => b.masteryPct - a.masteryPct || b.solvedCount - a.solvedCount)
    .slice(0, 4);

  const weakestTopics = [...attemptedTopics]
    .filter((t) => t.solvedCount < t.attemptedCount || t.masteryPct < 100)
    .sort((a, b) => a.masteryPct - b.masteryPct || b.attemptedCount - a.attemptedCount)
    .slice(0, 4);

  // Error frequency breakdown (failed submissions only)
  const failedSubs = sortedSubmissions.filter((s) => s.status !== 'Accepted');
  const errorCounts = new Map<string, number>();
  for (const s of failedSubs) {
    errorCounts.set(s.status, (errorCounts.get(s.status) ?? 0) + 1);
  }
  const frequentErrorTypes: ErrorPatternStat[] = Array.from(errorCounts.entries())
    .map(([status, count]) => ({
      status,
      count,
      percentage: failedSubs.length > 0 ? Math.round((count / failedSubs.length) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // Last 7 days daily activity
  const weeklyActivity: DailyActivityPoint[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dayMs = nowMs - offset * 86_400_000;
    const key = toUtcDayKey(dayMs);
    const daySubs = sortedSubmissions.filter((s) => toUtcDayKey(s.submittedAtMs) === key);
    weeklyActivity.push({
      dateKey: key,
      label: formatShortDay(dayMs),
      submissions: daySubs.length,
      accepted: daySubs.filter((s) => s.status === 'Accepted').length,
    });
  }

  const thirtyDaysAgo = nowMs - 30 * 86_400_000;
  const monthlySubmissionsCount = sortedSubmissions.filter(
    (s) => s.submittedAtMs >= thirtyDaysAgo,
  ).length;

  // Continue previous session
  let continueSession: CodingDashboardMetrics['continueSession'] = null;
  const sortedDrafts = [...drafts].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  for (const draft of sortedDrafts) {
    const prob = problemById.get(draft.problemId);
    if (prob && !solvedProblemSet.has(prob.problemId)) {
      continueSession = {
        problem: prob,
        language: draft.language,
        updatedAtMs: draft.updatedAtMs,
        source: 'draft',
      };
      break;
    }
  }
  if (!continueSession && sortedSubmissions.length > 0) {
    const latestUnsolvedSub = sortedSubmissions.find(
      (s) => !solvedProblemSet.has(s.problemId) && problemById.has(s.problemId),
    );
    const fallbackSub = latestUnsolvedSub ?? sortedSubmissions.find((s) => problemById.has(s.problemId));
    if (fallbackSub) {
      const prob = problemById.get(fallbackSub.problemId)!;
      continueSession = {
        problem: prob,
        language: fallbackSub.language,
        updatedAtMs: fallbackSub.submittedAtMs,
        source: 'attempt',
      };
    }
  }

  // Recommended problems (prioritize unsolved problems matching weak topics or foundational progression)
  const weakTopicSet = new Set(weakestTopics.map((w) => w.topic));
  const unsolved = publishedProblems.filter((p) => !solvedProblemSet.has(p.problemId));
  const diffOrder: Record<CodingDifficulty, number> = { Easy: 0, Medium: 1, Hard: 2 };
  const recommendedProblems = [...unsolved]
    .sort((a, b) => {
      const aWeak = a.topicTags.some((t) => weakTopicSet.has(t)) ? 0 : 1;
      const bWeak = b.topicTags.some((t) => weakTopicSet.has(t)) ? 0 : 1;
      if (aWeak !== bWeak) return aWeak - bWeak;
      const aAttempted = attemptedProblemSet.has(a.problemId) ? 0 : 1;
      const bAttempted = attemptedProblemSet.has(b.problemId) ? 0 : 1;
      if (aAttempted !== bAttempted) return aAttempted - bAttempted;
      return diffOrder[a.difficulty] - diffOrder[b.difficulty];
    })
    .slice(0, 6);

  // Timed coding exams summary
  const activeUnfinishedExam =
    assessments.find(
      (a) => a.status === 'in_progress' && a.deadlineAtMs > nowMs,
    ) ?? null;
  const completedExams = assessments.filter(
    (a) => a.status !== 'in_progress' && typeof a.overallScorePct === 'number',
  );
  const averageExamScorePct =
    completedExams.length > 0
      ? Math.round(
          completedExams.reduce((sum, e) => sum + (e.overallScorePct ?? 0), 0) /
            completedExams.length,
        )
      : null;

  return {
    totalAttempted: attemptedProblemSet.size,
    problemsSolved: solvedProblemSet.size,
    totalProblemsAvailable: publishedProblems.length,
    successfulSubmissions,
    totalSubmissions,
    acceptanceRate,
    currentStreakDays,
    longestStreakDays,
    preferredLanguage,
    avgAttemptsPerSolved,
    topicGroupProgress,
    topicProgress,
    difficultyProgress,
    languageDistribution,
    frequentErrorTypes,
    weeklyActivity,
    monthlySubmissionsCount,
    strongestTopics,
    weakestTopics,
    recentSubmissions: sortedSubmissions.slice(0, 10),
    recommendedProblems,
    continueSession,
    activeUnfinishedExam,
    completedExamsCount: completedExams.length,
    averageExamScorePct,
  };
}
