import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { MainLayout } from '../layouts/MainLayout';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ROUTES } from '../utils/routes';

interface LegalDocumentPageProps {
  kind: 'privacy' | 'terms';
}

export function LegalDocumentPage({ kind }: LegalDocumentPageProps) {
  const isPrivacy = kind === 'privacy';
  useDocumentTitle(
    isPrivacy
      ? 'Privacy Policy — TalentIQ AI'
      : 'Terms of Use — TalentIQ AI',
  );

  return (
    <MainLayout>
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8 space-y-8">
        <div>
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline underline-offset-4"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
          <div className="mt-4 flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              TalentIQ AI Policy
            </span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold text-slate-900 dark:text-white">
            {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
          </h1>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Effective Date: December 2026 &middot; Maintainer: Salannagari Kavya
          </p>
        </div>

        {isPrivacy ? (
          <div className="space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                1. Data Collected &amp; Purpose
              </h2>
              <p>
                TalentIQ AI stores account registration details (name, email, role, and institution or company name), student preparation records (resume analysis summaries, skill gaps, roadmaps, mock interviews, coding submissions, and assessments), and recruiter job requisitions/applications in Firebase Authentication and Cloud Firestore solely to power your workspace features.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                2. Role Isolation &amp; Access Controls
              </h2>
              <p>
                Private student preparation documents are protected by Cloud Firestore security rules and are never exposed to recruiter accounts. Recruiters only access candidate application profiles and attached resumes explicitly submitted to their own job postings.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                3. AI Processing &amp; External Feeds
              </h2>
              <p>
                Server-side AI endpoints communicate with Google Gemini AI without exposing secrets to browser clients. External job aggregator links direct candidates to external employer URLs governed by those respective organizations&apos; privacy notices.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                4. Account &amp; Data Deletion
              </h2>
              <p>
                Verified users may delete their account and owned workspace data at any time from My Profile or Recruiter Workspace Settings after re-authenticating with their password. Submitted application records attached to third-party hiring pipelines may remain closed/archived where required for audit integrity.
              </p>
            </section>
          </div>
        ) : (
          <div className="space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                1. Acceptable Platform Use
              </h2>
              <p>
                TalentIQ AI provides career readiness diagnostics, coding practice, interview rehearsal, and recruitment workflow tooling. Users must provide accurate account information, verify their email address, and respect role boundaries between candidate and recruiter workspaces.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                2. Advisory Nature of AI Feedback
              </h2>
              <p>
                AI resume scores, job compatibility summaries, interview feedback, coding hints, and career assistant responses are advisory tools designed to support preparation and review. Hiring decisions remain solely the responsibility of participating employers and recruiters.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                3. Assessment &amp; Sandbox Integrity
              </h2>
              <p>
                Users agree not to attempt unauthorized extraction of server-side answer keys, hidden test cases, or sandbox environment escape mechanisms during coding practice or timed placement assessments.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                4. Contact
              </h2>
              <p>
                Questions regarding these terms may be directed to{' '}
                <a
                  href="mailto:kavyasalannagari@gmail.com"
                  className="text-indigo-700 dark:text-indigo-400 underline"
                >
                  kavyasalannagari@gmail.com
                </a>
                .
              </p>
            </section>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
