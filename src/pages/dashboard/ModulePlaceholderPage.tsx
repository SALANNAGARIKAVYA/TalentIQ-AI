import { ArrowLeft, Check, Clock } from 'lucide-react';
import { Button } from '../../components/Button';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { ROUTES } from '../../utils/routes';

interface ModulePlaceholderPageProps {
  title: string;
  moduleNumber: string;
  description: string;
  plannedCapabilities: string[];
  stageNotice?: string;
}

export function ModulePlaceholderPage({
  title,
  moduleNumber,
  description,
  plannedCapabilities,
  stageNotice,
}: ModulePlaceholderPageProps) {
  const { userProfile } = useAuth();
  const isRecruiter = userProfile?.role === 'recruiter';
  const overviewRoute = isRecruiter
    ? ROUTES.RECRUITER_DASHBOARD
    : ROUTES.STUDENT_DASHBOARD;
  const workspaceLabel = isRecruiter ? 'Recruiter Workspace' : 'Student Workspace';
  const defaultStageNotice = isRecruiter
    ? 'Recruiter Workspace Stage 3.1 (Authentication, Dashboard, and Company Profile) is active. No simulated job postings, applicants, or hiring metrics are shown here.'
    : 'Student Career Suite modules (Resume Analyzer, Skill Gap Analysis, Learning Roadmap, and Career Reports) are active. No simulated AI output or placeholder records are shown here.';

  useDocumentTitle(`${title} — TalentIQ AI`);

  return (
    <DashboardLayout
      pageTitle={title}
      breadcrumb={`${workspaceLabel} / ${title}`}
    >
      <div className="max-w-3xl space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-medium text-indigo-700">
              Module {moduleNumber}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-violet-700">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Coming Soon</span>
            </span>
          </div>

          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {title}
            </h2>
            <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-slate-600">
              {description}
            </p>
          </div>

          <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 text-sm text-indigo-950 leading-relaxed">
            {stageNotice ?? defaultStageNotice}
          </div>

          <div className="pt-2 border-t border-slate-100">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Planned Capabilities
            </h3>
            <ul className="mt-3.5 space-y-2.5">
              {plannedCapabilities.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-sm text-slate-700"
                >
                  <Check
                    className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <Button to={overviewRoute} variant="secondary" size="sm">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Overview</span>
            </Button>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
