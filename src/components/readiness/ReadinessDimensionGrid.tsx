import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  Clock,
} from 'lucide-react';
import {
  ReadinessDimensionStatus,
  ReadinessDimensionSummary,
} from '../../schemas/placementReadinessSchema';

interface ReadinessDimensionGridProps {
  dimensions: ReadinessDimensionSummary[];
}

type StatusFilter = 'all' | 'active_gaps' | 'strong' | 'not_started';

function getStatusDisplay(status: ReadinessDimensionStatus): {
  label: string;
  textClass: string;
  Icon: typeof CheckCircle2;
} {
  switch (status) {
    case 'strong':
      return {
        label: 'Strong',
        textClass: 'text-emerald-700',
        Icon: CheckCircle2,
      };
    case 'moderate':
      return {
        label: 'Developing',
        textClass: 'text-amber-700',
        Icon: Clock,
      };
    case 'needs_attention':
      return {
        label: 'Needs Attention',
        textClass: 'text-rose-700',
        Icon: AlertCircle,
      };
    case 'not_started':
      return {
        label: 'Not Started',
        textClass: 'text-slate-500',
        Icon: CircleDashed,
      };
  }
}

export function ReadinessDimensionGrid({
  dimensions,
}: ReadinessDimensionGridProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');

  const counts = useMemo(() => {
    return {
      all: dimensions.length,
      active_gaps: dimensions.filter(
        (d) => d.status === 'needs_attention' || d.status === 'moderate',
      ).length,
      strong: dimensions.filter((d) => d.status === 'strong').length,
      not_started: dimensions.filter((d) => d.status === 'not_started').length,
    };
  }, [dimensions]);

  const filteredDimensions = useMemo(() => {
    if (filter === 'all') return dimensions;
    if (filter === 'active_gaps') {
      return dimensions.filter(
        (d) => d.status === 'needs_attention' || d.status === 'moderate',
      );
    }
    if (filter === 'strong') {
      return dimensions.filter((d) => d.status === 'strong');
    }
    return dimensions.filter((d) => d.status === 'not_started');
  }, [dimensions, filter]);

  const tabs: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: 'all', label: 'All Dimensions', count: counts.all },
    { key: 'active_gaps', label: 'Focus Areas', count: counts.active_gaps },
    { key: 'strong', label: 'Strong', count: counts.strong },
    { key: 'not_started', label: 'Not Started', count: counts.not_started },
  ];

  return (
    <section className="space-y-4" aria-label="Module-by-module readiness breakdown">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Module-by-Module Evidence Matrix
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Inspect verified scores, factual evidence counts, and direct links to update any dimension.
          </p>
        </div>

        <div
          className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1 gap-1"
          role="tablist"
          aria-label="Filter readiness dimensions"
        >
          {tabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      </div>

      {filteredDimensions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          No readiness dimensions match the selected filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredDimensions.map((dim) => {
            const statusInfo = getStatusDisplay(dim.status);
            const StatusIcon = statusInfo.Icon;

            return (
              <article
                key={dim.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusInfo.textClass}`}>
                        <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{statusInfo.label}</span>
                        <span className="text-slate-300" aria-hidden="true">&middot;</span>
                        <span className="text-slate-500 font-mono tabular-nums">
                          {dim.weightPct}% Weight
                        </span>
                      </div>
                      <h4 className="mt-2 font-display text-base font-semibold text-slate-900">
                        {dim.label}
                      </h4>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                        {dim.score !== null ? `${dim.score}` : '—'}
                        {dim.score !== null && (
                          <span className="text-sm font-normal text-slate-400">/100</span>
                        )}
                      </p>
                    </div>
                  </div>

                  <p className="mt-2 text-xs font-medium text-indigo-800">
                    {dim.evidenceHeadline}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {dim.summary}
                  </p>

                  {dim.facts.length > 0 && (
                    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-4">
                      {dim.facts.map((fact) => (
                        <div key={fact.label} className="min-w-0">
                          <dt className="text-[11px] font-medium text-slate-500 truncate">
                            {fact.label}
                          </dt>
                          <dd className="mt-0.5 text-xs font-semibold text-slate-900 tabular-nums truncate">
                            {fact.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4 flex items-center justify-end">
                  <Link
                    to={dim.actionPath}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{dim.actionLabel}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
