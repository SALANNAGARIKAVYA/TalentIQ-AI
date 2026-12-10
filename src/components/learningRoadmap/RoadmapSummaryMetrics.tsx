import { ArrowRight, Info } from 'lucide-react';
import { Button } from '../Button';
import { LearningRoadmapData } from '../../types';
import { ComputedRoadmapProgress } from '../../utils/roadmapProgress';

interface RoadmapSummaryMetricsProps {
  roadmap: LearningRoadmapData;
  progress: ComputedRoadmapProgress;
  isSavingProgress: boolean;
  onContinueLearning: () => void;
}

export function RoadmapSummaryMetrics({
  roadmap,
  progress,
  isSavingProgress,
  onContinueLearning,
}: RoadmapSummaryMetricsProps) {
  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <section
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Learning roadmap progress summary"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Overall Progress</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-indigo-700">
            {progress.overallProgressPercentage}%
          </p>
          <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-700 transition-all duration-200"
              style={{ width: `${progress.overallProgressPercentage}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Completed vs. Remaining Tasks
          </p>
          <div className="mt-2 flex items-baseline gap-2 font-display text-3xl font-bold tabular-nums">
            <span className="text-emerald-700">
              {progress.completedTasksCount}
            </span>
            <span className="text-base font-normal text-slate-400">/</span>
            <span className="text-slate-900">
              {progress.remainingTasksCount}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {progress.completedTasksCount} of {progress.totalTasksCount} daily
            tasks &middot; {progress.completedCapstoneCount}/
            {progress.totalCapstoneCount} capstone items
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Current Learning Day
            </p>
            <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
              Day {progress.currentLearningDay}
              <span className="text-sm font-normal text-slate-500">
                {' '}
                / {roadmap.totalDays}
              </span>
            </p>
          </div>
          <div className="mt-3">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onContinueLearning}
              className="w-full"
            >
              <span>Continue Learning</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Skill Learning Activities
          </p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
            {progress.completedSkillsCount}
            <span className="text-sm font-normal text-slate-500">
              {' '}
              / {progress.skillActivities.length}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {isSavingProgress
              ? 'Syncing progress to Firestore...'
              : `${roadmap.totalEstimatedHours}h scheduled total (incl. capstone)`}
          </p>
        </div>
      </section>

      {/* Summary & Advisory Disclaimer + Skill Activity Breakdown */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
        <div className="space-y-2">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Curriculum Overview &amp; Skill Practice Coverage
          </h3>
          <p className="text-sm leading-relaxed text-slate-700">
            {roadmap.summary}
          </p>
        </div>

        {progress.skillActivities.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            {progress.skillActivities.map((skill) => (
              <div
                key={skill.skillName}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-900 truncate">
                    {skill.skillName}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 shrink-0">
                    {skill.completedTasks}/{skill.totalTasks} days
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-700 transition-all duration-200"
                    style={{ width: `${skill.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5 text-xs text-indigo-950 leading-relaxed">
          <Info className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p>{roadmap.advisoryDisclaimer}</p>
        </div>
      </section>
    </div>
  );
}
