import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { Button } from '../Button';
import { useAuth } from '../../hooks/useAuth';
import {
  applicationAssistantService,
  computeLocalDeterministicReadiness,
} from '../../services/applicationAssistantService';
import { resumeService } from '../../services/resumeService';
import { universalProfileService } from '../../services/universalProfileService';
import type {
  AiApplicationAssistantResponse,
  EmploymentType,
  ResumeAnalysisRecord,
  UniversalStudentProfileRecord,
  WorkplaceType,
} from '../../types';

interface AiApplicationAssistantModalProps {
  targetType: 'internal' | 'external' | 'campus';
  jobId: string;
  jobSnapshot: {
    title: string;
    companyName: string;
    location: string;
    workplaceType: WorkplaceType;
    employmentType: EmploymentType;
    requiredSkills: string[];
    description: string;
    graduationYears?: number[];
  };
  universalProfile?: UniversalStudentProfileRecord | null;
  onClose: () => void;
  onInsertCoverLetter?: (draft: string) => void;
}

export function AiApplicationAssistantModal({
  targetType,
  jobId,
  jobSnapshot,
  universalProfile: propUniversalProfile,
  onClose,
  onInsertCoverLetter,
}: AiApplicationAssistantModalProps) {
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [savedResumes, setSavedResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<string>('');
  const [loadedProfile, setLoadedProfile] =
    useState<UniversalStudentProfileRecord | null>(propUniversalProfile ?? null);
  const [customNote, setCustomNote] = useState('');
  const [isLoadingContext, setIsLoadingContext] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assistantResult, setAssistantResult] =
    useState<AiApplicationAssistantResponse | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    let active = true;
    if (!uid) {
      setIsLoadingContext(false);
      return;
    }

    Promise.allSettled([
      resumeService.getResumeAnalysisHistory(uid).catch(() => []),
      propUniversalProfile !== undefined
        ? Promise.resolve(propUniversalProfile)
        : universalProfileService.getUniversalProfile(uid).catch(() => null),
    ])
      .then(([resumesRes, profRes]) => {
        if (!active) return;
        const reports =
          resumesRes.status === 'fulfilled' ? resumesRes.value : [];
        const prof = profRes.status === 'fulfilled' ? profRes.value : null;
        setSavedResumes(reports);
        if (prof) setLoadedProfile(prof);
        const preferred =
          prof?.preferredResumeAnalysisId &&
          reports.some((r) => r.analysisId === prof.preferredResumeAnalysisId)
            ? prof.preferredResumeAnalysisId
            : reports[0]?.analysisId ?? '';
        setSelectedResumeId(preferred);
      })
      .finally(() => {
        if (active) setIsLoadingContext(false);
      });

    return () => {
      active = false;
    };
  }, [uid, propUniversalProfile]);

  const activeResume = useMemo(
    () => savedResumes.find((r) => r.analysisId === selectedResumeId) ?? null,
    [savedResumes, selectedResumeId],
  );

  const deterministicPreview = useMemo(() => {
    const resumeSkills = activeResume
      ? [
          ...activeResume.results.technicalSkills,
          ...activeResume.results.matchingSkills,
        ]
      : [];
    return computeLocalDeterministicReadiness({
      requiredSkills: jobSnapshot.requiredSkills,
      graduationYears: jobSnapshot.graduationYears,
      universalProfile: loadedProfile,
      resumeSkills,
    });
  }, [jobSnapshot, loadedProfile, activeResume]);

  const handleGenerate = async () => {
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const response = await applicationAssistantService.generatePreparation({
        targetType,
        jobId,
        resumeAnalysisId: selectedResumeId || undefined,
        customPromptNote: customNote.trim() || undefined,
        jobSnapshot: {
          title: jobSnapshot.title,
          companyName: jobSnapshot.companyName,
          location: jobSnapshot.location,
          workplaceType: jobSnapshot.workplaceType,
          employmentType: jobSnapshot.employmentType,
          requiredSkills: jobSnapshot.requiredSkills,
          description: jobSnapshot.description.slice(0, 3900),
        },
      });
      setAssistantResult(response);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to generate AI application preparation.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyCoverLetter = async () => {
    if (!assistantResult?.coverLetterDraft) return;
    try {
      await navigator.clipboard.writeText(assistantResult.coverLetterDraft);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      setErrorMsg('Clipboard copy was blocked by your browser.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`AI Application Assistant for ${jobSnapshot.title}`}
    >
      <div className="my-8 flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-indigo-700 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI Application Assistant &middot; Grounded Profile Alignment</span>
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 truncate mt-0.5">
              {jobSnapshot.title} — {jobSnapshot.companyName}
            </h2>
            <p className="text-xs text-slate-600">
              {jobSnapshot.location} &middot; {jobSnapshot.workplaceType} &middot;{' '}
              {jobSnapshot.employmentType}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Application Assistant"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Deterministic Pre-Check Strip */}
          <section className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Target className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                <span>Deterministic Profile &amp; Eligibility Pre-Check</span>
              </div>
              {deterministicPreview.readinessPercentage !== null && (
                <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                  {deterministicPreview.readinessPercentage}% skill alignment
                </span>
              )}
            </div>

            {deterministicPreview.eligibilityNotes.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {deterministicPreview.eligibilityNotes.join(' ')}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <p className="font-medium text-slate-700 mb-1">
                  Matched Skills ({deterministicPreview.matchedSkills.length})
                </p>
                <p className="text-slate-600">
                  {deterministicPreview.matchedSkills.length > 0
                    ? deterministicPreview.matchedSkills.join(', ')
                    : 'No overlapping required skills detected yet.'}
                </p>
              </div>
              <div>
                <p className="font-medium text-slate-700 mb-1">
                  Skills to Address ({deterministicPreview.missingSkills.length})
                </p>
                <p className="text-slate-600">
                  {deterministicPreview.missingSkills.length > 0
                    ? deterministicPreview.missingSkills.join(', ')
                    : 'All listed skills covered in your profile/resume.'}
                </p>
              </div>
            </div>
          </section>

          {/* Controls */}
          <section className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ai-assistant-resume"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Resume Analysis Context (Optional)
                </label>
                <select
                  id="ai-assistant-resume"
                  disabled={isLoadingContext || savedResumes.length === 0}
                  value={selectedResumeId}
                  onChange={(e) => setSelectedResumeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none disabled:bg-slate-50"
                >
                  {savedResumes.length === 0 ? (
                    <option value="">Use Universal Profile Only</option>
                  ) : (
                    savedResumes.map((r) => (
                      <option key={r.analysisId} value={r.analysisId}>
                        {r.fileName} — {r.targetRole} (Score {r.results.overallScore})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="ai-assistant-note"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Preparation Focus (Optional)
                </label>
                <input
                  id="ai-assistant-note"
                  type="text"
                  maxLength={300}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="e.g. Emphasize my TypeScript and internship project..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                AI suggestions strictly reference your saved profile and resume without fabricating credentials.
              </p>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isGenerating || isLoadingContext}
                onClick={() => void handleGenerate()}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isGenerating
                    ? 'Generating Tailored Prep...'
                    : assistantResult
                      ? 'Regenerate AI Prep'
                      : 'Generate AI Tailoring & Prep'}
                </span>
              </Button>
            </div>
          </section>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {assistantResult && (
            <div className="space-y-4 border-t border-slate-200 pt-4">
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 space-y-1">
                <p className="text-xs font-semibold text-indigo-800">
                  Readiness Summary ({assistantResult.deterministicSummary.readinessScore}/100)
                </p>
                <p className="text-sm font-medium text-slate-900">
                  {assistantResult.summaryHeadline}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                  <span>Tailored Resume Bullet Highlights</span>
                </h3>
                <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
                  {assistantResult.tailoredResumeHighlights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Personalized Cover Letter Draft
                  </h3>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleCopyCoverLetter()}
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copiedNotice ? 'Copied' : 'Copy Draft'}</span>
                    </Button>
                    {onInsertCoverLetter && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          onInsertCoverLetter(assistantResult.coverLetterDraft);
                          onClose();
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Use in Application Form</span>
                      </Button>
                    )}
                  </div>
                </div>
                <p className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs sm:text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                  {assistantResult.coverLetterDraft}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Likely Application Questions &amp; Grounded Responses
                </h3>
                <div className="space-y-3">
                  {assistantResult.likelyApplicationQuestions.map((qa, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-xs"
                    >
                      <p className="font-semibold text-slate-900">{qa.question}</p>
                      <p className="text-slate-600">{qa.guidance}</p>
                      <p className="rounded border border-slate-200 bg-white p-2.5 text-slate-800">
                        {qa.sampleAnswer}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Interview Prep Recommendations
                </h3>
                <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
                  {assistantResult.interviewPrepRecommendations.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>

              <p className="text-xs text-slate-500 border-t border-slate-200 pt-3">
                {assistantResult.groundedNotice}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Close Assistant
          </Button>
        </div>
      </div>
    </div>
  );
}
