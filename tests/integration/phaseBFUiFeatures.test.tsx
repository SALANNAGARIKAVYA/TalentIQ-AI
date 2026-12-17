import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { ThemeToggleButton } from '../../src/components/ThemeToggleButton';
import { FaqLegalContactSection } from '../../src/components/FaqLegalContactSection';
import { LegalDocumentPage } from '../../src/pages/LegalDocumentPage';
import { MockInterviewSessionRunner } from '../../src/components/mockInterview/MockInterviewSessionRunner';
import { AccountDeletionSection } from '../../src/components/AccountDeletionSection';
import { authService } from '../../src/services/authService';
import type { MockInterviewConfig, MockInterviewQuestion } from '../../src/types';
import { SYNTHETIC_STUDENT_PROFILE } from '../fixtures/syntheticAuthFixtures';

const uiTestMocks = vi.hoisted(() => ({
  firebaseUser: {
    uid: 'student_uid_01',
    email: 'jordan.student@example.edu',
  },
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({
    firebaseUser: uiTestMocks.firebaseUser,
    userProfile: SYNTHETIC_STUDENT_PROFILE,
    isLoading: false,
    isProfileLoading: false,
    logout: vi.fn(),
  }),
}));

describe('Phases B-F — Theme Toggle, FAQ/Legal Pages, Voice Interview Controls & Account Deletion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('toggles light/dark theme class on documentElement and persists to localStorage', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeToggleButton />
      </ThemeProvider>,
    );

    const toggleBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await user.click(toggleBtn);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('talentiq_theme')).toBe('dark');
    expect(
      screen.getByRole('button', { name: /Switch to light theme/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Switch to light theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem('talentiq_theme')).toBe('light');
  });

  it('renders FAQ accordion, maintainer contact links, and /privacy + /terms legal pages', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<FaqLegalContactSection />} />
            <Route path="/privacy" element={<LegalDocumentPage kind="privacy" />} />
            <Route path="/terms" element={<LegalDocumentPage kind="terms" />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByText('Frequently Asked Questions')).toBeInTheDocument();
    expect(screen.getByText(/Salannagari Kavya/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /kavyasalannagari@gmail\.com/i }),
    ).toBeInTheDocument();

    const secondFaqButton = screen.getByRole('button', {
      name: /Can recruiters access my private AI resume reports/i,
    });
    expect(secondFaqButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(secondFaqButton);
    expect(secondFaqButton).toHaveAttribute('aria-expanded', 'true');

    await user.click(screen.getByRole('link', { name: /Read Privacy Policy/i }));
    expect(
      screen.getByRole('heading', { name: /^Privacy Policy$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/1\. Data Collected & Purpose/i),
    ).toBeInTheDocument();
  });

  it('handles Voice-Based Interview controls with Web Speech API dictation and graceful fallback', async () => {
    const user = userEvent.setup();
    const voiceConfig: MockInterviewConfig = {
      category: 'Voice-Based Interview',
      targetRole: 'Full Stack Developer',
      customRoleTitle: '',
      experienceLevel: 'Fresher',
      difficulty: 'Intermediate',
      questionCount: 5,
      durationMinutes: 10,
      language: 'English',
      companyName: '',
      jobDescription: '',
      sourceResumeAnalysisId: null,
      sourceSkillGapAnalysisId: null,
      sourceSavedJobId: null,
      sourceSavedJobTitle: '',
    };
    const questions: MockInterviewQuestion[] = [
      {
        questionId: 'q1',
        order: 1,
        prompt: 'Explain how you debug a slow API endpoint in production.',
        competency: 'Backend Diagnostics',
        expectedFocus: 'Latency profiling and database indexing',
        answerGuidance: 'Walk through metrics, logs, and query plans.',
      },
    ];

    // Case 1: Web Speech API missing -> fallback notice
    const { unmount } = render(
      <MockInterviewSessionRunner
        config={voiceConfig}
        effectiveRole="Full Stack Developer"
        questions={questions}
        isEvaluating={false}
        evaluationError={null}
        onSubmitForEvaluation={vi.fn()}
        onExitSession={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        /Web Speech microphone dictation is unavailable in this browser/i,
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Start Voice Answer/i }));
    expect(
      screen.getByText(/Browser speech recognition is unavailable in this browser/i),
    ).toBeInTheDocument();
    unmount();

    // Case 2: Web Speech API present -> appends recognized transcript
    let capturedInstance: {
      lang: string;
      onresult: ((e: unknown) => void) | null;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
    } | null = null;

    class MockSpeechRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        capturedInstance = this;
      }
    }

    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition);

    render(
      <MockInterviewSessionRunner
        config={voiceConfig}
        effectiveRole="Full Stack Developer"
        questions={questions}
        isEvaluating={false}
        evaluationError={null}
        onSubmitForEvaluation={vi.fn()}
        onExitSession={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Start Voice Answer/i }));
    expect(capturedInstance).not.toBeNull();
    expect(capturedInstance!.lang).toBe('en-IN');
    expect(capturedInstance!.start).toHaveBeenCalledTimes(1);

    act(() => {
      capturedInstance!.onresult?.({
        resultIndex: 0,
        results: [
          {
            isFinal: true,
            0: { transcript: 'I inspect p95 latency and query plans.' },
          },
        ],
      });
    });

    expect(screen.getByLabelText(/Your Written Response/i)).toHaveValue(
      'I inspect p95 latency and query plans.',
    );

    vi.unstubAllGlobals();
  });

  it('requires confirmation checkbox and current password before calling account deletion', async () => {
    const user = userEvent.setup();
    const deleteSpy = vi
      .spyOn(authService, 'reauthenticateAndDeleteAccount')
      .mockResolvedValue({ status: 'success', message: 'Deleted' });

    render(
      <MemoryRouter>
        <AccountDeletionSection />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Delete Account/i }));

    await user.click(
      screen.getByRole('button', { name: /Permanently Delete My Account/i }),
    );
    expect(
      screen.getByText(/Please check the confirmation box before deleting/i),
    ).toBeInTheDocument();
    expect(deleteSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox'));
    await user.click(
      screen.getByRole('button', { name: /Permanently Delete My Account/i }),
    );
    expect(
      screen.getByText(/Please enter your current password/i),
    ).toBeInTheDocument();
    expect(deleteSpy).not.toHaveBeenCalled();

    await user.type(
      screen.getByLabelText(/Current Password/i),
      'ValidPassword#2026',
    );
    await user.click(
      screen.getByRole('button', { name: /Permanently Delete My Account/i }),
    );

    expect(deleteSpy).toHaveBeenCalledWith(
      uiTestMocks.firebaseUser,
      'ValidPassword#2026',
      SYNTHETIC_STUDENT_PROFILE.role,
    );
  });
});
