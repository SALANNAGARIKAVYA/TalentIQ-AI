import { ArrowRight } from 'lucide-react';
import { Button } from './Button';
import { ROUTES } from '../utils/routes';

export function CtaSection() {
  return (
    <section className="bg-indigo-950 text-white py-20 sm:py-24 border-t border-indigo-900">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-indigo-300 mb-3">
              TalentIQ AI Platform
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
              Prepare Your Career Profile or Recruiting Workspace
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-300">
              Register as a student or recruiter today. Access AI resume analysis, skill gap roadmaps, and recruiter company workspaces, with job matching and mock interviews rolling out next.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Button
              to={ROUTES.REGISTER}
              size="lg"
              className="bg-white text-indigo-950 hover:bg-indigo-50 active:bg-indigo-100"
            >
              <span>Get Started</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button to={ROUTES.LOGIN} size="lg" variant="outline-light">
              <span>Sign In</span>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
