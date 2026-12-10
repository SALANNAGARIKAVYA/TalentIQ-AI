import { ArrowRight, ChevronDown } from 'lucide-react';
import { Button } from './Button';
import { ImageWithFallback } from './ImageWithFallback';
import { PLATFORM_MODULES } from '../utils/platformData';
import { ROUTES } from '../utils/routes';
import { useScrollToSection } from '../hooks/useScrollToSection';

export function HeroSection() {
  const { scrollToSection } = useScrollToSection();

  return (
    <section className="bg-white border-b border-slate-200">
      <div className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:px-8 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-sm font-medium text-indigo-700 tracking-normal mb-4">
              TalentIQ AI &middot; Recruitment and Career Intelligence Platform
            </p>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-slate-900 leading-[1.08] text-balance max-w-2xl">
              Empowering Careers. Transforming Recruitment.
            </h1>

            <p className="mt-6 text-base sm:text-lg leading-relaxed text-slate-600 max-w-xl">
              A unified career and hiring intelligence architecture built for students, professionals, and recruiting teams. Bring resume skill-gap evaluation, transparent job alignment, and structured interview preparation together in one workspace.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button to={ROUTES.REGISTER} size="lg" variant="primary">
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="lg"
                variant="secondary"
                onClick={() => scrollToSection('features')}
              >
                <span>Explore Features</span>
                <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
              </Button>
            </div>

            <p className="mt-6 text-xs text-slate-500">
              Student Career Suite, Recruiter Job Management &amp; Student Job Portal active &middot; AI Compatibility &amp; Mock Interview roll out next.
            </p>
          </div>

          <div className="lg:col-span-5 flex">
            <div className="w-full min-h-[300px] lg:min-h-[420px] rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
              <ImageWithFallback
                src="/src/assets/images/hero_talent_workspace_1796136070825.jpg"
                alt="TalentIQ AI modern architectural workspace and executive studio"
                fallbackLabel="TalentIQ AI Executive Workspace"
                className="lg:h-full"
              />
            </div>
          </div>
        </div>

        <div className="mt-14 pt-8 border-t border-slate-200 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_MODULES.map((module) => (
            <div key={module.id} className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                <span className="font-medium text-indigo-700">{module.number}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{module.availabilityLabel}</span>
              </div>
              <p className="font-display text-sm font-semibold text-slate-900">
                {module.shortTitle}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
