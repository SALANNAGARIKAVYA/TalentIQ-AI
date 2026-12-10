import { useEffect, useId, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from '../Button';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  isLoading?: boolean;
  requireDeadlineInput?: boolean;
  initialDeadlineValue?: string;
  deadlineLabel?: string;
  onConfirm: (deadlineValue?: string) => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  variant = 'primary',
  isLoading = false,
  requireDeadlineInput = false,
  initialDeadlineValue = '',
  deadlineLabel = 'Application Deadline',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const deadlineInputId = useId();
  const [deadlineValue, setDeadlineValue] = useState(initialDeadlineValue);
  const [deadlineError, setDeadlineError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDeadlineValue(initialDeadlineValue);
      setDeadlineError(null);
    }
  }, [isOpen, initialDeadlineValue]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onCancel]);

  if (!isOpen) {
    return null;
  }

  const handleConfirmClick = () => {
    if (requireDeadlineInput) {
      const clean = deadlineValue.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        setDeadlineError('Select a valid future application deadline (YYYY-MM-DD).');
        return;
      }
      const [year, month, day] = clean.split('-').map(Number);
      const endOfDayMs = Date.UTC(year, month - 1, day, 23, 59, 59, 999);
      if (endOfDayMs <= Date.now()) {
        setDeadlineError('Application deadline must be a future date.');
        return;
      }
      setDeadlineError(null);
      void onConfirm(clean);
      return;
    }
    void onConfirm();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <div
        className="fixed inset-0 bg-slate-900/50 transition-opacity"
        onClick={() => {
          if (!isLoading) onCancel();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {variant === 'danger' && (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="space-y-1.5">
              <h2
                id={titleId}
                className="font-display text-lg font-semibold text-slate-900"
              >
                {title}
              </h2>
              <p id={descId} className="text-sm leading-relaxed text-slate-600">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {requireDeadlineInput && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label
              htmlFor={deadlineInputId}
              className="block text-xs font-medium text-slate-800"
            >
              {deadlineLabel} <span className="text-red-600">*</span>
            </label>
            <input
              id={deadlineInputId}
              type="date"
              value={deadlineValue}
              onChange={(e) => {
                setDeadlineValue(e.target.value);
                if (deadlineError) setDeadlineError(null);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            {deadlineError && (
              <p className="text-xs text-red-700" role="alert">
                {deadlineError}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isLoading}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <button
            type="button"
            disabled={isLoading}
            onClick={handleConfirmClick}
            className={
              variant === 'danger'
                ? 'inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer min-h-10'
                : 'inline-flex items-center justify-center rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer min-h-10'
            }
          >
            {isLoading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
