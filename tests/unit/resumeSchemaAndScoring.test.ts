import { describe, expect, it } from 'vitest';
import {
  RUBRIC_NOTE_TEXT,
  ResumeAnalyzeRequestSchema,
  parseAndNormalizeGeminiAnalysis,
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
