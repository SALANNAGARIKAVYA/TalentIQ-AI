import { Check, Clock, FolderGit2, Info } from 'lucide-react';
import { RoadmapCapstone } from '../../types';
import { ComputedRoadmapProgress } from '../../utils/roadmapProgress';
import { cn } from '../../utils/cn';

interface RoadmapCapstoneCardProps {
  capstone: RoadmapCapstone;
  targetRole: string;
  progress: ComputedRoadmapProgress;
  onToggleCapstoneItem: (itemId: string) => void;
}

export function RoadmapCapstoneCard({
  capstone,
  targetRole,
  progress,
  onToggleCapstoneItem,
}: RoadmapCapstoneCardProps) {
  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5"
      aria-label="Final capstone project"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-indigo-700">
            <FolderGit2 className="h-4 w-4" aria-hidden="true" />
            <span>Final Capstone Project &middot; {targetRole}</span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            {capstone.title}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 min-w-0">
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <Clock className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
            <span>{capstone.estimatedHours} hrs (within final phase)</span>
          </span>
          <span aria-hidden="true">&middot;</span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {progress.completedCapstoneCount}/{progress.totalCapstoneCount}{' '}
            deliverables
          </span>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-slate-700">
        {capstone.overview}
      </p>

      <div className="text-xs text-slate-600">
        Skills Applied:{' '}
        <span className="font-medium text-slate-900">
          {capstone.targetSkillsApplied.join(' · ')}
        </span>
      </div>

      {/* Capstone Deliverables Checklist */}
      <div className="space-y-2.5">
        <h4 className="font-display text-sm font-semibold text-slate-900">
          Capstone Project Checklist
        </h4>
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
          {capstone.deliverables.map((item) => {
            const isChecked = progress.completedCapstoneSet.has(item.itemId);
            return (
              <div
                key={item.itemId}
                className={cn(
                  'p-4 flex items-start gap-3.5 transition-colors',
                  isChecked ? 'bg-emerald-50/30' : 'bg-white',
                )}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isChecked}
                  aria-label={`Mark capstone deliverable ${item.title} as ${
                    isChecked ? 'incomplete' : 'completed'
                  }`}
                  onClick={() => onToggleCapstoneItem(item.itemId)}
                  className={cn(
                    'mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600',
                    isChecked
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-300 bg-white text-transparent hover:border-indigo-600',
                  )}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <p
                    className={cn(
                      'text-sm font-medium',
                      isChecked
                        ? 'text-slate-600 line-through decoration-slate-400'
                        : 'text-slate-900',
                    )}
                  >
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    {item.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 leading-relaxed">
        <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
        <p>{capstone.evaluationNote}</p>
      </div>
    </section>
  );
}
