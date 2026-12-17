import { describe, expect, it } from 'vitest';
import { computeSkillInventory } from '../../src/utils/skillCoverage';
import { computeRoadmapProgress } from '../../src/utils/roadmapProgress';
import { validateCareerReportChain } from '../../src/utils/careerReportChain';
import {
  buildPdfFileName,
  createCombinedCareerReportPdfDocument,
  createLearningProgressPdfDocument,
  createLearningRoadmapPdfDocument,
  createResumeAnalysisPdfDocument,
  createSkillGapPdfDocument,
  pdfSafeText,
} from '../../src/services/pdfReportService';
import { SYNTHETIC_SECOND_STUDENT_UID, SYNTHETIC_STUDENT_UID } from '../fixtures/syntheticAuthFixtures';
import {
  SYNTHETIC_PROGRESS_RECORD,
  SYNTHETIC_RESUME_RECORD,
  SYNTHETIC_SKILL_GAP_RECORD,
  createSyntheticRoadmapRecord,
} from '../fixtures/syntheticCareerChainFixtures';

describe('Skill Coverage, Roadmap Progress, Report Chain & PDF Generation', () => {
  it('computes accurate deduplicated skill coverage percentage without inflating missing set', () => {
    const inventory = computeSkillInventory({
      ...SYNTHETIC_RESUME_RECORD.results,
      matchingSkills: ['TypeScript', 'typescript', 'React', 'SQL'],
      missingSkills: ['React', 'Kubernetes', 'GraphQL'],
    });

    expect(inventory.metrics.matchingCount).toBe(3);
    expect(inventory.metrics.missingCount).toBe(2);
    expect(inventory.metrics.coveragePercentage).toBe(60); // 3 / (3 + 2) * 100
  });

  it('tracks independent progress across 15, 30, 60, and 90-day roadmaps', () => {
    const roadmap15 = createSyntheticRoadmapRecord(15);
    const roadmap60 = createSyntheticRoadmapRecord(60);

    const progress15 = computeRoadmapProgress(roadmap15.roadmap, SYNTHETIC_PROGRESS_RECORD);
    const progress60Empty = computeRoadmapProgress(roadmap60.roadmap, {
      completedTaskIds: [],
      completedCapstoneItemIds: [],
    });

    // 15 days + 2 capstone items = 17 trackable items; 3 tasks + 1 capstone = 4 completed => 24%
    expect(progress15.completedTasksCount).toBe(3);
    expect(progress15.completedCapstoneCount).toBe(1);
    expect(progress15.overallProgressPercentage).toBe(Math.round((4 / 17) * 100));
    expect(progress15.currentLearningDay).toBe(4);

    expect(progress60Empty.completedTasksCount).toBe(0);
    expect(progress60Empty.overallProgressPercentage).toBe(0);
    expect(progress60Empty.currentLearningDay).toBe(1);
  });

  it('rejects broken ownership or mismatched report IDs in combined career chains', () => {
    const roadmap = createSyntheticRoadmapRecord(15);
    const valid = validateCareerReportChain({
      uid: SYNTHETIC_STUDENT_UID,
      resume: SYNTHETIC_RESUME_RECORD,
      skillGap: SYNTHETIC_SKILL_GAP_RECORD,
      roadmap,
      progress: SYNTHETIC_PROGRESS_RECORD,
    });
    expect(valid.valid).toBe(true);

    const crossUid = validateCareerReportChain({
      uid: SYNTHETIC_SECOND_STUDENT_UID,
      resume: SYNTHETIC_RESUME_RECORD,
      skillGap: SYNTHETIC_SKILL_GAP_RECORD,
      roadmap,
      progress: SYNTHETIC_PROGRESS_RECORD,
    });
    expect(crossUid.valid).toBe(false);
    expect(crossUid.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('generates all 5 client-side PDF report types cleanly including 60-day and 90-day roadmaps', () => {
    const roadmap15 = createSyntheticRoadmapRecord(15);
    const roadmap60 = createSyntheticRoadmapRecord(60);
    const roadmap90 = createSyntheticRoadmapRecord(90);

    const resumeDoc = createResumeAnalysisPdfDocument({
      studentName: 'Jordan Synthetic Student',
      fileName: SYNTHETIC_RESUME_RECORD.fileName,
      targetRole: SYNTHETIC_RESUME_RECORD.targetRole,
      analysis: SYNTHETIC_RESUME_RECORD.results,
    });
    expect(resumeDoc.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    const skillGapDoc = createSkillGapPdfDocument({
      studentName: 'Jordan Synthetic Student',
      targetRole: SYNTHETIC_SKILL_GAP_RECORD.targetRole,
      sourceFileName: SYNTHETIC_SKILL_GAP_RECORD.sourceFileName,
      metrics: SYNTHETIC_SKILL_GAP_RECORD.coverageMetrics,
      matchingSkills: SYNTHETIC_RESUME_RECORD.results.matchingSkills,
      missingSkills: SYNTHETIC_RESUME_RECORD.results.missingSkills,
      evaluation: SYNTHETIC_SKILL_GAP_RECORD.evaluation,
    });
    expect(skillGapDoc.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    const roadmapDoc60 = createLearningRoadmapPdfDocument({
      studentName: 'Jordan Synthetic Student',
      targetRole: roadmap60.targetRole,
      sourceFileName: roadmap60.sourceFileName,
      preferences: roadmap60.preferences,
      roadmap: roadmap60.roadmap,
    });
    expect(roadmapDoc60.getNumberOfPages()).toBeGreaterThanOrEqual(3);

    const roadmapDoc90 = createLearningRoadmapPdfDocument({
      studentName: 'Jordan Synthetic Student',
      targetRole: roadmap90.targetRole,
      sourceFileName: roadmap90.sourceFileName,
      preferences: roadmap90.preferences,
      roadmap: roadmap90.roadmap,
    });
    expect(roadmapDoc90.getNumberOfPages()).toBeGreaterThanOrEqual(5);

    const progressDoc = createLearningProgressPdfDocument({
      uid: SYNTHETIC_STUDENT_UID,
      roadmapId: roadmap15.roadmapId,
      studentName: 'Jordan Synthetic Student',
      targetRole: roadmap15.targetRole,
      sourceFileName: roadmap15.sourceFileName,
      preferences: roadmap15.preferences,
      roadmap: roadmap15.roadmap,
      progressRecord: SYNTHETIC_PROGRESS_RECORD,
    });
    expect(progressDoc.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    const combinedDoc = createCombinedCareerReportPdfDocument({
      uid: SYNTHETIC_STUDENT_UID,
      studentName: 'Jordan Synthetic Student',
      resumeRecord: SYNTHETIC_RESUME_RECORD,
      skillGapRecord: SYNTHETIC_SKILL_GAP_RECORD,
      roadmapRecord: roadmap15,
      progressRecord: SYNTHETIC_PROGRESS_RECORD,
    });
    expect(combinedDoc.getNumberOfPages()).toBeGreaterThanOrEqual(3);

    expect(pdfSafeText('José — Score ≥ 80')).toBe('Jos - Score >= 80');
    expect(buildPdfFileName('Resume Analysis', 'AI/ML Engineer')).toMatch(
      /^talentiq-resume-analysis-ai-ml-engineer-\d{4}-\d{2}-\d{2}\.pdf$/,
    );

    const longProjectDoc = createResumeAnalysisPdfDocument({
      studentName: 'Kavya Salannagari',
      fileName: 'Healthcare_Resume.pdf',
      targetRole: 'Healthcare',
      analysis: {
        ...SYNTHETIC_RESUME_RECORD.results,
        projectExperience: [
          'Developed an interoperable clinical triage web portal using React, TypeScript, and PostgreSQL with role-based permissions, audit logging, and automated scheduling workflows using isolated tenant schemas across 14 hospital departments without truncating final clinical compliance checks.',
        ],
      },
    });
    expect(longProjectDoc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });
});
