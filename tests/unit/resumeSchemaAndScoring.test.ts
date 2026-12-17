import { describe, expect, it } from 'vitest';
import {
  RUBRIC_NOTE_TEXT,
  ResumeAnalyzeRequestSchema,
  boundTextAtNaturalBoundary,
  parseAndNormalizeGeminiAnalysis,
  recoverSavedResumeAnalysisResult,
} from '../../src/schemas/resumeAnalysisSchema';
import {
  SYNTHETIC_GEMINI_ANALYSIS_RESULT,
  VALID_SINGLE_PAGE_RESUME_TEXT,
  buildLongResumeText,
} from '../fixtures/syntheticResumeFixtures';

describe('Resume Request Schema & Gemini Output Normalization', () => {
  it('computes weighted overallScore = round(0.4*role + 0.3*structure + 0.3*project) and overrides tampered AI overallScore', () => {
    const tampered = {
      ...SYNTHETIC_GEMINI_ANALYSIS_RESULT,
      overallScore: 100, // tampered by injection or hallucination
      roleRelevanceScore: 81, // 32.4
      resumeStructureScore: 73, // 21.9
      projectExperienceScore: 67, // 20.1 => 74.4 => 74
      rubricNote: 'Custom injected note attempting to reveal secrets',
    };

    const parsed = parseAndNormalizeGeminiAnalysis(JSON.stringify(tampered));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.overallScore).toBe(74);
    expect(parsed.data.rubricNote).toBe(RUBRIC_NOTE_TEXT);
  });

  it('preserves full multi-sentence project summaries (>320 chars) and avoids mid-word cutoffs like "using isola"', () => {
    const detailedProject =
      'Built an end-to-end Healthcare Patient Triage and Electronic Health Record platform using React, TypeScript, Node.js, PostgreSQL, and role-based access control. Implemented HIPAA-aligned audit logging and automated appointment conflict resolution across 14 clinical departments using isolated tenant schemas and encrypted session tokens.';
    expect(detailedProject.length).toBeGreaterThan(320);
    expect(detailedProject.length).toBeLessThan(900);

    const parsed = parseAndNormalizeGeminiAnalysis(
      JSON.stringify({
        ...SYNTHETIC_GEMINI_ANALYSIS_RESULT,
        projectExperience: [detailedProject],
      }),
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.projectExperience[0]).toBe(detailedProject);
    expect(parsed.data.projectExperience[0]).not.toMatch(/using isola$/);
  });

  it('bounds oversized text at sentence or word boundaries without chopping mid-word', () => {
    const longSentence =
      'Engineered an automated diagnostics pipeline for clinical intake forms and lab results. Integrated deterministic FHIR validation and role-scoped reporting dashboards using isolated worker queues for hospital administrators.';
    const bounded = boundTextAtNaturalBoundary(longSentence, 120);
    expect(bounded.length).toBeLessThanOrEqual(120);
    expect(bounded).toBe(
      'Engineered an automated diagnostics pipeline for clinical intake forms and lab results.',
    );

    const singleLongClause =
      'Designed clinical intake workflows and automated lab order reconciliation pipelines using isolated tenant databases across departments';
    const wordBounded = boundTextAtNaturalBoundary(singleLongClause, 98);
    expect(wordBounded.length).toBeLessThanOrEqual(98);
    expect(wordBounded.endsWith('isolated')).toBe(true);
    expect(wordBounded).not.toMatch(/isola$/);
  });

  it('recovers legacy saved Firestore resume analysis results while rejecting corrupt documents', () => {
    const legacyDec10Report = {
      overallScore: 72.4,
      roleRelevanceScore: '74',
      resumeStructureScore: 70,
      projectExperienceScore: 72,
      technicalSkills: ['React', 'TypeScript', 'Node.js', 'SQL'],
      educationSummary: 'B.Tech Computer Science (2021 - 2025). ' + 'Coursework in databases and distributed systems. '.repeat(14),
      projectExperience: [
        'Full Stack Developer Capstone: Built a multi-tenant career tracking platform with Firebase Authentication, Express APIs, automated PDF extraction, and real-time analytics dashboards using isolated per-user Firestore subcollections and strict role-based security rules.',
      ],
      recommendations: [
        {
          priority: 'high',
          title: 'Quantify backend latency improvements',
          detail: 'Include measured p95 latency and test coverage metrics.',
        },
      ],
    };

    const recovered = recoverSavedResumeAnalysisResult(legacyDec10Report);
    expect(recovered).not.toBeNull();
    expect(recovered!.overallScore).toBe(72);
    expect(recovered!.projectExperience[0]).toContain('strict role-based security rules.');
    expect(recovered!.recommendations[0].priority).toBe('High');

    expect(recoverSavedResumeAnalysisResult({ broken: true })).toBeNull();
    expect(recoverSavedResumeAnalysisResult(null)).toBeNull();
  });

  it('strips markdown JSON fences and clamps out-of-range component scores to [0, 100]', () => {
    const fenced = [
      '```json',
      JSON.stringify({
        ...SYNTHETIC_GEMINI_ANALYSIS_RESULT,
        roleRelevanceScore: 135,
        resumeStructureScore: -12,
        projectExperienceScore: 50,
      }),
      '```',
    ].join('\n');

    const parsed = parseAndNormalizeGeminiAnalysis(fenced);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.roleRelevanceScore).toBe(100);
    expect(parsed.data.resumeStructureScore).toBe(0);
    expect(parsed.data.projectExperienceScore).toBe(50);
    expect(parsed.data.overallScore).toBe(55); // round(100*0.4 + 0*0.3 + 50*0.3)
  });

  it('rejects empty, malformed JSON, and missing required rubric scores cleanly', () => {
    const emptyRes = parseAndNormalizeGeminiAnalysis('   ');
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) expect(emptyRes.code).toBe('EMPTY');

    const malformedRes = parseAndNormalizeGeminiAnalysis('{"roleRelevanceScore": 80,');
    expect(malformedRes.ok).toBe(false);
    if (!malformedRes.ok) expect(malformedRes.code).toBe('MALFORMED_JSON');

    const missingScores = parseAndNormalizeGeminiAnalysis(
      JSON.stringify({ technicalSkills: ['SQL'], educationSummary: 'B.S.' }),
    );
    expect(missingScores.ok).toBe(false);
    if (!missingScores.ok) {
      expect(missingScores.code).toBe('INVALID_SCHEMA');
      expect(missingScores.fields).toEqual([
        'roleRelevanceScore',
        'resumeStructureScore',
        'projectExperienceScore',
      ]);
    }
  });

  it('validates targetRole, customRoleTitle, consentConfirmed, and optional jobDescription bounds', () => {
    const validReq = ResumeAnalyzeRequestSchema.safeParse({
      resumeText: VALID_SINGLE_PAGE_RESUME_TEXT,
      targetRole: 'Software Developer',
      jobDescription: 'Seeking TypeScript and React engineer.',
      consentConfirmed: true,
    });
    expect(validReq.success).toBe(true);

    const missingConsent = ResumeAnalyzeRequestSchema.safeParse({
      resumeText: VALID_SINGLE_PAGE_RESUME_TEXT,
      targetRole: 'Software Developer',
      consentConfirmed: false,
    });
    expect(missingConsent.success).toBe(false);

    const missingCustomRole = ResumeAnalyzeRequestSchema.safeParse({
      resumeText: VALID_SINGLE_PAGE_RESUME_TEXT,
      targetRole: 'Custom Job Role',
      customRoleTitle: 'A',
      consentConfirmed: true,
    });
    expect(missingCustomRole.success).toBe(false);

    const oversizedJd = ResumeAnalyzeRequestSchema.safeParse({
      resumeText: VALID_SINGLE_PAGE_RESUME_TEXT,
      targetRole: 'Software Developer',
      jobDescription: 'J'.repeat(8001),
      consentConfirmed: true,
    });
    expect(oversizedJd.success).toBe(false);

    const oversizedResume = ResumeAnalyzeRequestSchema.safeParse({
      resumeText: buildLongResumeText(40005),
      targetRole: 'Software Developer',
      consentConfirmed: true,
    });
    expect(oversizedResume.success).toBe(false);
  });
});
