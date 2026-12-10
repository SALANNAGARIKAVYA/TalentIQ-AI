import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  FileText,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Button } from '../Button';
import { cn } from '../../utils/cn';
import { formatFileSize } from '../../utils/pdfExtractor';

interface ResumeUploadCardProps {
  file: File | null;
  extractedText: string;
  pageCount: number;
  wasTruncated: boolean;
  isExtracting: boolean;
  extractionError: string | null;
  disabled?: boolean;
  onFileSelected: (file: File) => void;
  onRemoveFile: () => void;
}

export function ResumeUploadCard({
  file,
  extractedText,
  pageCount,
  wasTruncated,
  isExtracting,
  extractionError,
  disabled = false,
  onFileSelected,
  onRemoveFile,
}: ResumeUploadCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  const handleBrowseClick = () => {
    if (disabled) return;
    fileInputRef.current?.click();
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (selected) {
      onFileSelected(selected);
    }
    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled) return;

    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) {
      onFileSelected(droppedFile);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            01. Upload Resume PDF
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Text-based PDF files up to 5 MB. Text is extracted locally in your browser before analysis.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
          PDF &middot; Max 5 MB
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Upload resume PDF file"
        disabled={disabled}
      />

      {!file ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            'rounded-xl border-2 border-dashed p-8 text-center transition-colors duration-150',
            isDragging
              ? 'border-indigo-600 bg-indigo-50/50'
              : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400',
            disabled && 'opacity-60 pointer-events-none',
          )}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 font-display text-base font-semibold text-slate-900">
            Drag and drop your PDF resume here
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Or select a PDF document from your computer
          </p>
          <div className="mt-5 flex justify-center">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={handleBrowseClick}
              disabled={disabled}
            >
              Browse Files
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold text-slate-900 truncate">
                  {file.name}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 font-mono tabular-nums">
                  {formatFileSize(file.size)}
                  {pageCount > 0 ? ` · ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}` : ''}
                  {extractedText ? ` · ${extractedText.length.toLocaleString()} chars` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleBrowseClick}
                disabled={disabled || isExtracting}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Replace</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRemoveFile}
                disabled={disabled || isExtracting}
                className="text-red-700 hover:bg-red-50 hover:text-red-800"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove</span>
              </Button>
            </div>
          </div>

          {isExtracting && (
            <div className="flex items-center gap-3 rounded-lg border border-indigo-200 bg-white p-3.5 text-sm text-slate-700">
              <div className="h-4 w-4 rounded-full border-2 border-indigo-700 border-t-transparent animate-spin shrink-0" />
              <span>Extracting text from PDF pages...</span>
            </div>
          )}

          {extractedText && !isExtracting && (
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Extracted Resume Text Preview
                </span>
                <button
                  type="button"
                  onClick={() => setShowPreview((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
                >
                  {showPreview ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hide Preview</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Show Preview</span>
                    </>
                  )}
                </button>
              </div>

              {wasTruncated && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  Resume text exceeded 40,000 characters and was trimmed for analysis.
                </p>
              )}

              {showPreview && (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700 font-mono whitespace-pre-wrap break-words">
                  {extractedText}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {extractionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">{extractionError}</p>
        </div>
      )}
    </section>
  );
}
