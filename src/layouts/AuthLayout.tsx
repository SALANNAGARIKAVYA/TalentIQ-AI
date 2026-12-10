import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { PLATFORM_MODULES } from '../utils/platformData';
import { ROUTES } from '../utils/routes';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-indigo-950 text-white p-12 border-r border-indigo-900">
        <div>
          <BrandLogo variant="light" />
          <p className="mt-10 font-display text-3xl font-bold tracking-tight text-white leading-tight text-balance">
            Empowering Careers. Transforming Recruitment.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-slate-300 max-w-md">
            TalentIQ AI connects candidate readiness with structured hiring evaluation across four integrated platform modules.
          </p>

          <div className="mt-10 pt-8 border-t border-indigo-900/80 space-y-4">
            <p className="text-xs font-medium text-indigo-300">
              Platform Roadmap
            </p>
            <ul className="space-y-3">
              {PLATFORM_MODULES.map((module) => (
                <li key={module.id} className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-slate-100 font-medium">
                    {module.number}. {module.shortTitle}
                  </span>
                  <span className="text-xs text-indigo-300 shrink-0">
                    {module.availabilityLabel}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          TalentIQ AI &middot; Foundation Architecture
        </p>
      </aside>

      <main className="lg:col-span-7 flex flex-col justify-between px-4 py-8 sm:px-8 lg:px-16">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <BrandLogo variant="dark" />
          </div>
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700 transition-colors duration-150 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-xs"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </div>

        <div className="mx-auto w-full max-w-md py-10">
          <div className="mb-8">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {subtitle}
            </p>
          </div>

          {children}
        </div>

        <p className="text-xs text-slate-500 text-center lg:text-left">
          Authentication backend integration is scheduled in Module 01 (User Management &amp; Dashboard).
        </p>
      </main>
    </div>
  );
}
