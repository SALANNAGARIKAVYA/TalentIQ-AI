import { useEffect, useState } from 'react';
import { AlertCircle, Download, FileText, X } from 'lucide-react';
import { Button } from '../Button';
import { applicationService } from '../../services/applicationService';

interface PrivateResumeModalProps {
  applicationId: string;
  fileName: string;
  onClose: () => void;
}

export function PrivateResumeModal({
  applicationId,
  fileName,
  onClose,
}: PrivateResumeModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    setIsLoading(true);
    setError(null);

    applicationService
      .fetchPrivateResumeBlob(applicationId)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load private PDF resume.',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [applicationId]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Private Resume Viewer: ${fileName}`}
    >
      <div className="flex h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-indigo-700 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="font-display text-sm font-semibold text-slate-900 truncate">
                {fileName}
              </h3>
              <p className="text-xs text-slate-500">
                Access-controlled private PDF &middot; Verified applicant &amp; job recruiter only
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {objectUrl && (
              <a
                href={objectUrl}
                download={fileName || 'resume.pdf'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download PDF</span>
              </a>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close</span>
            </Button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 p-3">
          {isLoading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-600">
              Fetching encrypted PDF stream...
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertCircle className="h-8 w-8 text-rose-700" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">
                Unable to display private resume
              </p>
              <p className="text-xs text-slate-600 max-w-md">{error}</p>
            </div>
          ) : objectUrl ? (
            <iframe
              src={objectUrl}
              title={fileName}
              className="h-full w-full rounded-lg border border-slate-200 bg-white"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
