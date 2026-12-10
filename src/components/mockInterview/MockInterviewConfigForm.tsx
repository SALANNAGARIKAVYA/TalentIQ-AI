import { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Code2,
  FileText,
  Info,
  Languages,
  Layers,
  MessageSquare,
  Mic,
  Play,
  Sliders,
  Sparkles,
  Target,
} from 'lucide-react';
import { Button } from '../Button';
import {
  MOCK_INTERVIEW_CATEGORIES,
  MOCK_INTERVIEW_CATEGORY_METADATA,
  MOCK_INTERVIEW_DIFFICULTIES,
  MOCK_INTERVIEW_DURATIONS_MINUTES,
  MOCK_INTERVIEW_EXPERIENCE_LEVELS,
  MOCK_INTERVIEW_LANGUAGES,
  MOCK_INTERVIEW_QUESTION_COUNTS,
  MOCK_INTERVIEW_ROLES,
  MockInterviewCategory,
  MockInterviewConfig,
  MockInterviewDifficulty,
  MockInterviewDurationMinutes,
  MockInterviewExperienceLevel,
  MockInterviewLanguage,
  MockInterviewQuestionCount,
  MockInterviewRole,
  ResumeAnalysisRecord,
  SavedExternalJobRecord,
  SavedJobRecord,
  SkillGapAnalysisRecord,
} from '../../types';

