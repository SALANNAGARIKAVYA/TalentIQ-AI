import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Globe,
  MapPin,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { Button } from '../Button';
import { formatCompensationSummary } from '../recruiter/JobPreviewCard';
import {
  AiMatchExplanation,
  DeterministicJobMatchResult,
  ExternalTrackedApplicationRecord,
  JobApplicationRecord,
  JobMatchAnalysisRecord,
  JobPostingRecord,
  MATCH_ADVISORY_DISCLAIMER,
  ResumeAnalysisRecord,
} from '../../types';
import { ROUTES } from '../../utils/routes';
import { MatchScoreChart } from './MatchScoreChart';

export type MatchCandidateOrigin = 'internal' | 'external' | 'campus';

interface MatchDetailPanelProps {
  job: JobPostingRecord;
  resume: ResumeAnalysisRecord;
  deterministic: DeterministicJobMatchResult;
  explanation: AiMatchExplanation | null;
  savedMatchRecord: JobMatchAnalysisRecord | null;
  isSavedBookmark: boolean;
  isTogglingBookmark: boolean;
  isGeneratingExplanation: boolean;
  isSavingAnalysis: boolean;
  existingApplication?: JobApplicationRecord | null;
  existingExternalApp?: ExternalTrackedApplicationRecord | null;
  jobOrigin?: MatchCandidateOrigin;
  sourceLabel?: string;
  attributionText?: string;
  postedAtMs?: number | null;
  deadlineMs?: number | null;
  externalApplicationUrl?: string | null;
  campusRegistrationUrl?: string | null;
  canBookmark?: boolean;
  aiError: { title: string; message: string } | null;
  saveError: { title: string; message: string } | null;
  saveNotice: string | null;
  onToggleBookmark: () => void;
  onGenerateExplanation: () => void;
  onSaveMatchAnalysis: () => void;
  onApplyDirectly?: () => void;
  onOpenExternalTracker?: () => void;
}

function getBandAccentClasses(score: number): string {
  if (score >= 85) return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  if (score >= 70) return 'border-indigo-300 bg-indigo-50 text-indigo-900';
  if (score >= 50) return 'border-amber-300 bg-amber-50 text-amber-950';
  return 'border-slate-300 bg-slate-100 text-slate-900';
}

