import { Link } from 'react-router-dom';
import { ROUTES } from '../utils/routes';
import { cn } from '../utils/cn';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  className?: string;
}

export function BrandLogo({ variant = 'dark', className }: BrandLogoProps) {
  const isLight = variant === 'light';

  return (
    <Link
      to={ROUTES.HOME}
      className={cn(
        'inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 rounded-md',
        className,
      )}
      aria-label="TalentIQ AI Home"
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="28"
          height="28"
          rx="6"
          className={isLight ? 'fill-indigo-500' : 'fill-indigo-700'}
        />
        <path
          d="M8.5 9.5H19.5M14 9.5V19.5"
          stroke="white"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="19" cy="18.5" r="2" fill="#C4B5FD" />
      </svg>
      <span
        className={cn(
          'font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0',
          isLight ? 'text-white' : 'text-slate-900 dark:text-white',
        )}
      >
        TalentIQ AI
      </span>
    </Link>
  );
}
