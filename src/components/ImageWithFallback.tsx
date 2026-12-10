import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { cn } from '../utils/cn';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function ImageWithFallback({
  src,
  alt,
  className,
  fallbackLabel = 'TalentIQ AI Workspace',
}: ImageWithFallbackProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-3 bg-slate-100 text-slate-600 p-8 text-center',
          className,
        )}
        role="img"
        aria-label={alt}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
          <Building2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <span className="text-sm font-medium text-slate-700">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={cn('block w-full h-full object-cover', className)}
    />
  );
}
