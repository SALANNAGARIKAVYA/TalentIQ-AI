import {
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  Award,
  Sparkles,
  XCircle,
  Undo2,
  ExternalLink,
} from 'lucide-react';
import type { ApplicationStatus, ExternalApplicationStatus } from '../../types';

interface ApplicationStatusBadgeProps {
  status: ApplicationStatus | ExternalApplicationStatus;
}

export function ApplicationStatusBadge({ status }: ApplicationStatusBadgeProps) {
  switch (status) {
    case 'Submitted':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-800 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
          <span>Submitted</span>
        </span>
      );
    case 'Under Review':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-900 whitespace-nowrap">
          <Eye className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
          <span>Under Review</span>
        </span>
      );
    case 'Shortlisted':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-900 whitespace-nowrap">
          <Sparkles className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
          <span>Shortlisted</span>
        </span>
      );
    case 'Assessment':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-900 whitespace-nowrap">
          <FileCheck2 className="h-3.5 w-3.5 text-violet-700" aria-hidden="true" />
          <span>Assessment</span>
        </span>
      );
    case 'Interview':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-950 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
          <span>Interview</span>
        </span>
      );
    case 'Offer':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900 whitespace-nowrap">
          <Award className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span>Offer</span>
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-900 whitespace-nowrap">
          <XCircle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
          <span>Rejected</span>
        </span>
      );
    case 'Withdrawn':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 whitespace-nowrap">
          <Undo2 className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
          <span>Withdrawn</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-900 whitespace-nowrap">
          <ExternalLink className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
          <span>{status}</span>
        </span>
      );
  }
}