function formatDateMs(ms: number | null | undefined): string | null {
  if (!ms || !Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function MatchDetailPanel({
  job,
  resume,
  deterministic,
  explanation,
  savedMatchRecord,
  isSavedBookmark,
  isTogglingBookmark,
  isGeneratingExplanation,
  isSavingAnalysis,
  existingApplication,
  existingExternalApp,
  jobOrigin = 'internal',
  sourceLabel = 'TalentIQ Recruiter',
  attributionText,
  postedAtMs,
  deadlineMs,
  externalApplicationUrl,
  campusRegistrationUrl,
  canBookmark = true,
  aiError,
  saveError,
  saveNotice,
  onToggleBookmark,
  onGenerateExplanation,
  onSaveMatchAnalysis,
  onApplyDirectly,
  onOpenExternalTracker,
}: MatchDetailPanelProps) {
  const effectiveDeadlineMs =
    job.applicationDeadline?.toMillis() ?? deadlineMs ?? null;
  const deadlineLabel = formatDateMs(effectiveDeadlineMs) ?? 'Open / Rolling';
  const postedLabel = formatDateMs(
    postedAtMs ?? (job.publishedAt ?? job.createdAt)?.toMillis() ?? null,
  );

  const detailRoute =
    jobOrigin === 'external'
      ? ROUTES.studentExternalJobDetailPath(job.jobId)
      : jobOrigin === 'campus'
        ? ROUTES.STUDENT_JOB_MATCHING
        : ROUTES.studentJobDetailPath(job.jobId);

  const detailLabel =
    jobOrigin === 'external'
      ? 'Full Job Details'
      : jobOrigin === 'campus'
        ? 'View Campus Portal'
        : 'Full Job Details';

  return (
    <section
      aria-label={`Detailed match evaluation for ${job.title}`}
      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
    >
      {/* Header */}
      <div className="border-b border-slate-200 bg-slate-50/70 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-indigo-700">
                {sourceLabel} &middot; {job.employmentType}
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${getBandAccentClasses(
                  deterministic.overallScore,
                )}`}
              >
                {deterministic.compatibilityBand}
              </span>
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 break-words">
              {job.title}
            </h3>
            <p className="text-sm text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                <Building2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>{job.companyName}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                <MapPin className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>
                  {job.location} ({job.workplaceType})
                </span>
              </span>
              {postedLabel && (
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <Globe className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span className="tabular-nums">Posted: {postedLabel}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-slate-600">
                <Calendar className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span className="tabular-nums">Deadline: {deadlineLabel}</span>
              </span>
            </p>
            {attributionText && (
              <p className="text-xs text-slate-500">{attributionText}</p>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-center">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Match Score
              </p>
              <p className="font-display text-2xl font-bold tabular-nums text-indigo-700">
                {deterministic.overallScore}
                <span className="text-sm font-normal text-slate-500">/100</span>
              </p>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onGenerateExplanation}
            disabled={isGeneratingExplanation}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {isGeneratingExplanation
                ? 'Generating AI Explanation...'
                : explanation
                  ? 'AI Match Explanation Ready'
                  : 'Generate AI Match Explanation'}
            </span>
          </Button>

          {explanation && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onSaveMatchAnalysis}
              disabled={isSavingAnalysis || Boolean(savedMatchRecord)}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>
                {isSavingAnalysis
                  ? 'Saving...'
                  : savedMatchRecord
                    ? 'Saved in Match History'
                    : 'Save Match Analysis'}
              </span>
            </Button>
          )}

          {canBookmark && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onToggleBookmark}
              disabled={isTogglingBookmark}
            >
              {isSavedBookmark ? (
                <BookmarkCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isSavedBookmark ? 'Saved Job' : 'Save Job'}</span>
            </Button>
          )}

          <Link
            to={detailRoute}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{detailLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>

          {jobOrigin === 'internal' &&
            (existingApplication ? (
              <Link
                to={ROUTES.STUDENT_MY_APPLICATIONS}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Applied ({existingApplication.status})</span>
              </Link>
            ) : (
              onApplyDirectly && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onApplyDirectly}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Easy Apply</span>
                </Button>
              )
            ))}

          {jobOrigin === 'external' && (
            <>
              {externalApplicationUrl && (
                <a
                  href={externalApplicationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-700 bg-indigo-700 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-800 transition-colors"
                >
                  <span>Apply on Official Site</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              {onOpenExternalTracker && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onOpenExternalTracker}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {existingExternalApp
                      ? `Tracked (${existingExternalApp.status})`
                      : 'Track Application'}
                  </span>
                </Button>
              )}
            </>
          )}

          {jobOrigin === 'campus' &&
            (campusRegistrationUrl ? (
              <a
                href={campusRegistrationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-700 bg-indigo-700 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-800 transition-colors"
              >
                <span>Register for Campus Drive</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : (
              <Link
                to={ROUTES.STUDENT_JOB_MATCHING}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apply via Campus Portal</span>
              </Link>
            ))}
        </div>
      </div>

      {/* Body */}
      <div className="p-5 sm:p-6 space-y-6">
        {/* Mandatory Eligibility Gate Banner */}
        {deterministic.meetsMandatoryRequirements ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 flex items-start gap-2.5">
            <CheckCircle2
              className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Mandatory Requirements Check Passed
              </p>
              <p className="mt-0.5 text-emerald-900">
                Your analyzed resume ({resume.fileName}) meets all listed mandatory skills, education, graduation batch, and minimum experience requirements for this posting.
              </p>
            </div>
          </div>
        ) : (
          <div
            role="region"
            aria-label="Mandatory eligibility concerns"
            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs text-amber-950 space-y-1.5"
          >
            <p className="font-semibold flex items-center gap-2 text-amber-950">
              <AlertTriangle
                className="h-4 w-4 text-amber-700 shrink-0"
                aria-hidden="true"
              />
              <span>
                Mandatory Eligibility &amp; Requirement Concerns (
                {deterministic.eligibilityConcerns.length})
              </span>
            </p>
            <ul className="list-disc pl-5 space-y-1 text-amber-900">
              {deterministic.eligibilityConcerns.map((concern) => (
                <li key={concern}>{concern}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Role Metadata Summary */}
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-slate-500">Analyzed Resume Used</dt>
            <dd className="mt-1 font-medium text-slate-900 truncate">
              {resume.fileName} ({resume.targetRole})
            </dd>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-slate-500">Experience &amp; Education</dt>
            <dd className="mt-1 font-medium text-slate-900 tabular-nums">
              {job.experienceMin === 0 && job.experienceMax === 0
                ? 'Entry-level (0 yrs)'
                : `${job.experienceMin}–${job.experienceMax} yrs`}{' '}
              &middot; {job.education}
            </dd>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-slate-500">Disclosed Compensation</dt>
            <dd className="mt-1 font-medium text-slate-900 tabular-nums">
              {job.salaryVisible
                ? formatCompensationSummary({
                    salaryMin: job.salaryMin,
                    salaryMax: job.salaryMax,
                    stipend: job.stipend,
                    currency: job.currency,
                    salaryFrequency: job.salaryFrequency,
                  })
                : 'Undisclosed by employer'}
            </dd>
          </div>
        </dl>

        {/* Weighted Criteria Breakdown */}
        <section className="space-y-3 border-t border-slate-200 pt-5">
          <h4 className="font-display text-sm font-semibold text-slate-900">
            Deterministic Score Breakdown (Algorithm v{deterministic.algorithmVersion})
          </h4>
          <MatchScoreChart
            criteria={deterministic.criteria}
            overallScore={deterministic.overallScore}
            evidenceCoverage={deterministic.evidenceCoverage}
          />
        </section>

        {/* Evidenced vs Missing / Unverified Skills */}
        <section className="space-y-3 border-t border-slate-200 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Skills Comparison &amp; Upskilling Links
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={ROUTES.STUDENT_SKILL_GAP}
                state={{
                  preselectedResumeAnalysisId: resume.analysisId,
                  targetJobTitle: job.title,
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors"
              >
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Improve My Skills</span>
              </Link>
              <Link
                to={ROUTES.STUDENT_LEARNING_ROADMAP}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <span>Learning Roadmap</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
              <p className="font-semibold text-emerald-900">
                Evidenced Matching Skills (
                {deterministic.matchedRequiredSkills.length +
                  deterministic.matchedPreferredSkills.length}
                )
              </p>
              {deterministic.matchedRequiredSkills.length +
                deterministic.matchedPreferredSkills.length ===
              0 ? (
                <p className="text-slate-600">
                  No direct technical skill overlaps detected in this resume report.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {deterministic.matchedRequiredSkills.map((skill) => (
                    <span
                      key={`req-${skill}`}
                      className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-900"
                    >
                      {skill} (Required)
                    </span>
                  ))}
                  {deterministic.matchedPreferredSkills.map((skill) => (
                    <span
                      key={`pref-${skill}`}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-indigo-900"
                    >
                      {skill} (Preferred)
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
              <p className="font-semibold text-slate-900">
                Missing / Unverified Skills (
                {deterministic.missingRequiredSkills.length +
                  deterministic.missingPreferredSkills.length}
                )
              </p>
              {deterministic.missingRequiredSkills.length +
                deterministic.missingPreferredSkills.length ===
              0 ? (
                <p className="text-emerald-800">
                  All listed technical skills are evidenced in your analyzed resume.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {deterministic.missingRequiredSkills.map((skill) => (
                    <span
                      key={`miss-req-${skill}`}
                      className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-medium text-amber-950"
                    >
                      {skill} (Required)
                    </span>
                  ))}
                  {deterministic.missingPreferredSkills.map((skill) => (
                    <span
                      key={`miss-pref-${skill}`}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-slate-700"
                    >
                      {skill} (Preferred)
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Feedback Alerts */}
        {saveNotice && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900"
          >
            {saveNotice}
          </div>
        )}

        {aiError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5"
          >
            <AlertCircle
              className="h-4 w-4 text-rose-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-rose-950">{aiError.title}</p>
              <p className="mt-0.5">{aiError.message}</p>
            </div>
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5"
          >
            <AlertCircle
              className="h-4 w-4 text-amber-800 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">{saveError.title}</p>
              <p className="mt-0.5">{saveError.message}</p>
            </div>
          </div>
        )}

        {/* Gemini AI Explanation Panel */}
        <section className="space-y-4 border-t border-slate-200 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Gemini AI Match Explanation &amp; Preparation Insights</span>
            </h4>
          </div>

          {isGeneratingExplanation ? (
            <div
              aria-label="Generating Gemini AI match explanation"
              className="rounded-lg border border-slate-200 bg-slate-50 p-5 space-y-3 animate-pulse"
            >
              <div className="h-4 w-3/4 rounded bg-slate-200" />
              <div className="h-4 w-5/6 rounded bg-slate-200" />
              <div className="h-20 w-full rounded bg-slate-200" />
            </div>
          ) : explanation ? (
            <div className="space-y-4 rounded-lg border border-indigo-200 bg-indigo-50/30 p-4 sm:p-5 text-sm">
              <p className="text-slate-800 leading-relaxed">
                {explanation.overallSummary}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    Why This Role Fits
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {explanation.recommendationReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    Relevant Resume Projects &amp; Experience
                  </p>
                  {explanation.relevantProjectExperience.length > 0 ? (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {explanation.relevantProjectExperience.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-600">
                      No direct project entries listed in this resume report.
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    Suggested Resume Improvements
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {explanation.suggestedResumeImprovements.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    Recommended Learning Priorities &amp; Prep
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {explanation.recommendedLearningPriorities.map((topic) => (
                      <li key={topic}>Priority: {topic}</li>
                    ))}
                    {explanation.practicalPreparationActivities.map((act) => (
                      <li key={act}>{act}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                Generate a structured Gemini AI explanation summarizing resume fit, project relevance, and preparation priorities without modifying your deterministic score.
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onGenerateExplanation}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Generate Explanation</span>
              </Button>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex items-start gap-2.5">
            <ShieldAlert
              className="h-4 w-4 text-slate-500 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p>{explanation?.advisoryDisclaimer ?? MATCH_ADVISORY_DISCLAIMER}</p>
          </div>
        </section>
      </div>
    </section>
  );
}
