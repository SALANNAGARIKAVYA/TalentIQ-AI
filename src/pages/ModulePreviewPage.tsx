import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock } from 'lucide-react';
import { MainLayout } from '../layouts/MainLayout';
import { Button } from '../components/Button';
import { PLATFORM_MODULES } from '../utils/platformData';
import { ROUTES } from '../utils/routes';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function ModulePreviewPage() {
  const { slug } = useParams<{ slug: string }>();
  const module = PLATFORM_MODULES.find((item) => item.slug === slug);

  useDocumentTitle(
    module ? `${module.title} — TalentIQ AI` : 'Module Overview — TalentIQ AI',
  );

  if (!module) {
    return (
      <MainLayout>
        <section className="mx-auto max-w-4xl px-4 py-24 sm:px-6 lg:px-8 text-center">
          <h1 className="font-display text-3xl font-bold text-slate-900">
            Module Not Found
          </h1>
          <p className="mt-3 text-base text-slate-600">
            The requested TalentIQ AI module route does not exist.
          </p>
          <div className="mt-8">
            <Button to={ROUTES.HOME} variant="primary">
              Return to Landing Page
            </Button>
          </div>
        </section>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <section className="bg-white py-14 sm:py-20 border-b border-slate-200">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700 transition-colors mb-8"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Platform Overview</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5 text-sm text-slate-600 mb-4">
            <span className="font-mono tabular-nums font-medium text-indigo-700">
              Module {module.number}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span
              className={
                module.availability === 'active'
                  ? 'inline-flex items-center gap-1.5 font-medium text-emerald-700'
                  : 'inline-flex items-center gap-1.5 font-medium text-violet-700'
              }
            >
              {module.availability === 'active' ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {module.availabilityLabel}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span>{module.targetAudience}</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance max-w-3xl">
            {module.title}
          </h1>

          <p className="mt-4 text-base sm:text-lg leading-relaxed text-slate-600 max-w-2xl">
            {module.summary}
          </p>

          <div className="mt-10 rounded-xl border border-indigo-200 bg-indigo-50/50 p-6">
            <p className="font-display text-base font-semibold text-indigo-950">
              Module Status: {module.availabilityLabel}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700 max-w-2xl">
              {module.id === 'module-01'
                ? 'Module 01 (User Management and Dashboard) is active with Firebase Authentication, email verification, Cloud Firestore profiles, protected Student and Recruiter dashboards, and Recruiter Company Profile management (Stage 3.1).'
                : module.id === 'module-02'
                  ? 'Module 02 (AI Resume Analyzer, Skill Gap Analysis, Learning Roadmap, and Career Reports) is active for verified Student accounts.'
                  : module.id === 'module-03'
                    ? 'Module 03 is active with Recruiter Job Management (Stages 3.1–3.2) and the Student Job Portal & Saved Jobs (Stage 3.3). AI Job Matching unlocks in Stage 3.4 and direct Job Applications unlock in Stage 3.5.'
                    : module.id === 'module-04'
                      ? 'Module 04 (Stage 4.1 AI Mock Interview Dashboard & Practice Studio) is active for verified Student accounts. Career Assistant, live coding execution, and live voice modes are scheduled for upcoming sub-stages.'
                      : 'This intelligence module is scheduled for upcoming release. Your saved Resume, Skill Gap, Roadmap reports, and Student Job Portal remain active.'}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-7">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Planned Functional Scope
              </h2>
              <ul className="mt-5 space-y-3.5">
                {module.capabilities.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                    <Check
                      className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-7">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Foundation Architecture Readiness
              </h2>
              <ul className="mt-5 space-y-3.5">
                {module.architectureNotes.map((note) => (
                  <li key={note} className="flex items-start gap-3 text-sm text-slate-700">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-indigo-700 shrink-0 mt-2"
                      aria-hidden="true"
                    />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-12 pt-8 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-3">
              {PLATFORM_MODULES.map((item) => (
                <Link
                  key={item.id}
                  to={ROUTES.modulePath(item.slug)}
                  className={
                    item.slug === module.slug
                      ? 'px-3.5 py-2 rounded-lg text-xs font-medium bg-indigo-700 text-white'
                      : 'px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:border-indigo-300 hover:text-indigo-700 transition-colors'
                  }
                >
                  {item.number}. {item.shortTitle}
                </Link>
              ))}
            </div>

            <Button to={ROUTES.REGISTER} variant="primary" size="md">
              <span>Register for Early Access</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>
    </MainLayout>
  );
}
