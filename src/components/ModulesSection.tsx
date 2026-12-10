import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  FileSearch,
  LayoutDashboard,
  Mic,
} from 'lucide-react';
import { PLATFORM_MODULES } from '../utils/platformData';
import { PlatformModule } from '../types';
import { ROUTES } from '../utils/routes';

function renderModuleIcon(iconName: PlatformModule['iconName']) {
  switch (iconName) {
    case 'layout-dashboard':
      return <LayoutDashboard className="h-5 w-5" aria-hidden="true" />;
    case 'file-search':
      return <FileSearch className="h-5 w-5" aria-hidden="true" />;
    case 'briefcase':
      return <Briefcase className="h-5 w-5" aria-hidden="true" />;
    case 'mic':
      return <Mic className="h-5 w-5" aria-hidden="true" />;
  }
}

export function ModulesSection() {
  return (
    <section id="features" className="bg-white py-20 sm:py-24 scroll-mt-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-indigo-700 mb-3">
            Platform Architecture
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
            Four Core Modules Under One Intelligence Roof
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Each module is architected to operate independently and share structured skill context across the candidate and recruiter lifecycle. Modules 01 and 02 are active today, while Modules 03 and 04 are rolling out in stages.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {PLATFORM_MODULES.map((module) => (
            <article
              key={module.id}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-7 transition-colors duration-150 hover:border-indigo-300"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                    <span className="font-medium text-indigo-700">
                      Module {module.number}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span
                      className={
                        module.availability === 'active'
                          ? 'font-sans font-medium text-emerald-700'
                          : 'font-sans font-medium text-violet-700'
                      }
                    >
                      {module.availabilityLabel}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {module.targetAudience}
                  </span>
                </div>

                <div className="mt-5 flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 transition-colors duration-150 group-hover:bg-indigo-700 group-hover:text-white group-hover:border-indigo-700">
                    {renderModuleIcon(module.iconName)}
                  </div>
                  <h3 className="font-display text-xl font-semibold text-slate-900 leading-snug">
                    {module.title}
                  </h3>
                </div>

                <p className="mt-4 text-sm sm:text-base leading-relaxed text-slate-600">
                  {module.summary}
                </p>

                <ul className="mt-6 pt-5 border-t border-slate-100 space-y-2.5">
                  {module.capabilities.map((capability) => (
                    <li
                      key={capability}
                      className="flex items-start gap-2.5 text-sm text-slate-700"
                    >
                      <Check
                        className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{capability}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 pt-4 border-t border-slate-100 flex items-center justify-between">
                <Link
                  to={ROUTES.modulePath(module.slug)}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-xs"
                >
                  <span>View Module Scope</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <span className="text-xs text-slate-500 font-mono">
                  /{module.slug}
                </span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
