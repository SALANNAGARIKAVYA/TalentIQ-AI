import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  BookmarkCheck,
  Calendar,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '../Button';
import { PlacementReadinessAiInsights } from '../../schemas/placementReadinessSchema';
import { PlacementReadinessSnapshotRecord } from '../../utils/placementReadinessAnalytics';

interface CareerIntelligenceBriefPanelProps {
  primaryTargetRole: string;
  startedDimensionsCount: number;
  aiInsights: PlacementReadinessAiInsights | null;
  isGeneratingAi: boolean;
  aiError: string | null;
  onGenerateAiInsights: () => void;
  snapshots: PlacementReadinessSnapshotRecord[];
  isSavingSnapshot: boolean;
  deletingSnapshotId: string | null;
  onSaveSnapshot: () => void;
  onDeleteSnapshot: (snapshotId: string) => void;
  onApplySnapshotInsights: (snapshot: PlacementReadinessSnapshotRecord) => void;
}

function formatSnapshotDate(snapshot: PlacementReadinessSnapshotRecord): string {
  const ms = snapshot.createdAt
    ? snapshot.createdAt.toMillis()
    : snapshot.createdAtMs;
  if (!ms) return 'Saved';
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getPriorityTextClass(priority: 'High' | 'Medium' | 'Low'): string {
  if (priority === 'High') return 'text-rose-700';
  if (priority === 'Medium') return 'text-amber-700';
  return 'text-slate-600';
}

export function CareerIntelligenceBriefPanel({
  primaryTargetRole,
  startedDimensionsCount,
  aiInsights,
  isGeneratingAi,
  aiError,
  onGenerateAiInsights,
  snapshots,
  isSavingSnapshot,
  deletingSnapshotId,
  onSaveSnapshot,
  onDeleteSnapshot,
  onApplySnapshotInsights,
}: CareerIntelligenceBriefPanelProps) {
  return (
    <div className="space-y-6">
      {/* Server-side AI Career Intelligence Synthesis */}
      <section
        aria-label="AI Career Intelligence Brief"
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-indigo-700">
              Server-Side Career Intelligence Synthesis
            </p>
            <h3 className="mt-1 font-display text-lg font-semibold text-slate-900">
              Cross-Module Diagnosis &amp; 14-Day Placement Sprint
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Synthesize resume metrics, skill gaps, timed test accuracy, mock interview feedback, and active job alignment for{' '}
              <span className="font-medium text-slate-900">{primaryTargetRole}</span> into a grounded two-week action plan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={isSavingSnapshot || startedDimensionsCount === 0}
              onClick={onSaveSnapshot}
              className="whitespace-nowrap shrink-0"
            >
              {isSavingSnapshot ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isSavingSnapshot ? 'Saving...' : 'Save Snapshot'}</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={isGeneratingAi}
              onClick={onGenerateAiInsights}
              className="whitespace-nowrap shrink-0"
            >
              {isGeneratingAi ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {isGeneratingAi
                  ? 'Synthesizing...'
                  : aiInsights
                    ? 'Regenerate AI Brief'
                    : 'Generate AI Career Brief'}
              </span>
            </Button>
          </div>
        </div>

        {aiError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-rose-900">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-700" aria-hidden="true" />
              <span>{aiError}</span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onGenerateAiInsights}
              className="whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        )}

        {!aiInsights && !isGeneratingAi && !aiError && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-6 text-sm text-slate-600">
            Click <strong className="font-semibold text-slate-900">Generate AI Career Brief</strong> to synthesize your saved cross-module evidence via server-side Gemini AI, spot hidden correlations between modules, and map a prioritized 14-day preparation sprint.
          </div>
        )}

        {aiInsights && (
          <div className="space-y-6 pt-2">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                  Executive Readiness Brief
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-800">
                  {aiInsights.executiveBrief}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Hiring Manager Perspective
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-800">
                  {aiInsights.recruiterPerspective}
                </p>
              </div>
            </div>

            {/* Cross-Module Correlations */}
            <div className="space-y-3">
              <h4 className="font-display text-sm font-semibold text-slate-900">
                Cross-Module Signal Correlations
              </h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {aiInsights.crossModuleCorrelations.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-500">
                        {item.signalPair}
                      </span>
                      <span
                        className={`font-semibold uppercase tracking-wide tabular-nums ${getPriorityTextClass(item.priority)}`}
                      >
                        {item.priority} Priority
                      </span>
                    </div>
                    <p className="mt-1.5 font-display text-sm font-semibold text-slate-900">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {item.observation}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* 14-Day Sprint */}
            <div className="space-y-3">
              <h4 className="font-display text-sm font-semibold text-slate-900">
                Recommended 14-Day Placement Sprint
              </h4>
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
                {aiInsights.fourteenDaySprint.map((phase, idx) => (
                  <div
                    key={`${phase.phaseLabel}-${idx}`}
                    className="bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-indigo-700">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{phase.phaseLabel}</span>
                        </span>
                        <span className="text-slate-300" aria-hidden="true">&middot;</span>
                        <span className="font-semibold text-slate-900">
                          {phase.focusArea}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700">
                        {phase.concreteAction}
                      </p>
                      <p className="text-xs text-emerald-700 font-medium">
                        Target impact: {phase.expectedImpact}
                      </p>
                    </div>
                    <Link
                      to={phase.targetModulePath}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Open Module</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-600">
              <ShieldCheck className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{aiInsights.honestyDisclaimer}</span>
            </div>
          </div>
        )}
      </section>

      {/* Immutable Snapshot History */}
      <section
        aria-label="Saved readiness snapshots"
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <span>Readiness Snapshot History</span>
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Track longitudinal placement readiness progression over time with immutable Firestore checkpoints.
            </p>
          </div>
        </div>

        {snapshots.length === 0 ? (
          <p className="text-sm text-slate-500">
            No readiness snapshots saved yet. Save a snapshot once at least one module is recorded to benchmark future score gains.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
            {snapshots.map((snap) => (
              <div
                key={snap.snapshotId}
                className="bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono font-bold tabular-nums text-indigo-700">
                      {snap.overallReadinessScore !== null
                        ? `${snap.overallReadinessScore}/100`
                        : 'Insufficient Data'}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">&middot;</span>
                    <span className="font-medium text-slate-900">
                      {snap.readinessTier}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">&middot;</span>
                    <span className="text-xs text-slate-600 truncate">
                      {snap.primaryTargetRole}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {formatSnapshotDate(snap)} &middot; {snap.signalCoveragePct}% signal coverage ({snap.startedDimensionsCount}/7 dimensions)
                    {snap.aiInsights ? ' · Includes AI Career Brief' : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {snap.aiInsights && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onApplySnapshotInsights(snap)}
                      className="whitespace-nowrap shrink-0"
                    >
                      <span>Load Saved Brief</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={deletingSnapshotId === snap.snapshotId}
                    onClick={() => onDeleteSnapshot(snap.snapshotId)}
                    aria-label={`Delete snapshot from ${formatSnapshotDate(snap)}`}
                    className="whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only">Delete</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
