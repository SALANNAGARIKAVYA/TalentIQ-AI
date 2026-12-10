import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Hammer,
  Search,
  Target,
} from 'lucide-react';
import { LearningRoadmapData } from '../../types';
import { ComputedRoadmapProgress } from '../../utils/roadmapProgress';
import { cn } from '../../utils/cn';

type TaskStatusFilter = 'all' | 'remaining' | 'completed';
type PriorityFilter = 'all' | 'High' | 'Medium' | 'Low';

interface RoadmapDailyTasksProps {
  roadmap: LearningRoadmapData;
  progress: ComputedRoadmapProgress;
  selectedMilestoneFilter: string;
  expandedDays: Record<number, boolean>;
  onToggleExpandDay: (dayNumber: number) => void;
  onToggleTaskComplete: (taskId: string) => void;
}

export function RoadmapDailyTasks({
  roadmap,
  progress,
  selectedMilestoneFilter,
  expandedDays,
  onToggleExpandDay,
  onToggleTaskComplete,
}: RoadmapDailyTasksProps) {
  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const milestoneTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of roadmap.milestones) {
      map.set(m.milestoneId, m.phaseLabel);
    }
    return map;
  }, [roadmap.milestones]);

  const filteredDays = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return roadmap.days.filter((day) => {
      if (
        selectedMilestoneFilter !== 'all' &&
        day.milestoneId !== selectedMilestoneFilter
      ) {
        return false;
      }

      const isDone = progress.completedTaskSet.has(day.taskId);
      if (statusFilter === 'completed' && !isDone) return false;
      if (statusFilter === 'remaining' && isDone) return false;

      if (priorityFilter !== 'all' && day.priority !== priorityFilter) {
        return false;
      }

      if (q) {
        const matchesTopic = day.learningTopic.toLowerCase().includes(q);
        const matchesSkill = day.targetSkill.toLowerCase().includes(q);
        const matchesAssign = day.practicalAssignment.toLowerCase().includes(q);
        if (!matchesTopic && !matchesSkill && !matchesAssign) return false;
      }

      return true;
    });
  }, [
    roadmap.days,
    selectedMilestoneFilter,
    statusFilter,
    priorityFilter,
    searchTerm,
    progress.completedTaskSet,
  ]);

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5"
      aria-label="Daily learning tasks"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Daily Learning Schedule
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Check off daily tasks as you finish them. Progress saves automatically to Cloud Firestore.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
          Showing {filteredDays.length} of {roadmap.days.length} days
        </span>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 max-w-full"
            role="group"
            aria-label="Filter tasks by completion status"
          >
            {(
              [
                { id: 'all', label: 'All Days' },
                { id: 'remaining', label: 'Remaining' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded-md transition-colors sm:whitespace-nowrap cursor-pointer',
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 max-w-full"
            role="group"
            aria-label="Filter tasks by skill priority"
          >
            {(['all', 'High', 'Medium', 'Low'] as const).map((prio) => (
              <button
                key={prio}
                type="button"
                onClick={() => setPriorityFilter(prio)}
                className={cn(
                  'px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors sm:whitespace-nowrap cursor-pointer',
                  priorityFilter === prio
                    ? 'bg-white text-indigo-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {prio === 'all' ? 'All Priorities' : prio}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-64">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search topic or skill..."
            aria-label="Search daily tasks by topic or skill"
            className="w-full min-h-10 rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>
      </div>

      {/* Expandable Daily Task List */}
      {filteredDays.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-slate-800">
            No learning days match your current filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setPriorityFilter('all');
              setSearchTerm('');
            }}
            className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
          >
            Reset daily task filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 overflow-hidden">
          {filteredDays.map((day) => {
            const isCompleted = progress.completedTaskSet.has(day.taskId);
            const isCurrent =
              !isCompleted && day.dayNumber === progress.currentLearningDay;
            const isExpanded = Boolean(expandedDays[day.dayNumber]);
            const phaseLabel =
              milestoneTitleById.get(day.milestoneId) ?? 'Learning Phase';

            const priorityTextClass =
              day.priority === 'High'
                ? 'text-red-700 font-semibold'
                : day.priority === 'Medium'
                  ? 'text-indigo-700 font-semibold'
                  : 'text-slate-600 font-medium';

            return (
              <article
                key={day.taskId}
                id={`roadmap-day-${day.dayNumber}`}
                className={cn(
                  'transition-colors',
                  isCompleted
                    ? 'bg-emerald-50/25'
                    : isCurrent
                      ? 'bg-indigo-50/35'
                      : 'bg-white',
                )}
              >
                <div className="p-4 sm:p-5 flex items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isCompleted}
                      aria-label={`Mark Day ${day.dayNumber} (${day.learningTopic}) as ${
                        isCompleted ? 'incomplete' : 'completed'
                      }`}
                      onClick={() => onToggleTaskComplete(day.taskId)}
                      className={cn(
                        'mt-0.5 sm:mt-0 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600',
                        isCompleted
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-slate-300 bg-white text-transparent hover:border-indigo-600',
                      )}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          Day {String(day.dayNumber).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{phaseLabel}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span className={priorityTextClass}>
                          {day.priority} Priority
                        </span>
                        {isCurrent && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span className="font-semibold text-indigo-700">
                              Active Next Day
                            </span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleExpandDay(day.dayNumber)}
                        className="text-left block w-full cursor-pointer group"
                      >
                        <h4
                          className={cn(
                            'font-display text-sm sm:text-base font-semibold transition-colors',
                            isCompleted
                              ? 'text-slate-600 line-through decoration-slate-400'
                              : 'text-slate-900 group-hover:text-indigo-700',
                          )}
                        >
                          {day.learningTopic}
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Target Skill:{' '}
                          <span className="font-medium text-slate-800">
                            {day.targetSkill}
                          </span>
                        </p>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="hidden sm:inline-flex items-center gap-1 font-mono text-xs tabular-nums text-slate-600">
                      <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>{day.estimatedDurationLabel}</span>
                    </span>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => onToggleExpandDay(day.dayNumber)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-indigo-300 hover:text-indigo-800 cursor-pointer whitespace-nowrap"
                    >
                      <span>{isExpanded ? 'Hide Details' : 'Study Plan'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-200/80 bg-slate-50/70 space-y-4">
                    <div className="sm:hidden flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-600">
                      <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>Estimated Study Time: {day.estimatedDurationLabel}</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                          <Target className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                          <span>Learning Objectives</span>
                        </div>
                        <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700">
                          {day.learningObjectives.map((obj) => (
                            <li key={obj} className="flex items-start gap-2">
                              <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 shrink-0 mt-1.5" />
                              <span>{obj}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                          <BookOpen className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                          <span>Study Concepts</span>
                        </div>
                        <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700">
                          {day.studyConcepts.map((concept) => (
                            <li key={concept} className="flex items-start gap-2">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-400 shrink-0 mt-1.5" />
                              <span>{concept}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                        <Hammer className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                        <span>Practical Assignment</span>
                      </div>
                      <p className="text-xs sm:text-sm leading-relaxed text-slate-700">
                        {day.practicalAssignment}
                      </p>
                      <p className="text-xs text-slate-600 pt-1">
                        <strong className="font-semibold text-slate-900">
                          Expected Outcome:{' '}
                        </strong>
                        {day.expectedOutcome}
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                      <p className="text-xs font-semibold text-slate-900">
                        Recommended Learning Resources
                      </p>
                      <ul className="space-y-2">
                        {day.recommendedResources.map((resItem, rIdx) => (
                          <li
                            key={`${resItem.label}-${rIdx}`}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs border-b last:border-b-0 border-slate-100 pb-2 last:pb-0"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-slate-900">
                                {resItem.label}
                              </span>{' '}
                              <span className="text-slate-500">
                                ({resItem.resourceType})
                              </span>
                              <p className="text-slate-600 font-mono text-[11px] mt-0.5 break-words">
                                Search suggestion: &ldquo;{resItem.searchQuery}&rdquo;
                              </p>
                            </div>
                            {resItem.verifiedUrl && (
                              <a
                                href={resItem.verifiedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 whitespace-nowrap shrink-0"
                              >
                                <span>Official Docs</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
