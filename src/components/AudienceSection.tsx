import { ArrowRight } from 'lucide-react';
import { AUDIENCE_TRACKS } from '../utils/platformData';
import { Button } from './Button';
import { ImageWithFallback } from './ImageWithFallback';
import { cn } from '../utils/cn';

export function AudienceSection() {
  return (
    <div className="bg-white divide-y divide-slate-200">
      {AUDIENCE_TRACKS.map((track, index) => {
        const isRecruiter = track.id === 'recruiter';
        const sectionId = isRecruiter ? 'recruiters' : 'students';

        return (
          <section
            key={track.id}
            id={sectionId}
            className="py-20 sm:py-24 scroll-mt-16"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12 items-stretch">
                <div
                  className={cn(
                    'lg:col-span-6 flex flex-col justify-center',
                    isRecruiter ? 'lg:order-2' : 'lg:order-1',
                  )}
                >
                  <p className="text-sm font-medium text-indigo-700 mb-3">
                    {track.kicker}
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
                    {track.title}
                  </h2>
                  <p className="mt-4 text-base leading-relaxed text-slate-600">
                    {track.description}
                  </p>

                  <dl className="mt-8 space-y-5 border-t border-slate-200 pt-6">
                    {track.benefits.map((benefit, benefitIndex) => (
                      <div key={benefit.heading} className="flex gap-4">
                        <dt className="font-mono tabular-nums text-xs font-medium text-indigo-700 pt-1 shrink-0">
                          0{benefitIndex + 1}
                        </dt>
                        <div>
                          <dd className="font-display text-base font-semibold text-slate-900">
                            {benefit.heading}
                          </dd>
                          <dd className="mt-1 text-sm leading-relaxed text-slate-600">
                            {benefit.detail}
                          </dd>
                        </div>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-8">
                    <Button
                      to={track.ctaRoute}
                      variant={isRecruiter ? 'secondary' : 'primary'}
                      size="md"
                    >
                      <span>{track.ctaLabel}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div
                  className={cn(
                    'lg:col-span-6 flex',
                    isRecruiter ? 'lg:order-1' : 'lg:order-2',
                  )}
                >
                  <div className="w-full min-h-[280px] lg:min-h-[420px] rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
                    <ImageWithFallback
                      src={track.imageSrc}
                      alt={track.imageAlt}
                      fallbackLabel={track.kicker}
                      className="lg:h-full"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
