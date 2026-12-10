import { Fragment, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Hammer,
  Search,
} from 'lucide-react';
import {
  SkillGapEvaluationResult,
  SkillGapItemEvaluation,
  SkillGapPriority,
} from '../../types';
import {
  NormalizedSkillEntry,
  canonicalizeSkillCompetency,
  deduplicateAndMergeSkillEvaluations,
} from '../../utils/skillCoverage';
import { cn } from '../../utils/cn';

type StatusFilter = 'all' | 'matching' | 'missing';
type PriorityFilter = 'all' | SkillGapPriority;

interface SkillComparisonTableProps {
  rows: NormalizedSkillEntry[];
  evaluation: SkillGapEvaluationResult | null;
  isEvaluating: boolean;
  onRetryEvaluation?: () => void;
}

interface CombinedSkillRow {
  entry: NormalizedSkillEntry;
  aiDetail: SkillGapItemEvaluation | null;
  categoryLabel: string;
}

export function SkillComparisonTable({
  rows,
  evaluation,
  isEvaluating,
  onRetryEvaluation,
}: SkillComparisonTableProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const evalByCanonicalKey = useMemo(() => {
    const map = new Map<string, SkillGapItemEvaluation>();
    if (!evaluation) return map;
    const deduped = deduplicateAndMergeSkillEvaluations(evaluation.skillEvaluations);
    for (const item of deduped) {
      const canonical = canonicalizeSkillCompetency(item.skillName);
      if (canonical.canonicalKey && !map.has(canonical.canonicalKey)) {
        map.set(canonical.canonicalKey, item);
      }
    }
    return map;
  }, [evaluation]);

  const combinedRows = useMemo<CombinedSkillRow[]>(() => {
    const seen = new Set<string>();
    const list: CombinedSkillRow[] = [];

    for (const entry of rows) {
      if (seen.has(entry.normalizedKey)) continue;
      seen.add(entry.normalizedKey);

      const aiDetail =
        entry.status === 'missing'
          ? evalByCanonicalKey.get(entry.normalizedKey) ?? null
          : null;

      let categoryLabel = 'Role Competency';
      if (aiDetail?.skillCategory) {
        categoryLabel = aiDetail.skillCategory;
      } else if (entry.inTechnical && entry.inSoft) {
        categoryLabel = 'Technical & Soft';
      } else if (entry.inTechnical) {
        categoryLabel = 'Technical';
      } else if (entry.inSoft) {
        categoryLabel = 'Soft Skill';
      }

      list.push({ entry, aiDetail, categoryLabel });
    }

    return list;
  }, [rows, evalByCanonicalKey]);

  const filteredRows = useMemo(() => {
    const queryLower = searchTerm.trim().toLowerCase();
    return combinedRows.filter((row) => {
      if (statusFilter !== 'all' && row.entry.status !== statusFilter) {
        return false;
      }

      if (priorityFilter !== 'all') {
        if (row.entry.status !== 'missing') return false;
        if (!row.aiDetail || row.aiDetail.learningPriority !== priorityFilter) {
          return false;
        }
      }

      if (queryLower) {
        const matchesName = row.entry.displayName.toLowerCase().includes(queryLower);
        const matchesCat = row.categoryLabel.toLowerCase().includes(queryLower);
        const matchesEvidence = Boolean(
          row.entry.evidenceItems?.some((ev) => ev.toLowerCase().includes(queryLower)),
        );
        if (!matchesName && !matchesCat && !matchesEvidence) return false;
      }

      return true;
    });
  }, [combinedRows, statusFilter, priorityFilter, searchTerm]);

  const toggleExpanded = (key: string) => {
    setExpandedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Detailed Skill Comparison &amp; Learning Roadmap
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Filter by verification status or learning priority. Expand missing or unverified skills to review study topics and practical exercises.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
          Showing {filteredRows.length} of {combinedRows.length} skills
        </span>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Status Filter Segmented Control */}
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 max-w-full"
            role="group"
            aria-label="Filter by skill status"
          >
            {(
              [
                { id: 'all', label: 'All Skills' },
                { id: 'matching', label: 'Matching' },
                { id: 'missing', label: 'Missing / Unverified' },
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

          {/* Priority Filter Segmented Control */}
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 max-w-full"
            role="group"
            aria-label="Filter by learning priority"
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

        {/* Search Input */}
        <div className="relative w-full lg:w-64">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search skills or category..."
            aria-label="Search skills or category"
            className="w-full min-h-10 rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>
      </div>

      {/* Comparison Table */}
      {combinedRows.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
          No matching or missing skills were recorded in this resume report.
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-slate-800">
            No skills match your active filters.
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
            Reset all filters
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">Skill</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Resume Status</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredRows.map(({ entry, aiDetail, categoryLabel }) => {
                const isExpanded = Boolean(expandedKeys[entry.normalizedKey]);
                const isMissing = entry.status === 'missing';
                const canExpand = isMissing && (Boolean(aiDetail) || isEvaluating);

                const priorityLabel = !isMissing
                  ? 'Evidenced'
                  : aiDetail?.learningPriority ??
                    (isEvaluating ? 'Evaluating...' : 'Needs Retry');

                const priorityClass = !isMissing
                  ? 'text-slate-500'
                  : aiDetail?.learningPriority === 'High'
                    ? 'text-red-700 font-semibold'
                    : aiDetail?.learningPriority === 'Medium'
                      ? 'text-indigo-700 font-semibold'
                      : !aiDetail && !isEvaluating
                        ? 'text-amber-800 font-semibold'
                        : 'text-slate-700 font-medium';

                return (
                  <Fragment key={entry.normalizedKey}>
                    <tr className="bg-white hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-slate-900">
                        <div>{entry.displayName}</div>
                        {entry.evidenceItems && entry.evidenceItems.length > 0 && (
                          <div className="mt-0.5 text-xs font-normal text-slate-500">
                            {entry.status === 'matching' ? 'Evidenced' : 'Context'}:{' '}
                            {entry.evidenceItems.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        {categoryLabel}
                      </td>
                      <td className="py-3.5 px-4">
                        {entry.status === 'matching' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Matching (Evidenced)</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Not Evidenced in Resume</span>
                          </span>
                        )}
                      </td>
                      <td className={cn('py-3.5 px-4 text-xs', priorityClass)}>
                        {priorityLabel}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {canExpand ? (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleExpanded(entry.normalizedKey)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-indigo-300 hover:text-indigo-800 cursor-pointer whitespace-nowrap"
                          >
                            <span>{isExpanded ? 'Hide Plan' : 'Learning Plan'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        ) : isMissing && onRetryEvaluation ? (
                          <button
                            type="button"
                            onClick={onRetryEvaluation}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                          >
                            Retry Evaluation
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {isMissing ? 'Evaluation incomplete' : 'Matched'}
                          </span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && isMissing && (
                      <tr className="bg-slate-50/80">
                        <td colSpan={5} className="px-4 py-5 border-t border-slate-200">
                          {aiDetail ? (
                            <div className="space-y-4">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                                <span>
                                  Importance:{' '}
                                  <strong className="text-slate-900">
                                    {aiDetail.importance}
                                  </strong>
                                </span>
                                <span aria-hidden="true">&middot;</span>
                                <span>
                                  Learning Priority:{' '}
                                  <strong className="text-slate-900">
                                    {aiDetail.learningPriority}
                                  </strong>
                                </span>
                                <span aria-hidden="true">&middot;</span>
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-800">
                                  <Clock className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                                  <span>Est. {aiDetail.estimatedDuration}</span>
                                </span>
                              </div>

                              <p className="text-sm leading-relaxed text-slate-700">
                                <strong className="font-semibold text-slate-900">
                                  Why relevant:{' '}
                                </strong>
                                {aiDetail.whyRelevant}
                              </p>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                                <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                                    <BookOpen className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                                    <span>Recommended Learning Topics</span>
                                  </div>
                                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700">
                                    {aiDetail.recommendedTopics.map((topic) => (
                                      <li key={topic} className="flex items-start gap-2">
                                        <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 shrink-0 mt-1.5" />
                                        <span>{topic}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>

                                <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                                    <Hammer className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                                    <span>Suggested Practical Exercise</span>
                                  </div>
                                  <p className="text-xs sm:text-sm leading-relaxed text-slate-700">
                                    {aiDetail.practicalExercise}
                                  </p>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-600">
                              Generating AI learning recommendations for {entry.displayName}...
                            </p>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
