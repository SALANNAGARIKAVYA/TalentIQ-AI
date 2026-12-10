import {
  AlertCircle,
  ArrowUpRight,
  Clock,
  Download,
  FileText,
  Trash2,
} from 'lucide-react';
import { ResumeAnalysisRecord } from '../../types';

interface AnalysisHistorySectionProps {
  history: ResumeAnalysisRecord[];
  isLoading: boolean;
  error: string | null;
  selectedAnalysisId?: string;
  onSelectReport: (record: ResumeAnalysisRecord) => void;
  onDownloadReport?: (record: ResumeAnalysisRecord) => void;
  onDeleteReport: (analysisId: string) => void;
  onRetryLoad: () => void;
}

export function AnalysisHistorySection({
  history,
  isLoading,
  error,
  selectedAnalysisId,
  onSelectReport,
  onDownloadReport,
  onDeleteReport,
  onRetryLoad,
}: AnalysisHistorySectionProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Analysis History
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Saved advisory reports from your verified account (`users/&#123;uid&#125;/resumeAnalyses`). Original PDFs are never stored.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500">
          {history.length} {history.length === 1 ? 'report' : 'reports'}
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-label="Loading analysis history">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-16 rounded-lg border border-slate-200 bg-slate-50 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5 text-sm text-amber-950">
            <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-medium">Unable to load analysis history</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-900">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryLoad}
            className="text-xs font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
          >
            Retry loading history
          </button>
        </div>
      ) : history.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-1.5">
          <Clock className="h-5 w-5 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="font-display text-sm font-semibold text-slate-800">
            No saved resume analyses yet
          </p>
          <p className="text-xs text-slate-600">
            Upload a PDF resume and run your first evaluation to see saved reports here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
          {history.map((item) => {
            const isSelected = selectedAnalysisId === item.analysisId;
            const dateLabel = item.createdAt
              ? item.createdAt.toDate().toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })
              : 'Recent';

            return (
              <div
                key={item.analysisId}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 transition-colors ${
                  isSelected ? 'bg-indigo-50/60' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-slate-900 truncate">
                      {item.targetRole}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 truncate">
                      {item.fileName} &middot; {dateLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-left sm:text-right">
                    <span className="font-mono tabular-nums text-sm font-semibold text-indigo-700">
                      {item.results?.overallScore ?? 0}/100
                    </span>
                    <p className="text-[11px] text-slate-500">Advisory</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectReport(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 cursor-pointer"
                    >
                      <span>View</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {onDownloadReport && (
                      <button
                        type="button"
                        onClick={() => onDownloadReport(item)}
                        aria-label={`Download PDF report for ${item.fileName}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>PDF</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteReport(item.analysisId)}
                      aria-label={`Delete analysis for ${item.fileName}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
