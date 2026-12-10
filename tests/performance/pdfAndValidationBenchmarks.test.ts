import { describe, expect, it } from 'vitest';
import { sanitizeResumeTextForAnalysis } from '../../src/utils/resumePrivacy';
import { parseAndNormalizeGeminiAnalysis } from '../../src/schemas/resumeAnalysisSchema';
import { computeRoadmapProgress } from '../../src/utils/roadmapProgress';
import {
  createCombinedCareerReportPdfDocument,
  createLearningRoadmapPdfDocument,
} from '../../src/services/pdfReportService';
import { SYNTHETIC_STUDENT_UID } from '../fixtures/syntheticAuthFixtures';
import {
  SYNTHETIC_GEMINI_ANALYSIS_RESULT,
  buildLongResumeText,
} from '../fixtures/syntheticResumeFixtures';
import {
  SYNTHETIC_PROGRESS_RECORD,
  SYNTHETIC_RESUME_RECORD,
  SYNTHETIC_SKILL_GAP_RECORD,
  createSyntheticRoadmapRecord,
} from '../fixtures/syntheticCareerChainFixtures';

describe('Performance & Latency Benchmarks', () => {
  it('redacts 40,000-character resume text in under 250ms', () => {
    const text = buildLongResumeText(40_000);
    const start = performance.now();
    const res = sanitizeResumeTextForAnalysis(text);
    const elapsedMs = performance.now() - start;

    expect(res.sanitizedText.length).toBeGreaterThan(39_000);
    expect(elapsedMs).toBeLessThan(250);
  });

  it('normalizes structured Gemini resume payload in under 50ms', () => {
    const raw = JSON.stringify(SYNTHETIC_GEMINI_ANALYSIS_RESULT);
    const start = performance.now();
    const outcome = parseAndNormalizeGeminiAnalysis(raw);
    const elapsedMs = performance.now() - start;

    expect(outcome.ok).toBe(true);
    expect(elapsedMs).toBeLessThan(50);
  });

  it('computes 90-day roadmap progress metrics in under 50ms', () => {
    const roadmap90 = createSyntheticRoadmapRecord(90);
    const completed = roadmap90.roadmap.days.slice(0, 45).map((d) => d.taskId);

    const start = performance.now();
    const progress = computeRoadmapProgress(roadmap90.roadmap, {
      completedTaskIds: completed,
      completedCapstoneItemIds: ['cap-1'],
    });
    const elapsedMs = performance.now() - start;

    expect(progress.completedTasksCount).toBe(45);
    expect(elapsedMs).toBeLessThan(50);
  });

  it('renders 90-day roadmap PDF and combined career PDF within 3,000ms each', () => {
    const roadmap90 = createSyntheticRoadmapRecord(90);
    const roadmap15 = createSyntheticRoadmapRecord(15);

    const t1 = performance.now();
    const pdf90 = createLearningRoadmapPdfDocument({
      studentName: 'Benchmark Student',
      targetRole: roadmap90.targetRole,
      sourceFileName: roadmap90.sourceFileName,
      preferences: roadmap90.preferences,
      roadmap: roadmap90.roadmap,
    });
    const d1 = performance.now() - t1;

    const t2 = performance.now();
    const pdfCombined = createCombinedCareerReportPdfDocument({
      uid: SYNTHETIC_STUDENT_UID,
      studentName: 'Benchmark Student',
      resumeRecord: SYNTHETIC_RESUME_RECORD,
      skillGapRecord: SYNTHETIC_SKILL_GAP_RECORD,
      roadmapRecord: roadmap15,
      progressRecord: SYNTHETIC_PROGRESS_RECORD,
    });
    const d2 = performance.now() - t2;

    expect(pdf90.getNumberOfPages()).toBeGreaterThanOrEqual(5);
    expect(pdfCombined.getNumberOfPages()).toBeGreaterThanOrEqual(3);
    expect(d1).toBeLessThan(3000);
    expect(d2).toBeLessThan(3000);
  });
});
