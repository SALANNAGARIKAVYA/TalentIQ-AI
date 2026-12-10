import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckSquare,
  Info,
  Loader2,
  Play,
  ShieldAlert,
  Square,
} from 'lucide-react';
import { Button } from '../Button';
import { AssessmentConfigSchema } from '../../schemas/assessmentSchema';
import {
  ASSESSMENT_CATEGORIES,
  ASSESSMENT_DIFFICULTIES,
  ASSESSMENT_DURATIONS_MINUTES,
  ASSESSMENT_LANGUAGES,
  ASSESSMENT_MODES,
  ASSESSMENT_QUESTION_COUNTS,
  AssessmentCategory,
  AssessmentConfig,
  COMPANY_ORIENTED_PRESETS,
  COMPANY_PRACTICE_DISCLAIMER,
  COMPANY_PRESET_DETAILS,
  NEGATIVE_MARK_RATIOS,
  TARGET_ASSESSMENT_ROLES,
  TOPICS_BY_ASSESSMENT_CATEGORY,
} from '../../types';

interface AssessmentConfigFormProps {
  config: AssessmentConfig;
  isGenerating: boolean;
  generationError: string | null;
  onChange: (next: AssessmentConfig) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function AssessmentConfigForm({
  config,
  isGenerating,
  generationError,
  onChange,
  onSubmit,
  onCancel,
}: AssessmentConfigFormProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const availableTopics = TOPICS_BY_ASSESSMENT_CATEGORY[config.category];
  const presetDetail = COMPANY_PRESET_DETAILS[config.companyPreset];

  const handleCategoryChange = (nextCategory: AssessmentCategory) => {
    const nextTopicList = TOPICS_BY_ASSESSMENT_CATEGORY[nextCategory];
    const preserved = config.selectedTopics.filter((t) =>
      nextTopicList.includes(t),
    );
    const defaultTopics =
      preserved.length > 0 ? preserved : nextTopicList.slice(0, 3);
    setValidationError(null);
    onChange({
      ...config,
      category: nextCategory,
      selectedTopics: [...defaultTopics],
    });
  };

  const handleToggleTopic = (topic: string) => {
    setValidationError(null);
    const exists = config.selectedTopics.includes(topic);
    const next = exists
      ? config.selectedTopics.filter((t) => t !== topic)
      : [...config.selectedTopics, topic];
    onChange({
      ...config,
      selectedTopics: next,
    });
  };

  const handleSelectAllTopics = () => {
    setValidationError(null);
    onChange({
      ...config,
      selectedTopics: availableTopics.slice(0, 25),
    });
  };

  const handleClearTopics = () => {
    onChange({
      ...config,
      selectedTopics: [],
    });
  };

  const handleCompanyPresetChange = (preset: AssessmentConfig['companyPreset']) => {
    const info = COMPANY_PRESET_DETAILS[preset];
    if (preset === 'None') {
      onChange({
        ...config,
        companyPreset: 'None',
        customCompanyName: '',
      });
      return;
    }
    const nextCat = info.recommendedCategories[0] ?? config.category;
    const validForCat = info.defaultTopics.filter((t) =>
      TOPICS_BY_ASSESSMENT_CATEGORY[nextCat].includes(t),
    );
    onChange({
      ...config,
      companyPreset: preset,
      category: nextCat,
      selectedTopics:
        validForCat.length > 0
          ? validForCat
          : [...TOPICS_BY_ASSESSMENT_CATEGORY[nextCat].slice(0, 4)],
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = AssessmentConfigSchema.safeParse(config);
    if (!check.success) {
      setValidationError(
        check.error.issues[0]?.message ?? 'Please review your assessment settings.',
      );
      return;
    }
    setValidationError(null);
    onSubmit();
  };

  return (
    <form onSubmit={handleFormSubmit} className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-indigo-700">
              Module 04 &middot; Assessment Builder
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
              Configure Placement Assessment
            </h2>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Button>
        </div>

        {(validationError || generationError) && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs sm:text-sm text-rose-900"
          >
            <AlertCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">Configuration / Generation Issue</p>
              <p>{validationError || generationError}</p>
            </div>
          </div>
        )}

        {/* Mode & Core Taxonomy */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="assessment-category"
              className="block text-xs font-semibold text-slate-700"
            >
              Assessment Category
            </label>
            <select
              id="assessment-category"
              value={config.category}
              onChange={(e) =>
                handleCategoryChange(e.target.value as AssessmentCategory)
              }
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {ASSESSMENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="assessment-target-role"
              className="block text-xs font-semibold text-slate-700"
            >
              Target Job Role
            </label>
            <input
              id="assessment-target-role"
              list="target-assessment-roles"
              type="text"
              value={config.targetRole}
              onChange={(e) => onChange({ ...config, targetRole: e.target.value })}
              placeholder="e.g. Software Engineer / Developer"
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            <datalist id="target-assessment-roles">
              {TARGET_ASSESSMENT_ROLES.map((role) => (
                <option key={role} value={role} />
              ))}
            </datalist>
          </div>
        </div>

        {/* Topic Multi-Select */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-700">
                Select Assessment Topics ({config.selectedTopics.length} selected &middot; max 25)
              </p>
              <p className="text-xs text-slate-500">
                Questions are evenly balanced across all selected topics and checked for uniqueness.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={handleSelectAllTopics}
                className="font-medium text-indigo-700 hover:underline cursor-pointer"
              >
                Select All ({availableTopics.length})
              </button>
              <button
                type="button"
                onClick={handleClearTopics}
                className="font-medium text-slate-600 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {availableTopics.map((topic) => {
              const selected = config.selectedTopics.includes(topic);
              return (
                <button
                  key={topic}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleToggleTopic(topic)}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {selected ? (
                    <CheckSquare className="h-4 w-4 text-indigo-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{topic}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mode, Difficulty, Language, Question Count, Duration */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 border-t border-slate-200 pt-5">
          <div className="space-y-1.5">
            <label
              htmlFor="assessment-mode"
              className="block text-xs font-semibold text-slate-700"
            >
              Assessment Mode
            </label>
            <select
              id="assessment-mode"
              value={config.mode}
              onChange={(e) =>
                onChange({
                  ...config,
                  mode: e.target.value as AssessmentConfig['mode'],
                })
              }
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {ASSESSMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {m} Mode
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="assessment-difficulty"
              className="block text-xs font-semibold text-slate-700"
            >
              Difficulty Level
            </label>
            <select
              id="assessment-difficulty"
              value={config.difficulty}
              onChange={(e) =>
                onChange({
                  ...config,
                  difficulty: e.target.value as AssessmentConfig['difficulty'],
                })
              }
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {ASSESSMENT_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="assessment-language"
              className="block text-xs font-semibold text-slate-700"
            >
              Language &amp; Explanations
            </label>
            <select
              id="assessment-language"
              value={config.language}
              onChange={(e) =>
                onChange({
                  ...config,
                  language: e.target.value as AssessmentConfig['language'],
                })
              }
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {ASSESSMENT_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="assessment-question-count"
              className="block text-xs font-semibold text-slate-700"
            >
              Questions
            </label>
            <select
              id="assessment-question-count"
              value={config.questionCount}
              onChange={(e) =>
                onChange({
                  ...config,
                  questionCount: Number(e.target.value) as AssessmentConfig['questionCount'],
                })
              }
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {ASSESSMENT_QUESTION_COUNTS.map((cnt) => (
                <option key={cnt} value={cnt}>
                  {cnt} Questions
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="assessment-duration"
              className="block text-xs font-semibold text-slate-700"
            >
              Duration
            </label>
            <select
              id="assessment-duration"
              value={config.durationMinutes}
              onChange={(e) =>
                onChange({
                  ...config,
                  durationMinutes: Number(e.target.value) as AssessmentConfig['durationMinutes'],
                })
              }
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {ASSESSMENT_DURATIONS_MINUTES.map((mins) => (
                <option key={mins} value={mins}>
                  {mins} Minutes
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Practice vs Exam Summary & Negative Marking */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 border-t border-slate-200 pt-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Info className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>
                {config.mode === 'Practice'
                  ? 'Practice Mode Behavior'
                  : 'Examination Mode Behavior'}
              </span>
            </p>
            <p className="text-xs leading-relaxed text-slate-600">
              {config.mode === 'Practice'
                ? 'Allows optional hints, immediate step-by-step answer verification, formula displays, and localized explanations during the session.'
                : 'Strict timed examination: hides hints and answer keys completely until final submission. Auto-submits and locks answers when timer expires.'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="negative-marking-toggle"
                className="text-xs font-semibold text-slate-900 cursor-pointer"
              >
                Negative Marking on Incorrect Answers
              </label>
              <input
                id="negative-marking-toggle"
                type="checkbox"
                checked={config.negativeMarkingEnabled}
                onChange={(e) =>
                  onChange({
                    ...config,
                    negativeMarkingEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
              />
            </div>

            {config.negativeMarkingEnabled ? (
              <div className="flex items-center gap-3">
                <label
                  htmlFor="negative-mark-ratio"
                  className="text-xs text-slate-600 shrink-0"
                >
                  Deduction Ratio:
                </label>
                <select
                  id="negative-mark-ratio"
                  value={config.negativeMarkRatio}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      negativeMarkRatio: Number(e.target.value) as AssessmentConfig['negativeMarkRatio'],
                    })
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  {NEGATIVE_MARK_RATIOS.map((r) => (
                    <option key={r} value={r}>
                      -{r}x mark per wrong answer
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Unanswered and incorrect responses carry 0 deduction.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Company-Oriented Placement Preparation */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-indigo-700 flex items-center gap-1.5">
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>Company-Oriented Placement Preparation</span>
            </p>
            <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
              Employer Style Simulation (Optional)
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="company-preset"
              className="block text-xs font-semibold text-slate-700"
            >
              Company Track Preset
            </label>
            <select
              id="company-preset"
              value={config.companyPreset}
              onChange={(e) =>
                handleCompanyPresetChange(
                  e.target.value as AssessmentConfig['companyPreset'],
                )
              }
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {COMPANY_ORIENTED_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset === 'None'
                    ? 'None (Standard Placement Track)'
                    : `${preset} Practice Simulation`}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">{presetDetail.focusSummary}</p>
          </div>

          {config.companyPreset === 'Custom Company' && (
            <div className="space-y-1.5">
              <label
                htmlFor="custom-company-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Custom Company Name
              </label>
              <input
                id="custom-company-name"
                type="text"
                value={config.customCompanyName}
                onChange={(e) =>
                  onChange({ ...config, customCompanyName: e.target.value })
                }
                placeholder="e.g. Razorpay, Flipkart, Atlassian"
                className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="employer-pattern-jd"
            className="block text-xs font-semibold text-slate-700"
          >
            Employer-Provided Pattern or Job Description (Optional)
          </label>
          <textarea
            id="employer-pattern-jd"
            rows={3}
            value={config.employerPatternOrJd}
            onChange={(e) =>
              onChange({ ...config, employerPatternOrJd: e.target.value })
            }
            placeholder="Paste public placement pattern notes or a target job description to bias technical/aptitude question scenarios."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          <ShieldAlert className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{COMPANY_PRACTICE_DISCLAIMER}</span>
        </div>
      </section>

      {/* Submit Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="text-xs text-slate-600">
          {config.questionCount >= 50
            ? `Generating ${config.questionCount} validated questions in verified Gemini batches may take 20–45 seconds.`
            : `All ${config.questionCount} questions are deduplicated and checked for math/data consistency before launch.`}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Button type="button" variant="secondary" size="md" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="md" disabled={isGenerating}>
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Generating Assessment...</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Start {config.mode} Assessment</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
