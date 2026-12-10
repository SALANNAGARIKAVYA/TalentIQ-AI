import {
  AlertTriangle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Download,
  FolderGit2,
  Info,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react';
import { Button } from '../Button';
import { ResumeAnalysisResult } from '../../types';
import { ScoreCircularGauge } from './ScoreCircularGauge';
import { ScoreBreakdownChart } from './ScoreBreakdownChart';

interface AnalysisReportViewProps {
  fileName: string;
  targetRole: string;
  analysis: ResumeAnalysisResult;
  createdAtLabel?: string;
  saveWarning?: string | null;
  onAnalyzeAnother: () => void;
  onDownloadPdf?: () => void;
}

function SkillTokenList({
  items,
  emptyLabel,
  tone = 'neutral',
}: {
  items: string[];
  emptyLabel: string;
  tone?: 'neutral' | 'match' | 'missing' | 'soft';
}) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-500">{emptyLabel}</p>;
  }

  const toneClass =
    tone === 'match'
      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
      : tone === 'missing'
        ? 'border-amber-200 bg-amber-50/70 text-amber-950'
        : tone === 'soft'
          ? 'border-violet-200 bg-violet-50/60 text-violet-950'
          : 'border-slate-200 bg-slate-50 text-slate-800';

  return (
    <div className="flex flex-wrap gap-2">
      {items.map((skill) => (
        <span
          key={skill}
          className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium ${toneClass}`}
        >
          {skill}
        </span>
      ))}
    </div>
  );
}

export function AnalysisReportView({
  fileName,
  targetRole,
  analysis,
  createdAtLabel,
  saveWarning,
  onAnalyzeAnother,
  onDownloadPdf,
}: AnalysisReportViewProps) {
  return (
    <div className="space-y-6">
      {/* Report Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-indigo-700">Resume Analysis Report</span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono text-slate-700">{fileName}</span>
              {createdAtLabel && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span>{createdAtLabel}</span>
                </>
              )}
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-bold text-slate-900">
              Target Role: {targetRole}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onDownloadPdf && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={onDownloadPdf}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download PDF Report</span>
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={onAnalyzeAnother}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Analyze Another Resume</span>
            </Button>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-lg border border-indigo-200 bg-indigo-50/60 p-4 text-xs sm:text-sm text-indigo-950 leading-relaxed">
          <Info className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p>{analysis.rubricNote}</p>
        </div>

        {saveWarning && (
          <div className="mt-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 leading-relaxed">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{saveWarning}</p>
          </div>
        )}
      </section>

      {/* Score Overview & Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-6 sm:p-7 flex items-center justify-center">
          <ScoreCircularGauge score={analysis.overallScore} />
        </section>

        <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col justify-center space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Advisory Score Breakdown
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Weighted rubric across role fit, document structure, and practical execution depth.
            </p>
          </div>

          <ScoreBreakdownChart
            roleRelevanceScore={analysis.roleRelevanceScore}
            resumeStructureScore={analysis.resumeStructureScore}
            projectExperienceScore={analysis.projectExperienceScore}
          />
        </section>
      </div>

      {/* Role Compatibility & Skill Gap */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Target className="h-5 w-5 text-indigo-700" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Role Compatibility &amp; Skill Inventory
            </h3>
          </div>
          <span className="font-mono tabular-nums text-sm font-medium text-indigo-700">
            Role Relevance: {analysis.roleRelevanceScore}/100
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2.5">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Matching Skills for {targetRole}
            </h4>
            <SkillTokenList
              items={analysis.matchingSkills}
              emptyLabel="No direct role-specific skill matches highlighted."
              tone="match"
            />
          </div>

          <div className="space-y-2.5">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Missing or Unverified Skills
            </h4>
            <SkillTokenList
              items={analysis.missingSkills}
              emptyLabel="No critical skill gaps flagged for this role."
              tone="missing"
            />
          </div>
        </div>

        <div className="pt-5 border-t border-slate-100 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2.5">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Extracted Technical Skills
            </h4>
            <SkillTokenList
              items={analysis.technicalSkills}
              emptyLabel="No explicit technical skills detected."
              tone="neutral"
            />
          </div>

          <div className="space-y-2.5">
            <h4 className="font-display text-sm font-semibold text-slate-900">
              Extracted Soft Skills
            </h4>
            <SkillTokenList
              items={analysis.softSkills}
              emptyLabel="No explicit soft skills detected."
              tone="soft"
            />
          </div>
        </div>
      </section>

      {/* Strengths & Weaknesses */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Resume Strengths
            </h3>
          </div>
          {analysis.strengths.length > 0 ? (
            <ul className="space-y-3 text-sm text-slate-700 leading-relaxed">
              {analysis.strengths.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0 mt-2" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No strengths recorded.</p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2">
            <XCircle className="h-5 w-5 text-amber-700" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Areas to Strengthen
            </h3>
          </div>
          {analysis.weaknesses.length > 0 ? (
            <ul className="space-y-3 text-sm text-slate-700 leading-relaxed">
              {analysis.weaknesses.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-600 shrink-0 mt-2" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No major weaknesses identified.</p>
          )}
        </section>
      </div>

      {/* Education, Projects & Work Experience */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Education Summary
            </h3>
          </div>
          <p className="text-sm leading-relaxed text-slate-700">
            {analysis.educationSummary}
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Project Experience
            </h3>
          </div>
          {analysis.projectExperience.length > 0 ? (
            <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
              {analysis.projectExperience.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 shrink-0 mt-2" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">
              No project entries detected in this resume.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Work Experience
            </h3>
          </div>
          {analysis.workExperience.length > 0 ? (
            <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
              {analysis.workExperience.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-600 shrink-0 mt-2" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">
              No formal work experience entries detected in this resume.
            </p>
          )}
        </section>
      </div>

      {/* Prioritized Recommendations */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Prioritized Improvement Recommendations
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Ordered by potential impact on target role readiness.
          </p>
        </div>

        {analysis.recommendations.length > 0 ? (
          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {analysis.recommendations.map((rec, index) => {
              const priorityColor =
                rec.priority === 'High'
                  ? 'text-red-700'
                  : rec.priority === 'Medium'
                    ? 'text-indigo-700'
                    : 'text-slate-600';

              return (
                <div key={`${rec.title}-${index}`} className="py-4 first:pt-4 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono tabular-nums text-slate-500">
                      0{index + 1}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span className={`font-semibold ${priorityColor}`}>
                      {rec.priority} Priority
                    </span>
                  </div>
                  <h4 className="mt-1.5 font-display text-base font-semibold text-slate-900">
                    {rec.title}
                  </h4>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    {rec.detail}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No additional improvement recommendations generated.
          </p>
        )}

        <div className="pt-4 border-t border-slate-200 flex justify-end">
          <Button type="button" variant="secondary" size="md" onClick={onAnalyzeAnother}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Analyze Another Resume</span>
          </Button>
        </div>
      </section>
    </div>
  );
}
