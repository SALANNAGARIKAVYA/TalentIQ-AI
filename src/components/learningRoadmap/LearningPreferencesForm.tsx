import { RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '../Button';
import {
  DAILY_STUDY_HOUR_OPTIONS,
  LEARNING_DURATION_OPTIONS,
  LEARNING_LEVEL_OPTIONS,
  LEARNING_STYLE_OPTIONS,
  LearningPreferences,
  SkillGapAnalysisRecord,
} from '../../types';
import { cn } from '../../utils/cn';

interface LearningPreferencesFormProps {
  skillGapReports: SkillGapAnalysisRecord[];
  selectedGapId: string;
  onSelectGapId: (id: string) => void;
  preferences: LearningPreferences;
  onChangePreferences: (next: LearningPreferences) => void;
  hasMatchingSavedRoadmap: boolean;
  isGenerating: boolean;
  hasUnsavedDraft: boolean;
  onGenerate: (forceRegenerate?: boolean) => void;
}

function formatDate(record: { createdAt?: { toDate: () => Date } | null }): string {
  if (!record.createdAt) return 'Saved Evaluation';
  return record.createdAt.toDate().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function LearningPreferencesForm({
  skillGapReports,
  selectedGapId,
  onSelectGapId,
  preferences,
  onChangePreferences,
  hasMatchingSavedRoadmap,
  isGenerating,
  hasUnsavedDraft,
  onGenerate,
}: LearningPreferencesFormProps) {
  const selectedGap =
    skillGapReports.find((item) => item.analysisId === selectedGapId) ??
    skillGapReports[0] ??
    null;

  if (!selectedGap) return null;

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6"
      aria-label="Learning preferences and roadmap configuration"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1 min-w-0">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Configure Your Personalized Learning Plan
          </h3>
          <p className="text-sm text-slate-600">
            Select a saved skill gap evaluation and tailor duration, daily commitment, difficulty, and study format.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0 w-full lg:w-auto">
          <label
            htmlFor="skill-gap-source-selector"
            className="text-xs font-medium text-slate-600 sm:whitespace-nowrap"
          >
            Skill Gap Evaluation:
          </label>
          <select
            id="skill-gap-source-selector"
            value={selectedGap.analysisId}
            disabled={isGenerating}
            onChange={(e) => onSelectGapId(e.target.value)}
            className="w-full lg:w-[300px] max-w-full min-w-0 min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          >
            {skillGapReports.map((item) => (
              <option key={item.analysisId} value={item.analysisId}>
                {item.targetRole} — {item.sourceFileName} ({formatDate(item)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Selected Source Context */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600">
        <span>
          Target Role:{' '}
          <strong className="font-semibold text-slate-900">
            {selectedGap.targetRole}
          </strong>
        </span>
        <span aria-hidden="true">&middot;</span>
        <span className="font-mono tabular-nums text-slate-700">
          {selectedGap.coverageMetrics.coveragePercentage}% coverage
        </span>
        <span aria-hidden="true">&middot;</span>
        <span className="tabular-nums">
          {selectedGap.evaluation.skillEvaluations.length} evaluated skill{' '}
          {selectedGap.evaluation.skillEvaluations.length === 1 ? 'gap' : 'gaps'}
        </span>
        <span aria-hidden="true">&middot;</span>
        <span className="font-mono text-slate-700 break-all">{selectedGap.sourceFileName}</span>
      </div>

      {/* Preferences Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Duration */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">
            Learning Duration
          </span>
          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-lg bg-slate-100 p-1"
            role="group"
            aria-label="Learning duration in days"
          >
            {LEARNING_DURATION_OPTIONS.map((days) => (
              <button
                key={days}
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  onChangePreferences({ ...preferences, durationDays: days })
                }
                className={cn(
                  'py-2 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors tabular-nums cursor-pointer sm:whitespace-nowrap',
                  preferences.durationDays === days
                    ? 'bg-white text-indigo-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {days} Days
              </button>
            ))}
          </div>
        </div>

        {/* Daily Study Time */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">
            Daily Study Time Cap
          </span>
          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-lg bg-slate-100 p-1"
            role="group"
            aria-label="Daily study hours"
          >
            {DAILY_STUDY_HOUR_OPTIONS.map((hrs) => (
              <button
                key={hrs}
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  onChangePreferences({ ...preferences, dailyHours: hrs })
                }
                className={cn(
                  'py-2 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors tabular-nums cursor-pointer sm:whitespace-nowrap',
                  preferences.dailyHours === hrs
                    ? 'bg-white text-indigo-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {hrs} {hrs === 1 ? 'hr/day' : 'hrs/day'}
              </button>
            ))}
          </div>
        </div>

        {/* Learning Level */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">
            Learning Level
          </span>
          <div
            className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1"
            role="group"
            aria-label="Learning level"
          >
            {LEARNING_LEVEL_OPTIONS.map((level) => (
              <button
                key={level}
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  onChangePreferences({ ...preferences, learningLevel: level })
                }
                className={cn(
                  'py-2 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer sm:whitespace-nowrap',
                  preferences.learningLevel === level
                    ? 'bg-white text-indigo-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {level}
              </button>
            ))}
          </div>
        </div>

        {/* Learning Style */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">
            Preferred Learning Style
          </span>
          <div
            className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1"
            role="group"
            aria-label="Preferred learning style"
          >
            {LEARNING_STYLE_OPTIONS.map((style) => (
              <button
                key={style}
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  onChangePreferences({ ...preferences, learningStyle: style })
                }
                className={cn(
                  'py-2 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer sm:whitespace-nowrap',
                  preferences.learningStyle === style
                    ? 'bg-white text-indigo-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {style}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-xs text-slate-600 leading-relaxed max-w-xl">
          {hasMatchingSavedRoadmap
            ? 'A saved roadmap already matches this evaluation and preference set. Load it directly or generate a fresh variation.'
            : `Generates a ${preferences.durationDays}-day ${preferences.learningStyle.toLowerCase()} plan capped at ${preferences.dailyHours} hour(s)/day (${preferences.durationDays > 15 ? 'batched for reliability' : 'single-pass'}).`}
        </p>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {hasMatchingSavedRoadmap && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={isGenerating || hasUnsavedDraft}
              onClick={() => onGenerate(true)}
            >
              <RefreshCw
                className={`h-4 w-4 ${isGenerating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Regenerate New Plan</span>
            </Button>
          )}

          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={isGenerating}
            onClick={() => onGenerate(false)}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {isGenerating
                ? 'Generating Roadmap...'
                : hasMatchingSavedRoadmap
                  ? 'Load Saved Roadmap'
                  : 'Generate My Roadmap'}
            </span>
          </Button>
        </div>
      </div>
    </section>
  );
}
