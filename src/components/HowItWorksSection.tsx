import { WORKFLOW_STEPS } from '../utils/platformData';

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="bg-slate-50 border-y border-slate-200 py-20 sm:py-24 scroll-mt-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-indigo-700 mb-3">
            How It Works
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
            A Clear Workflow From Skill Baseline to Hiring Alignment
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Every step links candidate preparation with recruiter evaluation criteria so both sides operate with structured, transparent context.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((step) => (
            <div
              key={step.number}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 transition-colors duration-150 hover:border-indigo-300"
            >
              <div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <span className="font-mono tabular-nums text-xl font-semibold text-indigo-700">
                    {step.number}
                  </span>
                  <span className="text-xs text-slate-500">
                    Planned Stage
                  </span>
                </div>

                <h3 className="mt-5 font-display text-lg font-semibold text-slate-900">
                  {step.title}
                </h3>

                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {step.description}
                </p>
              </div>

              <p className="mt-6 pt-4 border-t border-slate-100 text-xs font-medium text-slate-500">
                {step.moduleReference}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
