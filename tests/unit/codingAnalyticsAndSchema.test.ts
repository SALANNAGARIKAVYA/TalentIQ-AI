import { describe, expect, it } from 'vitest';
import { CURATED_CODING_PROBLEMS_PUBLIC } from '../../src/data/codingProblemsPublic';
import {
  CODING_DIFFICULTIES,
  CODING_TOPIC_GROUPS,
  CodingProblemPublicSchema,
} from '../../src/schemas/codingSchema';
import type {
  CodingDraftRecord,
  CodingProgressRecord,
  CodingSubmissionRecord,
} from '../../src/types';
import { computeCodingDashboardMetrics } from '../../src/utils/codingAnalytics';

describe('Stage 4.5.1 Coding Problem Schema & Dashboard Analytics', () => {
  it('validates every curated coding problem against CodingProblemPublicSchema and covers all topic groups & difficulties', () => {
    expect(CURATED_CODING_PROBLEMS_PUBLIC.length).toBeGreaterThanOrEqual(20);

    for (const problem of CURATED_CODING_PROBLEMS_PUBLIC) {
      const parsed = CodingProblemPublicSchema.safeParse(problem);
      expect(parsed.success).toBe(true);
    }

    const coveredGroups = new Set(
      CURATED_CODING_PROBLEMS_PUBLIC.map((p) => p.topicGroup),
    );
    for (const group of CODING_TOPIC_GROUPS) {
      expect(coveredGroups.has(group)).toBe(true);
    }

    const coveredDiffs = new Set(
      CURATED_CODING_PROBLEMS_PUBLIC.map((p) => p.difficulty),
    );
    for (const diff of CODING_DIFFICULTIES) {
      expect(coveredDiffs.has(diff)).toBe(true);
    }

    const problemTypes = new Set(
      CURATED_CODING_PROBLEMS_PUBLIC.map((p) => p.problemType),
    );
    expect(problemTypes.has('sql')).toBe(true);
    expect(problemTypes.has('debugging')).toBe(true);
    expect(problemTypes.has('oop')).toBe(true);
    expect(problemTypes.has('algorithmic')).toBe(true);
  });

  it('computes strict zero-state analytics when student has no Firestore submissions, progress, or drafts', () => {
    const nowMs = Date.UTC(2026, 5, 15, 12, 0, 0);
    const metrics = computeCodingDashboardMetrics({
      problems: CURATED_CODING_PROBLEMS_PUBLIC,
      submissions: [],
      progressRecords: [],
      drafts: [],
      nowMs,
    });

    expect(metrics.totalAttempted).toBe(0);
    expect(metrics.problemsSolved).toBe(0);
    expect(metrics.totalSubmissions).toBe(0);
    expect(metrics.successfulSubmissions).toBe(0);
    expect(metrics.acceptanceRate).toBe(0);
    expect(metrics.currentStreakDays).toBe(0);
    expect(metrics.longestStreakDays).toBe(0);
    expect(metrics.preferredLanguage).toBeNull();
    expect(metrics.avgAttemptsPerSolved).toBeNull();
    expect(metrics.recentSubmissions).toEqual([]);
    expect(metrics.continueSession).toBeNull();
    expect(metrics.strongestTopics).toEqual([]);
    expect(metrics.weakestTopics).toEqual([]);
    expect(metrics.recommendedProblems.length).toBeGreaterThan(0);
    expect(metrics.recommendedProblems[0].difficulty).toBe('Easy');
  });

  it('computes solved counts, acceptance rate, consecutive streaks, preferred language, and continueSession strictly from student records', () => {
    const day0 = Date.UTC(2026, 5, 15, 10, 0, 0);
    const dayMinus1 = day0 - 86_400_000;
    const dayMinus2 = day0 - 2 * 86_400_000;

    const p1 = CURATED_CODING_PROBLEMS_PUBLIC[0];
    const p2 = CURATED_CODING_PROBLEMS_PUBLIC[3];
    const p3 = CURATED_CODING_PROBLEMS_PUBLIC[4];

    const submissions: CodingSubmissionRecord[] = [
      {
        submissionId: 'sub_1',
        uid: 'stu_1',
        problemId: p1.problemId,
        problemTitle: p1.title,
        topicGroup: p1.topicGroup,
        topicTags: p1.topicTags,
        difficulty: p1.difficulty,
        language: 'python',
        mode: 'practice',
        code: 'print(80)',
        status: 'Accepted',
        passedTests: 5,
        totalTests: 5,
        executionTimeMs: 42,
        memoryKb: 1024,
        compileError: '',
        runtimeError: '',
        aiReview: null,
        assessmentId: null,
        submittedAtMs: day0,
      },
      {
        submissionId: 'sub_2',
        uid: 'stu_1',
        problemId: p2.problemId,
        problemTitle: p2.title,
        topicGroup: p2.topicGroup,
        topicTags: p2.topicTags,
        difficulty: p2.difficulty,
        language: 'python',
        mode: 'practice',
        code: 'print(-1)',
        status: 'Wrong Answer',
        passedTests: 1,
        totalTests: 5,
        executionTimeMs: 38,
        memoryKb: 1024,
        compileError: '',
        runtimeError: '',
        aiReview: null,
        assessmentId: null,
        submittedAtMs: dayMinus1,
      },
      {
        submissionId: 'sub_3',
        uid: 'stu_1',
        problemId: p2.problemId,
        problemTitle: p2.title,
        topicGroup: p2.topicGroup,
        topicTags: p2.topicTags,
        difficulty: p2.difficulty,
        language: 'javascript',
        mode: 'practice',
        code: 'console.log(0)',
        status: 'Accepted',
        passedTests: 5,
        totalTests: 5,
        executionTimeMs: 55,
        memoryKb: 2048,
        compileError: '',
        runtimeError: '',
        aiReview: null,
        assessmentId: null,
        submittedAtMs: dayMinus2,
      },
    ];

    const progressRecords: CodingProgressRecord[] = [
      {
        progressId: p1.problemId,
        uid: 'stu_1',
        problemId: p1.problemId,
        problemTitle: p1.title,
        topicGroup: p1.topicGroup,
        topicTags: p1.topicTags,
        difficulty: p1.difficulty,
        status: 'solved',
        attemptsCount: 1,
        successfulSubmissionsCount: 1,
        bestExecutionTimeMs: 42,
        lastLanguage: 'python',
        firstAttemptAtMs: day0,
        lastAttemptAtMs: day0,
        solvedAtMs: day0,
      },
      {
        progressId: p2.problemId,
        uid: 'stu_1',
        problemId: p2.problemId,
        problemTitle: p2.title,
        topicGroup: p2.topicGroup,
        topicTags: p2.topicTags,
        difficulty: p2.difficulty,
        status: 'solved',
        attemptsCount: 2,
        successfulSubmissionsCount: 1,
        bestExecutionTimeMs: 55,
        lastLanguage: 'javascript',
        firstAttemptAtMs: dayMinus2,
        lastAttemptAtMs: dayMinus1,
        solvedAtMs: dayMinus2,
      },
    ];

    const drafts: CodingDraftRecord[] = [
      {
        draftId: `${p3.problemId}__cpp`,
        uid: 'stu_1',
        problemId: p3.problemId,
        language: 'cpp',
        code: '// working draft',
        customInput: '',
        updatedAtMs: day0 + 5_000,
      },
    ];

    const metrics = computeCodingDashboardMetrics({
      problems: CURATED_CODING_PROBLEMS_PUBLIC,
      submissions,
      progressRecords,
      drafts,
      nowMs: day0 + 10_000,
    });

    expect(metrics.totalAttempted).toBe(2);
    expect(metrics.problemsSolved).toBe(2);
    expect(metrics.totalSubmissions).toBe(3);
    expect(metrics.successfulSubmissions).toBe(2);
    expect(metrics.acceptanceRate).toBe(67);
    expect(metrics.currentStreakDays).toBe(3);
    expect(metrics.longestStreakDays).toBe(3);
    expect(metrics.preferredLanguage).toBe('python');
    expect(metrics.avgAttemptsPerSolved).toBe(1.5);
    expect(metrics.continueSession?.problem.problemId).toBe(p3.problemId);
    expect(metrics.continueSession?.language).toBe('cpp');
    expect(metrics.continueSession?.source).toBe('draft');
    expect(metrics.frequentErrorTypes).toEqual([
      { status: 'Wrong Answer', count: 1, percentage: 100 },
    ]);
    expect(metrics.recommendedProblems.some((p) => p.problemId === p1.problemId)).toBe(
      false,
    );
  });
});