interface MockInterviewConfigFormProps {
  config: MockInterviewConfig;
  resumes: ResumeAnalysisRecord[];
  skillGaps: SkillGapAnalysisRecord[];
  savedInternalJobs: SavedJobRecord[];
  savedExternalJobs: SavedExternalJobRecord[];
  isGenerating: boolean;
  generationError: string | null;
  onChange: (updater: (prev: MockInterviewConfig) => MockInterviewConfig) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function renderCategoryIcon(category: MockInterviewCategory) {
  switch (category) {
    case 'Technical Interview':
      return <Layers className="h-4 w-4" aria-hidden="true" />;
    case 'HR and Behavioral Interview':
      return <MessageSquare className="h-4 w-4" aria-hidden="true" />;
    case 'Aptitude and Logical Reasoning':
      return <Sliders className="h-4 w-4" aria-hidden="true" />;
    case 'Coding Interview':
      return <Code2 className="h-4 w-4" aria-hidden="true" />;
    case 'Resume-Based Interview':
      return <FileText className="h-4 w-4" aria-hidden="true" />;
    case 'Company-Oriented Interview':
      return <Briefcase className="h-4 w-4" aria-hidden="true" />;
    case 'Role-Specific Interview':
      return <Target className="h-4 w-4" aria-hidden="true" />;
    case 'Voice-Based Interview':
      return <Mic className="h-4 w-4" aria-hidden="true" />;
  }
}

export function MockInterviewConfigForm({
  config,
  resumes,
  skillGaps,
  savedInternalJobs,
  savedExternalJobs,
  isGenerating,
  generationError,
  onChange,
  onSubmit,
  onCancel,
}: MockInterviewConfigFormProps) {
  const activeMeta = MOCK_INTERVIEW_CATEGORY_METADATA[config.category];

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  const handleSavedJobChange = (selectedKey: string) => {
    if (!selectedKey) {
      onChange((prev) => ({
        ...prev,
        sourceSavedJobId: null,
        sourceSavedJobTitle: '',
      }));
      return;
    }

    const internalMatch = savedInternalJobs.find((j) => j.jobId === selectedKey);
    if (internalMatch) {
      onChange((prev) => ({
        ...prev,
        sourceSavedJobId: internalMatch.jobId,
        sourceSavedJobTitle: `${internalMatch.jobTitle} (${internalMatch.companyName})`,
        companyName: prev.companyName || internalMatch.companyName,
      }));
      return;
    }

    const externalMatch = savedExternalJobs.find((j) => j.jobId === selectedKey);
    if (externalMatch) {
      onChange((prev) => ({
        ...prev,
        sourceSavedJobId: externalMatch.jobId,
        sourceSavedJobTitle: `${externalMatch.jobTitle} (${externalMatch.companyName})`,
        companyName: prev.companyName || externalMatch.companyName,
      }));
    }
  };

  return (
    <form onSubmit={handleFormSubmit} className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Interview Dashboard</span>
            </button>
            <h2 className="mt-2 font-display text-2xl font-bold text-slate-900">
              Configure AI Mock Interview
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Select your interview track, role expectations, language, and optional resume or saved-job grounding.
            </p>
          </div>
        </div>

        {/* Category Selection */}
        <div className="mt-6 space-y-3">
          <label className="block text-sm font-semibold text-slate-900">
            1. Interview Category
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MOCK_INTERVIEW_CATEGORIES.map((category) => {
              const meta = MOCK_INTERVIEW_CATEGORY_METADATA[category];
              const isSelected = config.category === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({ ...prev, category }))
                  }
                  className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                    isSelected
                      ? 'border-indigo-700 bg-indigo-50/70'
                      : 'border-slate-200 bg-white hover:border-indigo-300'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                        isSelected
                          ? 'bg-indigo-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {renderCategoryIcon(category)}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {meta.executionModeLabel}
                    </span>
                  </div>
                  <p className="mt-3 font-display text-sm font-semibold text-slate-900">
                    {category}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {meta.description}
                  </p>
                </button>
              );
            })}
          </div>

          {activeMeta.previewNote && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
              <p>{activeMeta.previewNote}</p>
            </div>
          )}
        </div>

        {/* Role, Experience, Difficulty, Count, Duration, Language */}
        <div className="mt-8 grid grid-cols-1 gap-5 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="mock-target-role"
              className="block text-sm font-medium text-slate-800"
            >
              Target Job Role
            </label>
            <select
              id="mock-target-role"
              value={config.targetRole}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  targetRole: e.target.value as MockInterviewRole,
                }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {MOCK_INTERVIEW_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          {config.targetRole === 'Custom Job Role' && (
            <div>
              <label
                htmlFor="mock-custom-role"
                className="block text-sm font-medium text-slate-800"
              >
                Custom Job Role Title
              </label>
              <input
                id="mock-custom-role"
                type="text"
                maxLength={120}
                value={config.customRoleTitle}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    customRoleTitle: e.target.value,
                  }))
                }
                placeholder="e.g., Cloud Security Engineer"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="mock-experience-level"
              className="block text-sm font-medium text-slate-800"
            >
              Experience Level
            </label>
            <select
              id="mock-experience-level"
              value={config.experienceLevel}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  experienceLevel: e.target.value as MockInterviewExperienceLevel,
                }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {MOCK_INTERVIEW_EXPERIENCE_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="mock-difficulty"
              className="block text-sm font-medium text-slate-800"
            >
              Difficulty Level
            </label>
            <select
              id="mock-difficulty"
              value={config.difficulty}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  difficulty: e.target.value as MockInterviewDifficulty,
                }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {MOCK_INTERVIEW_DIFFICULTIES.map((diff) => (
                <option key={diff} value={diff}>
                  {diff}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="mock-question-count"
              className="block text-sm font-medium text-slate-800"
            >
              Question Count
            </label>
            <select
              id="mock-question-count"
              value={config.questionCount}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  questionCount: Number(e.target.value) as MockInterviewQuestionCount,
                }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {MOCK_INTERVIEW_QUESTION_COUNTS.map((count) => (
                <option key={count} value={count}>
                  {count} Questions
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="mock-duration"
              className="block text-sm font-medium text-slate-800"
            >
              Session Duration
            </label>
            <select
              id="mock-duration"
              value={config.durationMinutes}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  durationMinutes: Number(e.target.value) as MockInterviewDurationMinutes,
                }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {MOCK_INTERVIEW_DURATIONS_MINUTES.map((mins) => (
                <option key={mins} value={mins}>
                  {mins} Minutes
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="mock-language"
              className="flex items-center gap-1.5 text-sm font-medium text-slate-800"
            >
              <Languages className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Interview Language</span>
            </label>
            <select
              id="mock-language"
              value={config.language}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  language: e.target.value as MockInterviewLanguage,
                }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {MOCK_INTERVIEW_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Context Grounding */}
        <div className="mt-8 border-t border-slate-200 pt-6 space-y-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Optional Context Grounding</span>
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Attach a saved Resume Analysis, Skill Gap report, or Saved Job to personalize questions around your evidenced projects and target requirements.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="mock-resume-source"
                className="block text-xs font-medium text-slate-700"
              >
                Saved Resume Analysis
              </label>
              <select
                id="mock-resume-source"
                value={config.sourceResumeAnalysisId ?? ''}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    sourceResumeAnalysisId: e.target.value || null,
                  }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="">None (Role-standard questions)</option>
                {resumes.map((r) => (
                  <option key={r.analysisId} value={r.analysisId}>
                    {r.fileName} &middot; {r.targetRole} ({r.results.overallScore}/100)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="mock-skillgap-source"
                className="block text-xs font-medium text-slate-700"
              >
                Saved Skill Gap Report
              </label>
              <select
                id="mock-skillgap-source"
                value={config.sourceSkillGapAnalysisId ?? ''}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    sourceSkillGapAnalysisId: e.target.value || null,
                  }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="">None</option>
                {skillGaps.map((g) => (
                  <option key={g.analysisId} value={g.analysisId}>
                    {g.targetRole} ({g.coverageMetrics.coveragePercentage}% coverage)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="mock-saved-job"
                className="block text-xs font-medium text-slate-700"
              >
                Saved Job Opportunity
              </label>
              <select
                id="mock-saved-job"
                value={config.sourceSavedJobId ?? ''}
                onChange={(e) => handleSavedJobChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="">None</option>
                {savedInternalJobs.map((j) => (
                  <option key={j.jobId} value={j.jobId}>
                    {j.jobTitle} — {j.companyName}
                  </option>
                ))}
                {savedExternalJobs.map((j) => (
                  <option key={j.jobId} value={j.jobId}>
                    {j.jobTitle} — {j.companyName} ({j.sourceLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="mock-company-name"
                className="block text-xs font-medium text-slate-700"
              >
                Target Company Name (Optional)
              </label>
              <input
                id="mock-company-name"
                type="text"
                maxLength={120}
                value={config.companyName}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, companyName: e.target.value }))
                }
                placeholder="e.g., Razorpay, Zoho, Infosys"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="mock-job-description"
                className="block text-xs font-medium text-slate-700"
              >
                Target Job Description Excerpt (Optional)
              </label>
              <textarea
                id="mock-job-description"
                rows={2}
                maxLength={4000}
                value={config.jobDescription}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, jobDescription: e.target.value }))
                }
                placeholder="Paste key responsibilities or tech stack expectations to calibrate questions..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {generationError && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
            <p>{generationError}</p>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-5">
          <Button type="button" variant="secondary" size="md" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={isGenerating}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>
              {isGenerating
                ? 'Generating Interview Questions...'
                : 'Generate & Start Mock Interview'}
            </span>
          </Button>
        </div>
      </div>
    </form>
  );
}
