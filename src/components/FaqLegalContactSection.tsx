import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ExternalLink, Mail, ShieldCheck } from 'lucide-react';
import { ROUTES } from '../utils/routes';

const FAQ_ITEMS = [
  {
    question: 'How does TalentIQ AI analyze resumes and calculate readiness scores?',
    answer:
      'Resume parsing and skill-gap reports run on the Express server via Google Gemini AI and are combined with deterministic calculations from your verified profile, assessments, mock interviews, and coding submissions stored in Cloud Firestore. Scores are never fabricated when records are absent.',
  },
  {
    question: 'Can recruiters access my private AI resume reports or practice sessions?',
    answer:
      'No. Cloud Firestore security rules strictly isolate student private subcollections (resumeAnalyses, skillGapAnalyses, learningRoadmaps, mockInterviews, codingSubmissions, and careerAssistantThreads) to the verified student owner. Recruiters only view candidate application materials explicitly submitted to their job postings.',
  },
  {
    question: 'Where do external job listings come from and how are they verified?',
    answer:
      'External job listings are synchronized from official provider feeds configured by platform administrators (such as Adzuna, Remotive, Greenhouse, Lever, and curated company feeds), preserving source attribution and direct HTTPS application URLs.',
  },
  {
    question: 'How are timed coding and placement assessments secured?',
    answer:
      'Assessment answer keys and hidden coding test cases stay isolated on the server or under server-sealed cryptographic keys. Timed examinations enforce countdown deadlines and separate deterministic execution verdicts from advisory AI feedback.',
  },
  {
    question: 'Can I delete my TalentIQ AI account and personal workspace data?',
    answer:
      'Yes. Verified students and recruiters can permanently delete their account and personal Cloud Firestore workspace records anytime from My Profile or Recruiter Settings after re-authenticating with their current password.',
  },
];

export function FaqLegalContactSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-16">
        {/* Frequently Asked Questions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              Platform Clarity
            </p>
            <h2
              id="faq-heading"
              className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white"
            >
              Frequently Asked Questions
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Transparent details on data ownership, security boundaries, AI scoring accountability, and recruitment workflows.
            </p>
          </div>

          <div className="lg:col-span-7 divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <span className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Contact & Legal Summary */}
        <div
          id="contact"
          className="grid grid-cols-1 md:grid-cols-2 gap-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
              <Mail className="h-4 w-4" aria-hidden="true" />
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Contact &amp; Engineering Support
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              TalentIQ AI is developed and maintained by{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Salannagari Kavya
              </span>
              . For technical issues, security disclosures, or repository contributions, reach out via GitHub or the project maintainer email.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium">
              <a
                href="https://github.com/SALANNAGARIKAVYA/TalentIQ-AI"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 hover:underline underline-offset-4"
              >
                <span>GitHub Repository</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="mailto:kavyasalannagari@gmail.com"
                className="text-slate-700 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 hover:underline underline-offset-4"
              >
                kavyasalannagari@gmail.com
              </a>
            </div>
          </div>

          <div className="space-y-3 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 pt-5 md:pt-0 md:pl-8">
            <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Privacy &amp; Platform Policies
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Review how TalentIQ AI handles email verification, Cloud Firestore document isolation, AI advisory boundaries, and user-initiated account deletion.
            </p>
            <div className="flex flex-wrap items-center gap-5 pt-1 text-xs font-semibold">
              <Link
                to={ROUTES.PRIVACY}
                className="text-indigo-700 dark:text-indigo-400 hover:underline underline-offset-4"
              >
                Read Privacy Policy
              </Link>
              <Link
                to={ROUTES.TERMS}
                className="text-indigo-700 dark:text-indigo-400 hover:underline underline-offset-4"
              >
                Read Terms of Use
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
