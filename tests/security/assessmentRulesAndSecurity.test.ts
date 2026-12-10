import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AssessmentSealIntegrityError,
  sealAssessmentAnswerKey,
  unsealAssessmentAnswerKey,
} from '../../server/assessments/assessmentServerService';
import { AssessmentQuestion } from '../../src/schemas/assessmentSchema';

const SAMPLE_QUESTIONS: AssessmentQuestion[] = [
  {
    questionId: 'q_sec_1',
    order: 1,
    category: 'Quantitative Aptitude',
    topic: 'Percentages',
    difficulty: 'Intermediate',
    subType: 'calculation',
    passageText: '',
    codeSnippet: '',
    visualData: null,
    questionText: 'What is 15% of 200?',
    options: [
      { id: 'A', text: '20' },
      { id: 'B', text: '30' },
      { id: 'C', text: '40' },
      { id: 'D', text: '50' },
    ],
    correctOptionId: 'B',
    hint: '10% is 20, 5% is 10.',
    detailedSolution: '0.15 * 200 = 30',
    formula: 'P% of N = (P/100)*N',
    explanation: '15% of 200 equals 30.',
    localizedExplanation: '',
    alternativeMethod: '',
    marks: 1,
    estimatedTimeSec: 60,
  },
];

describe('Module 04 Stage 4.4 — Security, Isolation & Firestore Rules Invariants', () => {
  it('binds sealed answer keys cryptographically to UID, sessionId, mode, deadlines, and negative marking settings', () => {
    const baseCtx = {
      uid: 'student_alice',
      sessionId: 'asess_123456',
      mode: 'Examination' as const,
      startedAtMs: 1_700_000_000_000,
      deadlineAtMs: 1_700_001_800_000,
      negativeMarkingEnabled: true,
      negativeMarkRatio: 0.25 as const,
    };

    const sealed = sealAssessmentAnswerKey(baseCtx, SAMPLE_QUESTIONS);

    // Legitimate unseal succeeds
    expect(unsealAssessmentAnswerKey(sealed, baseCtx)).toHaveLength(1);

    // Cross-user replay must fail
    expect(() =>
      unsealAssessmentAnswerKey(sealed, { ...baseCtx, uid: 'student_bob' }),
    ).toThrow(AssessmentSealIntegrityError);

    // Mode elevation (Examination -> Practice) must fail
    expect(() =>
      unsealAssessmentAnswerKey(sealed, { ...baseCtx, mode: 'Practice' }),
    ).toThrow(AssessmentSealIntegrityError);

    // Deadline extension tampering must fail
    expect(() =>
      unsealAssessmentAnswerKey(sealed, {
        ...baseCtx,
        deadlineAtMs: baseCtx.deadlineAtMs + 600_000,
      }),
    ).toThrow(AssessmentSealIntegrityError);

    // Negative marking bypass tampering must fail
    expect(() =>
      unsealAssessmentAnswerKey(sealed, {
        ...baseCtx,
        negativeMarkingEnabled: false,
      }),
    ).toThrow(AssessmentSealIntegrityError);
  });

  it('enforces all Stage 4.4 owner-only, private lock, in_progress guard, and immutable report invariants in firestore.rules', () => {
    const rulesText = fs.readFileSync(
      path.resolve(process.cwd(), 'firestore.rules'),
      'utf8',
    );

    // Strict validator functions
    expect(rulesText).toContain('function isValidAssessmentSession(data, uid, sessionId)');
    expect(rulesText).toContain('function isValidAssessmentResponse(data, uid, sessionId, responseId)');
    expect(rulesText).toContain('function isValidAssessmentReport(data, uid, reportId)');
    expect(rulesText).toContain('function isValidBookmarkedQuestion(data, uid, bookmarkId)');
    expect(rulesText).toContain('function isValidAssessmentStudyPlan(data, uid, planId)');

    // Locked private answer key path inside assessmentSessions
    expect(rulesText).toContain('match /private/{docId}');
    expect(rulesText).toContain('allow read, write: if false;');

    // Examination integrity guards
    expect(rulesText).toContain("existing().status == 'in_progress'");
    expect(rulesText).toContain(
      'incoming().sealedAnswerKey == existing().sealedAnswerKey',
    );
    expect(rulesText).toContain(
      'incoming().deadlineAtMs == existing().deadlineAtMs',
    );

    // Reports are immutable after creation
    expect(rulesText).toMatch(/match \/assessmentReports\/\{reportId\}[\s\S]*allow update: if false;/);
  });
});
