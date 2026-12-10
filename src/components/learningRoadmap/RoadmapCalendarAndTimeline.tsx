import { CheckCircle2 } from 'lucide-react';
import { LearningRoadmapData } from '../../types';
import { ComputedRoadmapProgress } from '../../utils/roadmapProgress';
import { cn } from '../../utils/cn';

interface RoadmapCalendarAndTimelineProps {
  roadmap: LearningRoadmapData;
  progress: ComputedRoadmapProgress;
  selectedMilestoneFilter: string;
  onSelectMilestoneFilter: (milestoneId: string) => void;
  onJumpToDay: (dayNumber: number) => void;
}

export function RoadmapCalendarAndTimeline({
  roadmap,
  progress,
  selectedMilestoneFilter,
  onSelectMilestoneFilter,
  onJumpToDay,
}: RoadmapCalendarAndTimelineProps) {
  return (
    <div className="space-y-6">
      {/* Weekly / Phase Milestones Timeline */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Milestone Timeline
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Structured checkpoints organized across your {roadmap.totalDays}-day schedule. Click a milestone to filter daily tasks.
            </p>
          </div>
          {selectedMilestoneFilter !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectMilestoneFilter('all')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer self-start sm:self-center"
            >
              Show All Milestones
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {roadmap.milestones.map((milestone) => {
            const mProg = progress.milestoneProgress.find(
              (m) => m.milestoneId === milestone.milestoneId,
            );
            const isSelected = selectedMilestoneFilter === milestone.milestoneId;
            const isCompleted = Boolean(mProg?.isCompleted);
            const percentage = mProg?.percentage ?? 0;

            return (
              <button
                key={milestone.milestoneId}
                type="button"
                onClick={() =>
                  onSelectMilestoneFilter(
                    isSelected ? 'all' : milestone.milestoneId,
                  )
                }
                className={cn(
                  'text-left rounded-xl border p-5 transition-colors cursor-pointer space-y-3',
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/40'
                    : isCompleted
                      ? 'border-emerald-200 bg-emerald-50/30 hover:border-emerald-300'
                      : 'border-slate-200 bg-white hover:border-indigo-300',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-indigo-700">
                      {milestone.phaseLabel}
                    </p>
                    <h4 className="mt-0.5 font-display text-base font-semibold text-slate-900">
                      {milestone.title}
                    </h4>
                  </div>

                  <span
                    className={cn(
                      'inline-flex items-center gap-1 text-xs font-mono tabular-nums shrink-0',
                      isCompleted ? 'text-emerald-700 font-semibold' : 'text-slate-600',
                    )}
                  >
                    {isCompleted && (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {mProg?.completedCount ?? 0}/{mProg?.totalCount ?? 0} days
                    </span>
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {milestone.goal}
                </p>

                <div className="text-xs text-slate-500">
                  Focus:{' '}
                  <span className="text-slate-700 font-medium">
                    {milestone.focusSkills.join(' · ')}
                  </span>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-200',
                        isCompleted ? 'bg-emerald-600' : 'bg-indigo-700',
                      )}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Checkpoint: {milestone.milestoneCheck}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Learning Calendar */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Learning Calendar
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Select any day tile to jump directly to that day&apos;s concepts and assignment.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
              <span>Completed</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-indigo-700" />
              <span>Current Day</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs border border-slate-300 bg-white" />
              <span>Upcoming</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
          {roadmap.days.map((day) => {
            const isCompleted = progress.completedTaskSet.has(day.taskId);
            const isCurrent =
              !isCompleted && day.dayNumber === progress.currentLearningDay;

            return (
              <button
                key={day.taskId}
                type="button"
                onClick={() => onJumpToDay(day.dayNumber)}
                className={cn(
                  'rounded-lg border p-2.5 text-left transition-colors cursor-pointer min-h-[72px] flex flex-col justify-between',
                  isCompleted
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950 hover:border-emerald-400'
                    : isCurrent
                      ? 'border-indigo-700 bg-indigo-50 text-indigo-950 ring-1 ring-indigo-700/30'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    D{String(day.dayNumber).padStart(2, '0')}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {day.estimatedDurationLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] font-medium leading-tight line-clamp-2">
                  {day.targetSkill}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
