import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Code2,
  LayoutDashboard,
  RefreshCw,
  X,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { CodingDashboardPanel } from '../../components/coding/CodingDashboardPanel';
import { CodingProblemDetailPanel } from '../../components/coding/CodingProblemDetailPanel';
import { CodingProblemLibraryPanel } from '../../components/coding/CodingProblemLibraryPanel';
import { CURATED_CODING_PROBLEMS_PUBLIC } from '../../data/codingProblemsPublic';
import { mapFirebaseError } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import type {
  CodingLanguage,
  CodingProblemPublic,
} from '../../schemas/codingSchema';
import { codingService } from '../../services/codingService';
import type {
  CodingDraftRecord,
  CodingProgressRecord,
  CodingSubmissionRecord,
} from '../../types';
import { computeCodingDashboardMetrics } from '../../utils/codingAnalytics';

type ActiveView = 'dashboard' | 'library' | 'detail';

function mergePublishedProblems(
  firestoreProblems: CodingProblemPublic[],
  curatedProblems: CodingProblemPublic[],
): CodingProblemPublic[] {
  const byId = new Map<string, CodingProblemPublic>();
  for (const p of curatedProblems) {
    byId.set(p.problemId, p);
  }
  for (const fp of firestoreProblems) {
    if (fp.isPublished) {
      byId.set(fp.problemId, fp);
    }
  }
  return Array.from(byId.values());
}

export function CodingPracticePage() {
  useDocumentTitle('Coding Practice & Problem Library — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [libraryTopicGroup, setLibraryTopicGroup] = useState<string>('all');
  const [problems, setProblems] = useState<CodingProblemPublic[]>(
    CURATED_CODING_PROBLEMS_PUBLIC,
  );
  const [submissions, setSubmissions] = useState<CodingSubmissionRecord[]>([]);
  const [progressList, setProgressList] = useState<CodingProgressRecord[]>([]);
  const [drafts, setDrafts] = useState<CodingDraftRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedProblem, setSelectedProblem] =
    useState<CodingProblemPublic | null>(null);
  const [selectedInitialLang, setSelectedInitialLang] = useState<
    CodingLanguage | undefined
  >(undefined);

  const [inspectedSubmission, setInspectedSubmission] =
    useState<CodingSubmissionRecord | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!uid) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const [firestoreProblems, subList, progList, draftList] = await Promise.all([
        codingService
          .listPublishedProblemsFromFirestore()
          .catch(() => [] as CodingProblemPublic[]),
        codingService
          .listSubmissions(uid)
          .catch(() => [] as CodingSubmissionRecord[]),
        codingService
          .listProgress(uid)
          .catch(() => [] as CodingProgressRecord[]),
        codingService.listDrafts(uid).catch(() => [] as CodingDraftRecord[]),
      ]);

      setProblems(
        mergePublishedProblems(firestoreProblems, CURATED_CODING_PROBLEMS_PUBLIC),
      );
      setSubmissions(subList);
      setProgressList(progList);
      setDrafts(draftList);
    } catch (err) {
      setLoadError(mapFirebaseError(err));
    } finally {
      setIsLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const metrics = useMemo(
    () =>
      computeCodingDashboardMetrics({
        problems,
        submissions,
        progressRecords: progressList,
        drafts,
      }),
    [problems, submissions, progressList, drafts],
  );

  const handleOpenProblem = (
    problem: CodingProblemPublic,
    initialLang?: CodingLanguage,
  ) => {
    setSelectedProblem(problem);
    setSelectedInitialLang(initialLang);
    setActiveView('detail');
  };

  const handleOpenLibrary = (topicGroup?: string) => {
    setLibraryTopicGroup(topicGroup ?? 'all');
    setActiveView('library');
  };

  const selectedProblemProgress = useMemo(() => {
    if (!selectedProblem) return null;
    return (
      progressList.find((p) => p.problemId === selectedProblem.problemId) ?? null
    );
  }, [progressList, selectedProblem]);

  return (
    <DashboardLayout
      pageTitle="Coding Practice"
      breadcrumb="Student Workspace / Coding Practice"
    >
      <div className="space-y-6">
        {/* Top Navigation Switcher */}
        {activeView !== 'detail' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setActiveView('dashboard')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeView === 'dashboard'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dashboard &amp; Analytics</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenLibrary()}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeView === 'library'
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Problem Library ({problems.length})</span>
              </button>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isLoading}
              onClick={() => void loadWorkspace()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </Button>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-900"
          >
            <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        {activeView === 'dashboard' && (
          <CodingDashboardPanel
            metrics={metrics}
            isLoading={isLoading}
            onOpenProblem={(p, l) => handleOpenProblem(p, l)}
            onOpenLibrary={handleOpenLibrary}
            onInspectSubmission={setInspectedSubmission}
          />
        )}

        {activeView === 'library' && (
          <CodingProblemLibraryPanel
            problems={problems}
            progressList={progressList}
            isLoading={isLoading}
            initialTopicGroup={libraryTopicGroup}
            onSelectProblem={(p, l) => handleOpenProblem(p, l)}
          />
        )}

        {activeView === 'detail' && selectedProblem && (
          <CodingProblemDetailPanel
            problem={selectedProblem}
            initialLanguage={selectedInitialLang}
            progress={selectedProblemProgress}
            drafts={drafts}
            onBack={() => setActiveView('library')}
          />
        )}

        {/* Inspect Submission Code Modal (Read-only view for historical Firestore records) */}
        {inspectedSubmission && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Inspect submission code"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          >
            <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {inspectedSubmission.problemTitle} &middot;{' '}
                    {inspectedSubmission.status}
                  </h3>
                  <p className="text-xs text-slate-600 font-mono">
                    {inspectedSubmission.language.toUpperCase()} &middot;{' '}
                    {inspectedSubmission.passedTests}/
                    {inspectedSubmission.totalTests} passed &middot;{' '}
                    {inspectedSubmission.executionTimeMs}ms
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedSubmission(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close submission modal"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                <pre className="rounded-lg bg-slate-950 p-4 text-xs font-mono text-slate-100 overflow-x-auto">
                  {inspectedSubmission.code}
                </pre>
                {(inspectedSubmission.compileError ||
                  inspectedSubmission.runtimeError) && (
                  <pre className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-mono text-rose-900 whitespace-pre-wrap">
                    {inspectedSubmission.compileError ||
                      inspectedSubmission.runtimeError}
                  </pre>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const prob = problems.find(
                        (p) => p.problemId === inspectedSubmission.problemId,
                      );
                      setInspectedSubmission(null);
                      if (prob) {
                        handleOpenProblem(prob, inspectedSubmission.language);
                      }
                    }}
                  >
                    View Problem Specification
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
