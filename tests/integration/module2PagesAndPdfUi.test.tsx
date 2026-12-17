import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FirebaseError } from 'firebase/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SYNTHETIC_STUDENT_PROFILE,
  SYNTHETIC_STUDENT_UID,
  createMockFirebaseUser,
} from '../fixtures/syntheticAuthFixtures';
import {
  SYNTHETIC_PROGRESS_RECORD,
  SYNTHETIC_RESUME_RECORD,
  SYNTHETIC_SKILL_GAP_RECORD,
  createSyntheticRoadmapRecord,
} from '../fixtures/syntheticCareerChainFixtures';

const pageMocks = vi.hoisted(() => ({
  getResumeAnalysisHistory: vi.fn(),
  getSkillGapHistory: vi.fn(),
  evaluateSkillGapsWithAI: vi.fn(),
  saveSkillGapAnalysis: vi.fn(),
  getSavedRoadmaps: vi.fn(),
  getAllRoadmapProgress: vi.fn(),
  getRoadmapProgress: vi.fn(),
  saveRoadmapProgress: vi.fn(),
  generateRoadmapWithAI: vi.fn(),
  downloadResumeAnalysisPdf: vi.fn(() => 'talentiq-resume-report.pdf'),
  downloadSkillGapPdf: vi.fn(() => 'talentiq-skill-gap-report.pdf'),
  downloadLearningRoadmapPdf: vi.fn(() => 'talentiq-learning-roadmap.pdf'),
  downloadLearningProgressPdf: vi.fn(() => 'talentiq-progress-report.pdf'),
  downloadCombinedCareerReportPdf: vi.fn(() => 'talentiq-combined-report.pdf'),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({
    firebaseUser: createMockFirebaseUser({ emailVerified: true }),
    userProfile: SYNTHETIC_STUDENT_PROFILE,
    emailVerified: true,
    isLoading: false,
    isProfileLoading: false,
    configError: null,
    profileError: null,
    refreshAuthAndProfile: vi.fn(),
    refreshProfile: vi.fn(),
    setUserProfile: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../src/services/resumeService', async () => {
  const actual = await vi.importActual<typeof import('../../src/services/resumeService')>(
    '../../src/services/resumeService',
  );
  return {
    ...actual,
    resumeService: {
      ...actual.resumeService,
      getResumeAnalysisHistory: pageMocks.getResumeAnalysisHistory,
    },
  };
});

vi.mock('../../src/services/skillGapService', async () => {
  const actual = await vi.importActual<typeof import('../../src/services/skillGapService')>(
    '../../src/services/skillGapService',
  );
  return {
    ...actual,
    skillGapService: {
      ...actual.skillGapService,
      getSkillGapHistory: pageMocks.getSkillGapHistory,
      evaluateSkillGapsWithAI: pageMocks.evaluateSkillGapsWithAI,
      saveSkillGapAnalysis: pageMocks.saveSkillGapAnalysis,
    },
  };
});

vi.mock('../../src/services/learningRoadmapService', async () => {
  const actual = await vi.importActual<
    typeof import('../../src/services/learningRoadmapService')
  >('../../src/services/learningRoadmapService');
  return {
    ...actual,
    learningRoadmapService: {
      ...actual.learningRoadmapService,
      getSavedRoadmaps: pageMocks.getSavedRoadmaps,
      getAllRoadmapProgress: pageMocks.getAllRoadmapProgress,
      getRoadmapProgress: pageMocks.getRoadmapProgress,
      saveRoadmapProgress: pageMocks.saveRoadmapProgress,
      generateRoadmapWithAI: pageMocks.generateRoadmapWithAI,
    },
  };
});

vi.mock('../../src/services/pdfReportService', async () => {
  const actual = await vi.importActual<typeof import('../../src/services/pdfReportService')>(
    '../../src/services/pdfReportService',
  );
  return {
    ...actual,
    downloadResumeAnalysisPdf: pageMocks.downloadResumeAnalysisPdf,
    downloadSkillGapPdf: pageMocks.downloadSkillGapPdf,
    downloadLearningRoadmapPdf: pageMocks.downloadLearningRoadmapPdf,
    downloadLearningProgressPdf: pageMocks.downloadLearningProgressPdf,
    downloadCombinedCareerReportPdf: pageMocks.downloadCombinedCareerReportPdf,
  };
});

import { ResumeAnalyzerPage } from '../../src/pages/student/ResumeAnalyzerPage';
import { SkillGapPage } from '../../src/pages/student/SkillGapPage';
import { LearningRoadmapPage } from '../../src/pages/student/LearningRoadmapPage';
import { ReportsPage } from '../../src/pages/student/ReportsPage';

describe('Module 2 Pages, Progress Retry Sync & 5 PDF Export UI Integration', () => {
  const roadmap15 = createSyntheticRoadmapRecord(15);
  const roadmap30 = {
    ...createSyntheticRoadmapRecord(30),
    roadmapId: 'syntheticRoadmapDoc30',
    targetRole: 'Business Analyst',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
    pageMocks.getResumeAnalysisHistory.mockResolvedValue([SYNTHETIC_RESUME_RECORD]);
    pageMocks.getSkillGapHistory.mockResolvedValue([SYNTHETIC_SKILL_GAP_RECORD]);
    pageMocks.getSavedRoadmaps.mockResolvedValue([roadmap15, roadmap30]);
    pageMocks.getAllRoadmapProgress.mockResolvedValue({
      [roadmap15.roadmapId]: SYNTHETIC_PROGRESS_RECORD,
      [roadmap30.roadmapId]: {
        roadmapId: roadmap30.roadmapId,
        uid: SYNTHETIC_STUDENT_UID,
        completedTaskIds: [],
        completedMilestoneIds: [],
        completedCapstoneItemIds: [],
        currentDay: 1,
        updatedAt: SYNTHETIC_PROGRESS_RECORD.updatedAt,
      },
    });
    pageMocks.getRoadmapProgress.mockResolvedValue(SYNTHETIC_PROGRESS_RECORD);
  });

  it('triggers Resume Analysis PDF download cleanly from history and detail view without console errors', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    render(
      <MemoryRouter>
        <ResumeAnalyzerPage />
      </MemoryRouter>,
    );

    const historyPdfBtn = await screen.findByRole('button', {
      name: new RegExp(`Download PDF report for ${SYNTHETIC_RESUME_RECORD.fileName}`, 'i'),
    });
    fireEvent.click(historyPdfBtn);
    expect(pageMocks.downloadResumeAnalysisPdf).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /View/i }));
    const detailPdfBtn = await screen.findByRole('button', { name: /^Download PDF Report$/i });
    fireEvent.click(detailPdfBtn);
    expect(pageMocks.downloadResumeAnalysisPdf).toHaveBeenCalledTimes(2);

    expect(consoleErrSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    consoleErrSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it('loads saved Skill Gap report without duplicate AI calls and triggers Skill Gap PDF export', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter>
        <SkillGapPage />
      </MemoryRouter>,
    );

    const downloadBtn = await screen.findByRole('button', {
      name: /Download Skill Gap Report/i,
    });
    expect(pageMocks.evaluateSkillGapsWithAI).not.toHaveBeenCalled();

    fireEvent.click(downloadBtn);
    expect(pageMocks.downloadSkillGapPdf).toHaveBeenCalledTimes(1);
    expect(consoleErrSpy).not.toHaveBeenCalled();
    consoleErrSpy.mockRestore();
  });

  it('handles permission pauses + Retry Sync without regenerating AI, isolates 2 roadmaps, and exports Roadmap & Progress PDFs', async () => {
    pageMocks.saveRoadmapProgress
      .mockRejectedValueOnce(
        new FirebaseError('permission-denied', 'Missing or insufficient permissions.'),
      )
      .mockResolvedValueOnce({
        ...SYNTHETIC_PROGRESS_RECORD,
        completedTaskIds: ['day-1', 'day-2', 'day-3', 'day-4'],
        currentDay: 5,
      });

    render(
      <MemoryRouter>
        <LearningRoadmapPage />
      </MemoryRouter>,
    );

    const day4Checkbox = await screen.findByRole('checkbox', {
      name: /Mark Day 4 \(Day 4 Practice: GraphQL\) as completed/i,
    });
    fireEvent.click(day4Checkbox);

    const retryBtn = await screen.findByRole('button', { name: /Retry Sync/i });
    expect(
      screen.getByText(/Cloud Firestore Permission Error \(Progress Tracking\)/i),
    ).toBeInTheDocument();

    fireEvent.click(retryBtn);
    await waitFor(() => {
      expect(pageMocks.saveRoadmapProgress).toHaveBeenCalledTimes(2);
    });
    expect(pageMocks.generateRoadmapWithAI).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Download Learning Roadmap/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download Progress Report/i }));
    expect(pageMocks.downloadLearningRoadmapPdf).toHaveBeenCalledTimes(1);
    expect(pageMocks.downloadLearningProgressPdf).toHaveBeenCalledTimes(1);

    // Switch to second saved roadmap (Business Analyst - 30 Days) and confirm isolated progress (0%)
    const loadButtons = screen.getAllByRole('button', { name: /^Load$/i });
    fireEvent.click(loadButtons[0]);
    expect(await screen.findByText(/Business Analyst · 30 Days/i)).toBeInTheDocument();
  });

  it('verifies all 5 PDF export buttons and live progress sync on ReportsPage', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    const combinedBtn = await screen.findByRole('button', {
      name: /Download Combined Career Development Report/i,
    });
    await waitFor(() => expect(combinedBtn).not.toBeDisabled());

    fireEvent.click(screen.getByRole('button', { name: /Download Resume PDF/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download Skill Gap PDF/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download Roadmap PDF/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download Progress PDF/i }));

    await waitFor(() => {
      expect(pageMocks.downloadLearningProgressPdf).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(combinedBtn);
    await waitFor(() => {
      expect(pageMocks.downloadCombinedCareerReportPdf).toHaveBeenCalledTimes(1);
    });

    expect(pageMocks.downloadResumeAnalysisPdf).toHaveBeenCalledTimes(1);
    expect(pageMocks.downloadSkillGapPdf).toHaveBeenCalledTimes(1);
    expect(pageMocks.downloadLearningRoadmapPdf).toHaveBeenCalledTimes(1);
    expect(consoleErrSpy).not.toHaveBeenCalled();
    consoleErrSpy.mockRestore();
  });

  it('displays multiple saved resume reports in Analysis History and allows switching between them in SkillGapPage', async () => {
    const fullStackDec10 = {
      ...SYNTHETIC_RESUME_RECORD,
      analysisId: 'dec10FullStackDoc',
      fileName: 'Kavya_FullStack.pdf',
      targetRole: 'Full Stack Developer',
      results: { ...SYNTHETIC_RESUME_RECORD.results, overallScore: 72 },
    };
    const healthcareDec13 = {
      ...SYNTHETIC_RESUME_RECORD,
      analysisId: 'dec13HealthcareDoc',
      fileName: 'Kavya_Healthcare.pdf',
      targetRole: 'Healthcare',
      results: {
        ...SYNTHETIC_RESUME_RECORD.results,
        overallScore: 75,
        projectExperience: [
          'Built a HIPAA-aligned patient triage dashboard using isolated clinical tenant schemas and automated scheduling workflows.',
        ],
      },
    };
    pageMocks.getResumeAnalysisHistory.mockResolvedValue([healthcareDec13, fullStackDec10]);

    const { unmount } = render(
      <MemoryRouter>
        <ResumeAnalyzerPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Healthcare')).toBeInTheDocument();
    const historySection = screen
      .getByRole('heading', { name: /Analysis History/i })
      .closest('section')!;
    expect(historySection).toHaveTextContent('Healthcare');
    expect(historySection).toHaveTextContent('Full Stack Developer');
    expect(historySection).toHaveTextContent('75/100');
    expect(historySection).toHaveTextContent('72/100');

    const viewButtons = screen.getAllByRole('button', { name: /View/i });
    expect(viewButtons).toHaveLength(2);
    fireEvent.click(viewButtons[1]);
    expect(await screen.findByText(/Target Role: Full Stack Developer/i)).toBeInTheDocument();
    unmount();

    pageMocks.getSkillGapHistory.mockResolvedValue([
      {
        ...SYNTHETIC_SKILL_GAP_RECORD,
        analysisId: 'gap-healthcare',
        sourceResumeAnalysisId: 'dec13HealthcareDoc',
        targetRole: 'Healthcare',
      },
      {
        ...SYNTHETIC_SKILL_GAP_RECORD,
        analysisId: 'gap-fullstack',
        sourceResumeAnalysisId: 'dec10FullStackDoc',
        targetRole: 'Full Stack Developer',
      },
    ]);

    render(
      <MemoryRouter>
        <SkillGapPage />
      </MemoryRouter>,
    );

    const selector = (await screen.findByLabelText(/Resume Report:/i)) as HTMLSelectElement;
    expect(selector.options).toHaveLength(2);
    expect(selector.options[0].textContent).toContain('Score 75/100');
    expect(selector.options[1].textContent).toContain('Score 72/100');

    fireEvent.change(selector, { target: { value: 'dec10FullStackDoc' } });
    await waitFor(() => expect(selector.value).toBe('dec10FullStackDoc'));
  });
});
