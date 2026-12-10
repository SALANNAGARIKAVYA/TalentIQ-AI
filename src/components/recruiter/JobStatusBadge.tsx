import { CheckCircle2, Clock, FileEdit, PauseCircle } from 'lucide-react';
import { JobStatus } from '../../types';
import { cn } from '../../utils/cn';

interface JobStatusBadgeProps {
  status: JobStatus;
  className?: string;
}

const STATUS_STYLES: Record<
  JobStatus,
  { label: string; container: string; icon: typeof CheckCircle2 }
> = {
  draft: {
    label: 'Draft',
    container: 'border-slate-300 bg-slate-100 text-slate-700',
    icon: FileEdit,
  },
  published: {
    label: 'Published',
    container: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  closed: {
    label: 'Closed',
    container: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: PauseCircle,
  },
  expired: {
    label: 'Expired',
    container: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: Clock,
  },
};

export function JobStatusBadge({ status, className }: JobStatusBadgeProps) {
  const config = STATUS_STYLES[status];
  const Icon = config.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        config.container,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}
