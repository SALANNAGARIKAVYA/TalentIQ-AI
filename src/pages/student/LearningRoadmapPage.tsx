import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Code2,
  Download,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { LearningPreferencesForm } from '../../components/learningRoadmap/LearningPreferencesForm';
import { RoadmapCalendarAndTimeline } from '../../components/learningRoadmap/RoadmapCalendarAndTimeline';
import { RoadmapCapstoneCard } from '../../components/learningRoadmap/RoadmapCapstoneCard';
import { RoadmapDailyTasks } from '../../components/learningRoadmap/RoadmapDailyTasks';
import { RoadmapSummaryMetrics } from '../../components/learningRoadmap/RoadmapSummaryMetrics';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  LearningRoadmapServiceError,
  doPreferencesMatch,
  formatRoadmapFirestoreError,
  isRoadmapFirestorePermissionError,
  learningRoadmapService,
} from '../../services/learningRoadmapService';
import {
  formatFirestoreActionError,
  skillGapService,
} from '../../services/skillGapService';
import { assessmentService } from '../../services/assessmentService';
import { codingService } from '../../services/codingService';
import {
  AssessmentReportRecord,
  AssessmentStudyPlanRecord,
  CodingStudyPlanRecord,
  DEFAULT_LEARNING_PREFERENCES,
  LearningPreferences,
  LearningRoadmapData,
  LearningRoadmapProgressPayload,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  SkillGapAnalysisRecord,
} from '../../types';
import { computeRoadmapProgress } from '../../utils/roadmapProgress';
import { ROUTES } from '../../utils/routes';
import {
  downloadAssessmentReportPdf,
  downloadLearningProgressPdf,
  downloadLearningRoadmapPdf,
} from '../../services/pdfReportService';

interface CategorizedAlert {
  title: string;
  message: string;
}

interface UnsavedRoadmapDraft {
  draftRoadmapId: string;
  sourceSkillGapAnalysisId: string;
  sourceFileName: string;
  targetRole: string;
  preferences: LearningPreferences;
  roadmap: LearningRoadmapData;
}

function formatRecordDate(record: {
  createdAt?: { toDate: () => Date } | null;
}): string {
  if (!record.createdAt) return 'Saved';
  return record.createdAt.toDate().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function categorizeRoadmapGenerationError(error: unknown): CategorizedAlert {
  if (error instanceof LearningRoadmapServiceError) {
    if (error.source === 'firestore' || error.isPermissionDenied) {
      return {
        title: 'Cloud Firestore Permission Error',
        message: error.message,
      };
    }
    if (error.source === 'auth') {
      return {
        title: 'Authentication Verification Required',
        message: error.message,
      };
    }
    if (error.source === 'network') {
      return {
        title: 'Server Connection Error',
        message: error.message,
      };
    }
    if (error.source === 'validation') {
      return {
        title: 'Roadmap Validation Error',
        message: error.message,
      };
    }
    return {
      title: 'Gemini AI Roadmap Error',
      message: error.message,
    };
  }

  if (isRoadmapFirestorePermissionError(error)) {
    const formatted = formatRoadmapFirestoreError(error);
    return {
      title: 'Cloud Firestore Permission Error',
      message: formatted.message,
    };
  }

  return {
    title: 'Gemini AI Roadmap Error',
    message:
      error instanceof Error
        ? error.message
        : 'Unable to generate your personalized roadmap right now. Please try again.',
  };
}

export function LearningRoadmapPage() {
  useDocumentTitle('AI Learning Roadmap — TalentIQ AI');
  const location = useLocation();
  const preselectedGapAnalysisId =
    (location.state as { preselectedGapAnalysisId?: string } | null)
      ?.preselectedGapAnalysisId ?? '';
  const { userProfile, firebaseUser } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const studentName =
    userProfile?.fullName || firebaseUser?.displayName || 'Authenticated Student';

  const [skillGapReports, setSkillGapReports] = useState<SkillGapAnalysisRecord[]>(
    [],
  );
  const [selectedGapId, setSelectedGapId] = useState('');
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<CategorizedAlert | null>(
    null,
  );

  const [savedRoadmaps, setSavedRoadmaps] = useState<LearningRoadmapRecord[]>([]);
  const [progressByRoadmapId, setProgressByRoadmapId] = useState<
    Record<string, LearningRoadmapProgressRecord>
  >({});
  const [roadmapsWarning, setRoadmapsWarning] = useState<CategorizedAlert | null>(
    null,
  );
  const [assessmentStudyPlans, setAssessmentStudyPlans] = useState<
    AssessmentStudyPlanRecord[]
  >([]);
  const [assessmentReports, setAssessmentReports] = useState<
    AssessmentReportRecord[]
  >([]);
  const [activeAssessmentPlanId, setActiveAssessmentPlanId] = useState('');
  const [togglingAssessmentDay, setTogglingAssessmentDay] = useState<string | null>(
    null,
  );
  const [codingStudyPlans, setCodingStudyPlans] = useState<CodingStudyPlanRecord[]>(
    [],
  );
  const [activeCodingPlanId, setActiveCodingPlanId] = useState('');
  const [togglingCodingDay, setTogglingCodingDay] = useState<string | null>(null);

  const [activeRoadmapId, setActiveRoadmapId] = useState('');
  const [unsavedDraft, setUnsavedDraft] = useState<UnsavedRoadmapDraft | null>(
    null,
  );
  const [draftProgress, setDraftProgress] = useState<{
    completedTaskIds: string[];
    completedCapstoneItemIds: string[];
  }>({ completedTaskIds: [], completedCapstoneItemIds: [] });

  const [preferences, setPreferences] = useState<LearningPreferences>(
    DEFAULT_LEARNING_PREFERENCES,
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isRetryingSave, setIsRetryingSave] = useState(false);
  const [isSavingProgress, setIsSavingProgress] = useState(false);
  const [generationError, setGenerationError] = useState<CategorizedAlert | null>(
    null,
  );
  const [saveWarning, setSaveWarning] = useState<CategorizedAlert | null>(null);
  const [progressWarning, setProgressWarning] = useState<CategorizedAlert | null>(
    null,
  );

  const [selectedMilestoneFilter, setSelectedMilestoneFilter] = useState('all');
  const [expandedDays, setExpandedDays] = useState<Record<number, boolean>>({
    1: true,
  });

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const activeGenTokenRef = useRef(0);
  const inFlightRetrySaveRef = useRef(false);
  const progressWriteChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingProgressSavesRef = useRef(0);
  const permissionBlockedRoadmapsRef = useRef<Record<string, boolean>>({});
  const pendingSyncByRoadmapRef = useRef<
    Record<
      string,
      { completedTaskIds: string[]; completedCapstoneItemIds: string[] }
    >
  >({});
  const [permissionBlockedRoadmapId, setPermissionBlockedRoadmapId] = useState('');
  const inFlightGenerateRef = useRef<
    Map<
      string,
      Promise<{
        generated: Awaited<
          ReturnType<typeof learningRoadmapService.generateRoadmapWithAI>
        >;
        saved?: Awaited<ReturnType<typeof learningRoadmapService.saveRoadmap>>;
        saveError?: unknown;
      }>
    >
  >(new Map());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const selectedGap = useMemo(
    () =>
      skillGapReports.find((item) => item.analysisId === selectedGapId) ??
      skillGapReports[0] ??
      null,
    [skillGapReports, selectedGapId],
  );

  const activeSavedRoadmap = useMemo(
    () =>
      savedRoadmaps.find((item) => item.roadmapId === activeRoadmapId) ?? null,
    [savedRoadmaps, activeRoadmapId],
  );

  const matchingSavedRoadmap = useMemo(() => {
    if (!selectedGap) return null;
    return (
      savedRoadmaps.find(
        (item) =>
          item.sourceSkillGapAnalysisId === selectedGap.analysisId &&
          doPreferencesMatch(item.preferences, preferences),
      ) ?? null
    );
  }, [savedRoadmaps, selectedGap, preferences]);

  const displayedRoadmap: LearningRoadmapData | null = unsavedDraft
    ? unsavedDraft.roadmap
    : activeSavedRoadmap?.roadmap ?? null;

  const displayedMeta = unsavedDraft
    ? {
        targetRole: unsavedDraft.targetRole,
        sourceFileName: unsavedDraft.sourceFileName,
        preferences: unsavedDraft.preferences,
        isSaved: false,
      }
    : activeSavedRoadmap
      ? {
          targetRole: activeSavedRoadmap.targetRole,
          sourceFileName: activeSavedRoadmap.sourceFileName,
          preferences: activeSavedRoadmap.preferences,
          isSaved: true,
        }
      : null;

  const rawProgressForDisplayed = useMemo(() => {
    if (unsavedDraft) return draftProgress;
    if (!activeSavedRoadmap) return null;
    return progressByRoadmapId[activeSavedRoadmap.roadmapId] ?? null;
  }, [unsavedDraft, draftProgress, activeSavedRoadmap, progressByRoadmapId]);

  const computedProgress = useMemo(() => {
    if (!displayedRoadmap) return null;
    return computeRoadmapProgress(displayedRoadmap, rawProgressForDisplayed);
  }, [displayedRoadmap, rawProgressForDisplayed]);

  const loadWorkspaceData = useCallback(async () => {
    const seq = ++loadSeqRef.current;

    if (!uid) {
      if (mountedRef.current) {
        setIsLoadingWorkspace(false);
      }
      return;
    }

    if (mountedRef.current) {
      setIsLoadingWorkspace(true);
      setWorkspaceError(null);
      setRoadmapsWarning(null);
      setGenerationError(null);
      setSaveWarning(null);
      setProgressWarning(null);
      permissionBlockedRoadmapsRef.current = {};
      pendingSyncByRoadmapRef.current = {};
      setPermissionBlockedRoadmapId('');
    }

    try {
      const [
        gapReports,
        roadmaps,
        progressMap,
        assessmentPlans,
        evalAssessmentReports,
        codingPlanList,
      ] = await Promise.all([
        skillGapService.getSkillGapHistory(uid),
        learningRoadmapService.getSavedRoadmaps(uid).catch((err) => {
          if (mountedRef.current && loadSeqRef.current === seq) {
            const formatted = formatRoadmapFirestoreError(err);
            setRoadmapsWarning({
              title: formatted.isPermissionDenied
                ? 'Cloud Firestore Permission Error (Saved Roadmaps)'
                : 'Unable to Load Saved Roadmaps',
              message: formatted.message,
            });
          }
          return [] as LearningRoadmapRecord[];
        }),
        learningRoadmapService.getAllRoadmapProgress(uid).catch((err) => {
          if (mountedRef.current && loadSeqRef.current === seq) {
            const formatted = formatRoadmapFirestoreError(err);
            setProgressWarning({
              title: formatted.isPermissionDenied
                ? 'Cloud Firestore Permission Error (Roadmap Progress)'
                : 'Unable to Load Roadmap Progress',
              message: formatted.message,
            });
          }
          return {} as Record<string, LearningRoadmapProgressRecord>;
        }),
        assessmentService
          .getAssessmentStudyPlans(uid)
          .catch(() => [] as AssessmentStudyPlanRecord[]),
        assessmentService
          .getAssessmentReports(uid)
          .catch(() => [] as AssessmentReportRecord[]),
        codingService
          .listCodingStudyPlans(uid)
          .catch(() => [] as CodingStudyPlanRecord[]),
      ]);

      if (!mountedRef.current || loadSeqRef.current !== seq) return;

      setSkillGapReports(gapReports);
      setSavedRoadmaps(roadmaps);
      setProgressByRoadmapId(progressMap);
      setAssessmentStudyPlans(assessmentPlans);
      setAssessmentReports(evalAssessmentReports);
      setCodingStudyPlans(codingPlanList);
      if (assessmentPlans.length > 0) {
        setActiveAssessmentPlanId((prev) =>
          assessmentPlans.some((p) => p.planId === prev)
            ? prev
            : assessmentPlans[0].planId,
        );
      } else {
        setActiveAssessmentPlanId('');
      }
      if (codingPlanList.length > 0) {
        setActiveCodingPlanId((prev) =>
          codingPlanList.some((p) => p.planId === prev)
            ? prev
            : codingPlanList[0].planId,
        );
      } else {
        setActiveCodingPlanId('');
      }

      if (gapReports.length > 0) {
        const preferredGap = preselectedGapAnalysisId
          ? gapReports.find((item) => item.analysisId === preselectedGapAnalysisId)
          : undefined;
        const latestGap = preferredGap ?? gapReports[0];
        setSelectedGapId(latestGap.analysisId);

        const linkedRoadmap =
          roadmaps.find(
            (r) => r.sourceSkillGapAnalysisId === latestGap.analysisId,
          ) ??
          roadmaps[0] ??
          null;

        if (linkedRoadmap) {
          setActiveRoadmapId(linkedRoadmap.roadmapId);
          setPreferences(linkedRoadmap.preferences);
          setUnsavedDraft(null);
          const initialProg = progressMap[linkedRoadmap.roadmapId];
          const computed = computeRoadmapProgress(
            linkedRoadmap.roadmap,
            initialProg ?? null,
          );
          setExpandedDays({ [computed.currentLearningDay]: true });
        } else {
          setActiveRoadmapId('');
        }
      }
    } catch (error) {
      if (!mountedRef.current || loadSeqRef.current !== seq) return;
      const formatted = formatFirestoreActionError(error);
      setWorkspaceError({
        title: formatted.isPermissionDenied
          ? 'Cloud Firestore Permission Error (Skill Gap Reports)'
          : 'Unable to Load Skill Gap Evaluations',
        message: formatted.message,
      });
    } finally {
      if (mountedRef.current && loadSeqRef.current === seq) {
        setIsLoadingWorkspace(false);
      }
    }
  }, [uid, preselectedGapAnalysisId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleSelectGapId = (gapId: string) => {
    setSelectedGapId(gapId);
    setGenerationError(null);
    setSaveWarning(null);
    setProgressWarning(null);
    setUnsavedDraft(null);
    setSelectedMilestoneFilter('all');

    const linkedRoadmap = savedRoadmaps.find(
      (item) => item.sourceSkillGapAnalysisId === gapId,
    );
    if (linkedRoadmap) {
      setActiveRoadmapId(linkedRoadmap.roadmapId);
      setPreferences(linkedRoadmap.preferences);
      const computed = computeRoadmapProgress(
        linkedRoadmap.roadmap,
        progressByRoadmapId[linkedRoadmap.roadmapId] ?? null,
      );
      setExpandedDays({ [computed.currentLearningDay]: true });
    } else {
      setActiveRoadmapId('');
    }
  };

  const handleGenerateRoadmap = async (forceRegenerate = false) => {
    if (!uid || !selectedGap) return;

    setGenerationError(null);
    setSaveWarning(null);
    setProgressWarning(null);

    // Check saved roadmaps first unless the user explicitly asked for a fresh variation.
    if (!forceRegenerate && matchingSavedRoadmap) {
      setUnsavedDraft(null);
      setActiveRoadmapId(matchingSavedRoadmap.roadmapId);
      setSelectedMilestoneFilter('all');
      const computed = computeRoadmapProgress(
        matchingSavedRoadmap.roadmap,
        progressByRoadmapId[matchingSavedRoadmap.roadmapId] ?? null,
      );
      setExpandedDays({ [computed.currentLearningDay]: true });
      return;
    }

    const requestKey = `${uid}:${selectedGap.analysisId}:${preferences.durationDays}-${preferences.dailyHours}-${preferences.learningLevel}-${preferences.learningStyle}`;
    const token = ++activeGenTokenRef.current;

    setIsGenerating(true);

    let sharedPromise = inFlightGenerateRef.current.get(requestKey);
    if (!sharedPromise) {
      const plannedRoadmapId = learningRoadmapService.createDraftRoadmapId(uid);
      sharedPromise = (async () => {
        const generated = await learningRoadmapService.generateRoadmapWithAI(
          selectedGap,
          preferences,
        );

        try {
          const saved = await learningRoadmapService.saveRoadmap(uid, {
            roadmapId: plannedRoadmapId,
            sourceSkillGapAnalysisId: generated.sourceSkillGapAnalysisId,
            sourceFileName: selectedGap.sourceFileName,
            targetRole: generated.targetRole,
            preferences: generated.preferences,
            roadmap: generated.roadmap,
          });
          return { generated, saved, plannedRoadmapId };
        } catch (saveError) {
          return { generated, saveError, plannedRoadmapId };
        }
      })().finally(() => {
        inFlightGenerateRef.current.delete(requestKey);
      });

      inFlightGenerateRef.current.set(requestKey, sharedPromise);
    }

    try {
      const outcome = await sharedPromise;
      if (!mountedRef.current || activeGenTokenRef.current !== token) return;

      setSelectedMilestoneFilter('all');

      if (outcome.saved) {
        const { roadmapRecord, progressRecord } = outcome.saved;
        setUnsavedDraft(null);
        setSavedRoadmaps((prev) => [
          roadmapRecord,
          ...prev.filter((r) => r.roadmapId !== roadmapRecord.roadmapId),
        ]);
        setProgressByRoadmapId((prev) => ({
          ...prev,
          [roadmapRecord.roadmapId]: progressRecord,
        }));
        setActiveRoadmapId(roadmapRecord.roadmapId);
        setExpandedDays({ 1: true });
      } else {
        // Keep generated roadmap in memory with its deterministic draftRoadmapId so Retry Save
        // persists it directly without calling Gemini again or creating duplicates.
        setActiveRoadmapId('');
        setDraftProgress({ completedTaskIds: [], completedCapstoneItemIds: [] });
        setUnsavedDraft({
          draftRoadmapId:
            (outcome as { plannedRoadmapId?: string }).plannedRoadmapId ??
            learningRoadmapService.createDraftRoadmapId(uid),
          sourceSkillGapAnalysisId: outcome.generated.sourceSkillGapAnalysisId,
          sourceFileName: selectedGap.sourceFileName,
          targetRole: outcome.generated.targetRole,
          preferences: outcome.generated.preferences,
          roadmap: outcome.generated.roadmap,
        });
        setExpandedDays({ 1: true });

        if (outcome.saveError) {
          const formatted = formatRoadmapFirestoreError(outcome.saveError);
          setSaveWarning({
            title: formatted.isPermissionDenied
              ? 'Cloud Firestore Save Permission Denied'
              : 'Roadmap Generated — Save Failed',
            message: `Your personalized roadmap was generated by Gemini AI, but saving to Cloud Firestore failed: ${formatted.message}`,
          });
        }
      }
    } catch (error) {
      if (!mountedRef.current || activeGenTokenRef.current !== token) return;
      setGenerationError(categorizeRoadmapGenerationError(error));
    } finally {
      if (mountedRef.current && activeGenTokenRef.current === token) {
        setIsGenerating(false);
      }
    }
  };

  const handleRetrySaveDraft = async () => {
    if (!uid || !unsavedDraft || inFlightRetrySaveRef.current) return;
    inFlightRetrySaveRef.current = true;
    setIsRetryingSave(true);
    setSaveWarning(null);
    setProgressWarning(null);

    try {
      const hasDraftCompletions =
        draftProgress.completedTaskIds.length > 0 ||
        draftProgress.completedCapstoneItemIds.length > 0;
      const computedDraft = hasDraftCompletions
        ? computeRoadmapProgress(unsavedDraft.roadmap, draftProgress)
        : null;

      const { roadmapRecord, progressRecord } =
        await learningRoadmapService.saveRoadmap(uid, {
          roadmapId: unsavedDraft.draftRoadmapId,
          sourceSkillGapAnalysisId: unsavedDraft.sourceSkillGapAnalysisId,
          sourceFileName: unsavedDraft.sourceFileName,
          targetRole: unsavedDraft.targetRole,
          preferences: unsavedDraft.preferences,
          roadmap: unsavedDraft.roadmap,
          ...(computedDraft
            ? {
                initialProgress: {
                  completedTaskIds: computedDraft.completedTaskIds,
                  completedMilestoneIds: computedDraft.completedMilestoneIds,
                  completedCapstoneItemIds: computedDraft.completedCapstoneItemIds,
                  currentDay: computedDraft.currentLearningDay,
                },
              }
            : {}),
        });

      const finalProgress = progressRecord;

      if (!mountedRef.current) return;
      setSavedRoadmaps((prev) => [
        roadmapRecord,
        ...prev.filter((item) => item.roadmapId !== roadmapRecord.roadmapId),
      ]);
      setProgressByRoadmapId((prev) => ({
        ...prev,
        [roadmapRecord.roadmapId]: finalProgress,
      }));
      setActiveRoadmapId(roadmapRecord.roadmapId);
      setUnsavedDraft(null);
      setDraftProgress({ completedTaskIds: [], completedCapstoneItemIds: [] });
    } catch (error) {
      if (!mountedRef.current) return;
      const formatted = formatRoadmapFirestoreError(error);
      setSaveWarning({
        title: formatted.isPermissionDenied
          ? 'Cloud Firestore Save Permission Denied'
          : 'Unable to Save Roadmap',
        message: formatted.message,
      });
    } finally {
      inFlightRetrySaveRef.current = false;
      if (mountedRef.current) {
        setIsRetryingSave(false);
      }
    }
  };

  const persistProgressUpdate = async (
    nextTaskIds: string[],
    nextCapstoneIds: string[],
    options?: { allowPermissionRetry?: boolean },
  ) => {
    if (unsavedDraft) {
      setDraftProgress({
        completedTaskIds: nextTaskIds,
        completedCapstoneItemIds: nextCapstoneIds,
      });
      return;
    }

    if (!uid || !activeSavedRoadmap) return;

    const roadmapId = activeSavedRoadmap.roadmapId;
    const prevRecord = progressByRoadmapId[roadmapId];

    const computed = computeRoadmapProgress(activeSavedRoadmap.roadmap, {
      completedTaskIds: nextTaskIds,
      completedCapstoneItemIds: nextCapstoneIds,
    });

    const payload: LearningRoadmapProgressPayload = {
      roadmapId,
      uid,
      completedTaskIds: computed.completedTaskIds,
      completedMilestoneIds: computed.completedMilestoneIds,
      completedCapstoneItemIds: computed.completedCapstoneItemIds,
      currentDay: computed.currentLearningDay,
    };

    if (options?.allowPermissionRetry) {
      delete permissionBlockedRoadmapsRef.current[roadmapId];
      if (permissionBlockedRoadmapId === roadmapId) {
        setPermissionBlockedRoadmapId('');
      }
    }

    // Update local UI state and store pending sync payload if automatic writes are paused
    // so Retry Sync persists the user's latest selections without repeated automatic writes.
    setProgressByRoadmapId((prev) => ({
      ...prev,
      [roadmapId]: {
        ...payload,
        updatedAt: prevRecord?.updatedAt ?? null,
      },
    }));

    if (permissionBlockedRoadmapsRef.current[roadmapId]) {
      pendingSyncByRoadmapRef.current[roadmapId] = {
        completedTaskIds: nextTaskIds,
        completedCapstoneItemIds: nextCapstoneIds,
      };
      return;
    }

    setProgressWarning(null);
    pendingProgressSavesRef.current += 1;
    setIsSavingProgress(true);

    const queuedWrite = progressWriteChainRef.current.then(async () => {
      if (permissionBlockedRoadmapsRef.current[roadmapId]) {
        return;
      }
      const persisted = await learningRoadmapService.saveRoadmapProgress(
        uid,
        payload,
      );
      if (!mountedRef.current) return;
      delete pendingSyncByRoadmapRef.current[roadmapId];
      setProgressByRoadmapId((prev) => ({
        ...prev,
        [roadmapId]: persisted,
      }));
    });

    progressWriteChainRef.current = queuedWrite.catch(() => undefined);

    try {
      await queuedWrite;
    } catch (error) {
      if (!mountedRef.current) return;
      const formatted = formatRoadmapFirestoreError(error);
      if (formatted.isPermissionDenied) {
        permissionBlockedRoadmapsRef.current[roadmapId] = true;
        pendingSyncByRoadmapRef.current[roadmapId] = {
          completedTaskIds: nextTaskIds,
          completedCapstoneItemIds: nextCapstoneIds,
        };
        setPermissionBlockedRoadmapId(roadmapId);
      } else {
        // Roll back optimistic progress update on transient non-permission failures
        setProgressByRoadmapId((prev) => {
          if (!prevRecord) {
            const copy = { ...prev };
            delete copy[roadmapId];
            return copy;
          }
          return { ...prev, [roadmapId]: prevRecord };
        });
      }
      setProgressWarning({
        title: formatted.isPermissionDenied
          ? 'Cloud Firestore Permission Error (Progress Tracking)'
          : 'Unable to Save Learning Progress',
        message: formatted.message,
      });
    } finally {
      pendingProgressSavesRef.current = Math.max(
        0,
        pendingProgressSavesRef.current - 1,
      );
      if (mountedRef.current && pendingProgressSavesRef.current === 0) {
        setIsSavingProgress(false);
      }
    }
  };

  const handleManualRetryProgressSync = () => {
    if (!computedProgress || !activeSavedRoadmap) return;
    const pending =
      pendingSyncByRoadmapRef.current[activeSavedRoadmap.roadmapId];
    void persistProgressUpdate(
      pending ? pending.completedTaskIds : computedProgress.completedTaskIds,
      pending
        ? pending.completedCapstoneItemIds
        : computedProgress.completedCapstoneItemIds,
      { allowPermissionRetry: true },
    );
  };

  const handleToggleTaskComplete = (taskId: string) => {
    if (!computedProgress) return;
    const exists = computedProgress.completedTaskSet.has(taskId);
    const nextTasks = exists
      ? computedProgress.completedTaskIds.filter((id) => id !== taskId)
      : [...computedProgress.completedTaskIds, taskId];
    void persistProgressUpdate(
      nextTasks,
      computedProgress.completedCapstoneItemIds,
    );
  };

  const handleToggleCapstoneItem = (itemId: string) => {
    if (!computedProgress) return;
    const exists = computedProgress.completedCapstoneSet.has(itemId);
    const nextCapstone = exists
      ? computedProgress.completedCapstoneItemIds.filter((id) => id !== itemId)
      : [...computedProgress.completedCapstoneItemIds, itemId];
    void persistProgressUpdate(computedProgress.completedTaskIds, nextCapstone);
  };

  const scrollToDay = (dayNumber: number) => {
    setSelectedMilestoneFilter('all');
    setExpandedDays((prev) => ({ ...prev, [dayNumber]: true }));
    window.setTimeout(() => {
      const target = document.getElementById(`roadmap-day-${dayNumber}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleContinueLearning = () => {
    if (!computedProgress) return;
    scrollToDay(computedProgress.currentLearningDay);
  };

  const handleLoadSavedRoadmap = (record: LearningRoadmapRecord) => {
    setGenerationError(null);
    setSaveWarning(null);
    setProgressWarning(null);
    setUnsavedDraft(null);
    setSelectedMilestoneFilter('all');
    setActiveRoadmapId(record.roadmapId);
    setPreferences(record.preferences);

    if (
      record.sourceSkillGapAnalysisId &&
      skillGapReports.some(
        (g) => g.analysisId === record.sourceSkillGapAnalysisId,
      )
    ) {
      setSelectedGapId(record.sourceSkillGapAnalysisId);
    }

    const computed = computeRoadmapProgress(
      record.roadmap,
      progressByRoadmapId[record.roadmapId] ?? null,
    );
    setExpandedDays({ [computed.currentLearningDay]: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSavedRoadmap = async (roadmapId: string) => {
    if (!uid) return;
    try {
      await learningRoadmapService.deleteRoadmap(uid, roadmapId);
      setSavedRoadmaps((prev) =>
        prev.filter((item) => item.roadmapId !== roadmapId),
      );
      setProgressByRoadmapId((prev) => {
        const copy = { ...prev };
        delete copy[roadmapId];
        return copy;
      });
      if (activeRoadmapId === roadmapId) {
        setActiveRoadmapId('');
      }
    } catch (error) {
      const formatted = formatRoadmapFirestoreError(error);
      setRoadmapsWarning({
        title: formatted.isPermissionDenied
          ? 'Cloud Firestore Delete Permission Error'
          : 'Unable to Delete Saved Roadmap',
        message: formatted.message,
      });
    }
  };

  const activeAssessmentPlan = useMemo(
    () =>
      assessmentStudyPlans.find((p) => p.planId === activeAssessmentPlanId) ??
      assessmentStudyPlans[0] ??
      null,
    [assessmentStudyPlans, activeAssessmentPlanId],
  );

  const handleToggleAssessmentPlanDay = async (
    plan: AssessmentStudyPlanRecord,
    dayNumber: number,
  ) => {
    if (!uid) return;
    const key = `${plan.planId}:${dayNumber}`;
    setTogglingAssessmentDay(key);
    const exists = plan.completedDays.includes(dayNumber);
    const nextDays = exists
      ? plan.completedDays.filter((d) => d !== dayNumber)
      : [...plan.completedDays, dayNumber].sort((a, b) => a - b);

    setAssessmentStudyPlans((prev) =>
      prev.map((item) =>
        item.planId === plan.planId ? { ...item, completedDays: nextDays } : item,
      ),
    );

    try {
      await assessmentService.updateStudyPlanCompletedDays(
        uid,
        plan.planId,
        nextDays,
      );
    } catch {
      // Revert cleanly if Firestore persistence fails
      setAssessmentStudyPlans((prev) =>
        prev.map((item) =>
          item.planId === plan.planId
            ? { ...item, completedDays: plan.completedDays }
            : item,
        ),
      );
    } finally {
      setTogglingAssessmentDay(null);
    }
  };

  const activeCodingPlan = useMemo(
    () =>
      codingStudyPlans.find((p) => p.planId === activeCodingPlanId) ??
      codingStudyPlans[0] ??
      null,
    [codingStudyPlans, activeCodingPlanId],
  );

  const handleToggleCodingPlanDay = async (
    plan: CodingStudyPlanRecord,
    dayNumber: number,
  ) => {
    if (!uid) return;
    const key = `${plan.planId}:${dayNumber}`;
    setTogglingCodingDay(key);
    const exists = plan.completedDays.includes(dayNumber);
    const nextDays = exists
      ? plan.completedDays.filter((d) => d !== dayNumber)
      : [...plan.completedDays, dayNumber].sort((a, b) => a - b);

    setCodingStudyPlans((prev) =>
      prev.map((item) =>
        item.planId === plan.planId ? { ...item, completedDays: nextDays } : item,
      ),
    );

    try {
      await codingService.updateCodingStudyPlanCompletedDays(
        uid,
        plan.planId,
        nextDays,
      );
    } catch {
      setCodingStudyPlans((prev) =>
        prev.map((item) =>
          item.planId === plan.planId
            ? { ...item, completedDays: plan.completedDays }
            : item,
        ),
      );
    } finally {
      setTogglingCodingDay(null);
    }
  };

  return (
    <DashboardLayout
      pageTitle="Learning Roadmap"
      breadcrumb="Student Workspace / Learning Roadmap"
    >
      <div className="space-y-6">
        {/* Top Toolbar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-indigo-700">
                Module 02 &middot; Stage 2.3 Personalized Study Plan
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900">
                AI Personalized Learning Roadmap
              </h2>
              <p className="text-sm text-slate-600">
                Builds a structured day-by-day study schedule, weekly milestones, and final capstone directly from your saved Skill Gap Analysis.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Link
                to={ROUTES.STUDENT_SKILL_GAP}
                className="inline-flex items-center gap-2 max-w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors sm:whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back to Skill Gap Analysis</span>
              </Link>

              {displayedRoadmap && displayedMeta && computedProgress && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      downloadLearningRoadmapPdf({
                        studentName,
                        targetRole: displayedMeta.targetRole,
                        sourceFileName: displayedMeta.sourceFileName,
                        createdAtLabel: activeSavedRoadmap
                          ? formatRecordDate(activeSavedRoadmap)
                          : 'Draft Plan',
                        preferences: displayedMeta.preferences,
                        roadmap: displayedRoadmap,
                      });
                    }}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Learning Roadmap</span>
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const activeProgressRec = activeSavedRoadmap
                        ? progressByRoadmapId[activeSavedRoadmap.roadmapId]
                        : null;
                      downloadLearningProgressPdf({
                        uid,
                        roadmapId: activeSavedRoadmap?.roadmapId,
                        studentName,
                        targetRole: displayedMeta.targetRole,
                        sourceFileName: displayedMeta.sourceFileName,
                        preferences: displayedMeta.preferences,
                        roadmap: displayedRoadmap,
                        progressRecord: rawProgressForDisplayed,
                        lastUpdatedLabel: activeProgressRec?.updatedAt
                          ? activeProgressRec.updatedAt
                              .toDate()
                              .toLocaleDateString('en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })
                          : 'Current Session',
                      });
                    }}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Progress Report</span>
                  </Button>
                </>
              )}
            </div>
          </div>

          {displayedMeta && (
            <div className="mt-5 pt-5 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600">
              <span>
                Active Plan:{' '}
                <strong className="font-semibold text-slate-900">
                  {displayedMeta.targetRole}
                </strong>
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono tabular-nums text-slate-700">
                {displayedMeta.preferences.durationDays} days
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono tabular-nums text-slate-700">
                {displayedMeta.preferences.dailyHours} hr(s)/day
              </span>
              <span aria-hidden="true">&middot;</span>
              <span>
                {displayedMeta.preferences.learningLevel} &middot;{' '}
                {displayedMeta.preferences.learningStyle}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono text-slate-700 break-all">
                {displayedMeta.sourceFileName}
              </span>
            </div>
          )}
        </section>

        {/* Loading State */}
        {isLoadingWorkspace && (
          <div className="space-y-4" aria-label="Loading learning roadmap workspace">
            <div className="h-52 rounded-xl border border-slate-200 bg-white animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse"
                />
              ))}
            </div>
          </div>
        )}

        {/* Skill Gap Fetch Error */}
        {!isLoadingWorkspace && workspaceError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 text-sm text-red-900">
              <AlertCircle
                className="h-5 w-5 text-red-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">{workspaceError.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-red-800">
                  {workspaceError.message}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadWorkspaceData()}
            >
              Retry
            </Button>
          </div>
        )}

        {/* Empty State (No Skill Gap Analyses Found) */}
        {!isLoadingWorkspace &&
          !workspaceError &&
          skillGapReports.length === 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
                <BookOpen className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  No Skill Gap Evaluations Found
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Complete a Skill Gap Analysis first so TalentIQ AI can tailor daily tasks, priorities, and a final capstone project around your real missing skills.
                </p>
              </div>
              <div className="pt-2">
                <Link
                  to={ROUTES.STUDENT_SKILL_GAP}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-800 transition-colors"
                >
                  <span>Go to Skill Gap Analysis</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </section>
          )}

        {/* Main Workspace */}
        {!isLoadingWorkspace &&
          !workspaceError &&
          skillGapReports.length > 0 &&
          selectedGap && (
            <>
              <LearningPreferencesForm
                skillGapReports={skillGapReports}
                selectedGapId={selectedGap.analysisId}
                onSelectGapId={handleSelectGapId}
                preferences={preferences}
                onChangePreferences={setPreferences}
                hasMatchingSavedRoadmap={Boolean(matchingSavedRoadmap)}
                isGenerating={isGenerating}
                hasUnsavedDraft={Boolean(unsavedDraft)}
                onGenerate={(force) => void handleGenerateRoadmap(force)}
              />

              {/* Generation Status */}
              {isGenerating && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 flex items-center gap-4">
                  <div className="h-5 w-5 rounded-full border-2 border-indigo-700 border-t-transparent animate-spin shrink-0" />
                  <div>
                    <p className="font-display text-sm font-semibold text-indigo-950">
                      Generating {preferences.durationDays}-Day Personalized Roadmap for{' '}
                      {selectedGap.targetRole}
                    </p>
                    <p className="text-xs text-slate-700 mt-0.5">
                      Scheduling prioritized skills, daily study plans capped at {preferences.dailyHours} hr(s)/day, and capstone milestones...
                    </p>
                  </div>
                </div>
              )}

              {/* Gemini / Generation Error Alert */}
              {generationError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-red-900"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle
                      className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">{generationError.title}</p>
                      <p className="mt-0.5 text-xs sm:text-sm leading-relaxed text-red-800">
                        {generationError.message}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isGenerating}
                    onClick={() => void handleGenerateRoadmap(true)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry Generation</span>
                  </Button>
                </div>
              )}

              {/* Save Warning with Retry Save (retains unsaved draft) */}
              {saveWarning && unsavedDraft && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-amber-950 leading-relaxed"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">{saveWarning.title}</p>
                      <p className="mt-0.5">{saveWarning.message}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isRetryingSave}
                    onClick={() => void handleRetrySaveDraft()}
                    className="shrink-0"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isRetryingSave ? 'Saving...' : 'Retry Save'}</span>
                  </Button>
                </div>
              )}

              {/* Progress Persistence Warning */}
              {progressWarning && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-amber-950 leading-relaxed"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">{progressWarning.title}</p>
                      <p className="mt-0.5">{progressWarning.message}</p>
                      {permissionBlockedRoadmapId &&
                        activeSavedRoadmap?.roadmapId ===
                          permissionBlockedRoadmapId && (
                          <p className="mt-1 text-xs text-amber-900">
                            Automatic progress writes are paused for this roadmap to avoid repeated permission errors.
                          </p>
                        )}
                    </div>
                  </div>
                  {activeSavedRoadmap && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isSavingProgress}
                      onClick={handleManualRetryProgressSync}
                      className="shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isSavingProgress ? 'Syncing...' : 'Retry Sync'}</span>
                    </Button>
                  )}
                </div>
              )}

              {/* Prompt to generate if no saved roadmap is active yet */}
              {!displayedRoadmap && !isGenerating && (
                <section className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Ready to Build Your Study Roadmap
                  </h3>
                  <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                    Choose your duration, daily time limit, learning level, and style above, then click{' '}
                    <strong className="font-semibold text-slate-900">
                      Generate My Roadmap
                    </strong>{' '}
                    to create a personalized schedule.
                  </p>
                </section>
              )}

              {/* Active Roadmap Experience */}
              {displayedRoadmap && computedProgress && (
                <>
                  <RoadmapSummaryMetrics
                    roadmap={displayedRoadmap}
                    progress={computedProgress}
                    isSavingProgress={isSavingProgress}
                    onContinueLearning={handleContinueLearning}
                  />

                  <RoadmapCalendarAndTimeline
                    roadmap={displayedRoadmap}
                    progress={computedProgress}
                    selectedMilestoneFilter={selectedMilestoneFilter}
                    onSelectMilestoneFilter={setSelectedMilestoneFilter}
                    onJumpToDay={scrollToDay}
                  />

                  <RoadmapDailyTasks
                    roadmap={displayedRoadmap}
                    progress={computedProgress}
                    selectedMilestoneFilter={selectedMilestoneFilter}
                    expandedDays={expandedDays}
                    onToggleExpandDay={(dayNum) =>
                      setExpandedDays((prev) => ({
                        ...prev,
                        [dayNum]: !prev[dayNum],
                      }))
                    }
                    onToggleTaskComplete={handleToggleTaskComplete}
                  />

                  <RoadmapCapstoneCard
                    capstone={displayedRoadmap.capstone}
                    targetRole={
                      displayedMeta?.targetRole ?? selectedGap.targetRole
                    }
                    progress={computedProgress}
                    onToggleCapstoneItem={handleToggleCapstoneItem}
                  />
                </>
              )}

              {/* Saved Roadmaps History */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      Saved Learning Roadmaps
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Stored privately in Cloud Firestore under `users/&#123;uid&#125;/learningRoadmaps`.
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {savedRoadmaps.length}{' '}
                    {savedRoadmaps.length === 1 ? 'roadmap' : 'roadmaps'}
                  </span>
                </div>

                {roadmapsWarning && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">{roadmapsWarning.title}</p>
                      <p className="mt-0.5">{roadmapsWarning.message}</p>
                    </div>
                  </div>
                )}

                {savedRoadmaps.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center space-y-1.5">
                    <Clock
                      className="h-5 w-5 text-slate-400 mx-auto"
                      aria-hidden="true"
                    />
                    <p className="font-display text-sm font-semibold text-slate-800">
                      No saved learning roadmaps yet
                    </p>
                    <p className="text-xs text-slate-600">
                      Roadmaps you generate are automatically saved here with persistent daily task progress.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                    {savedRoadmaps.map((item) => {
                      const progRecord =
                        progressByRoadmapId[item.roadmapId] ?? null;
                      const summary = computeRoadmapProgress(
                        item.roadmap,
                        progRecord,
                      );
                      const isActive =
                        !unsavedDraft && activeRoadmapId === item.roadmapId;

                      return (
                        <div
                          key={item.roadmapId}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 transition-colors ${
                            isActive ? 'bg-indigo-50/40' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-display text-sm font-semibold text-slate-900 truncate">
                              {item.targetRole} &middot; {item.preferences.durationDays} Days
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 truncate">
                              {item.preferences.dailyHours} hr(s)/day &middot;{' '}
                              {item.preferences.learningLevel} &middot;{' '}
                              {item.preferences.learningStyle} &middot;{' '}
                              {item.sourceFileName} &middot; {formatRecordDate(item)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 sm:gap-4 min-w-0">
                            <div className="text-left sm:text-right">
                              <span className="font-mono tabular-nums text-sm font-semibold text-indigo-700">
                                {summary.overallProgressPercentage}% complete
                              </span>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {summary.completedTasksCount}/{summary.totalTasksCount} days &middot; Day {summary.currentLearningDay}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleLoadSavedRoadmap(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 cursor-pointer"
                              >
                                <span>{isActive ? 'Active' : 'Load'}</span>
                                <ArrowUpRight
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  downloadLearningRoadmapPdf({
                                    studentName,
                                    targetRole: item.targetRole,
                                    sourceFileName: item.sourceFileName,
                                    createdAtLabel: formatRecordDate(item),
                                    preferences: item.preferences,
                                    roadmap: item.roadmap,
                                  });
                                }}
                                aria-label={`Download roadmap PDF for ${item.targetRole}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 cursor-pointer whitespace-nowrap"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Roadmap PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  downloadLearningProgressPdf({
                                    uid,
                                    roadmapId: item.roadmapId,
                                    studentName,
                                    targetRole: item.targetRole,
                                    sourceFileName: item.sourceFileName,
                                    preferences: item.preferences,
                                    roadmap: item.roadmap,
                                    progressRecord: progRecord,
                                    lastUpdatedLabel: progRecord?.updatedAt
                                      ? progRecord.updatedAt
                                          .toDate()
                                          .toLocaleDateString('en-US', {
                                            year: 'numeric',
                                            month: 'short',
                                            day: 'numeric',
                                          })
                                      : 'Saved Progress',
                                  });
                                }}
                                aria-label={`Download progress PDF for ${item.targetRole}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:border-indigo-300 cursor-pointer whitespace-nowrap"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Progress PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDeleteSavedRoadmap(item.roadmapId)
                                }
                                aria-label={`Delete learning roadmap for ${item.targetRole}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

        {/* Companion Module 04: Assessment Improvement Study Plans (kept separate from Resume Skill Gap Roadmaps) */}
        {!isLoadingWorkspace && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Assessment Performance Prep
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Placement Assessment Improvement Plans
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Targeted daily drills built from demonstrated Placement Assessment weak topics — stored separately from your Resume Skill Gap roadmaps above.
                </p>
              </div>
              <Link
                to={ROUTES.STUDENT_ASSESSMENTS}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors shrink-0"
              >
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Go to Placement Assessments</span>
              </Link>
            </div>

            {assessmentStudyPlans.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-xs sm:text-sm text-slate-600">
                No assessment improvement plans saved yet. Complete a Placement Assessment and generate a 7-day, 15-day, 30-day, or custom prep plan from your results view.
              </div>
            ) : (
              <div className="space-y-4">
                {assessmentStudyPlans.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {assessmentStudyPlans.map((plan) => (
                      <button
                        key={plan.planId}
                        type="button"
                        onClick={() => setActiveAssessmentPlanId(plan.planId)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          activeAssessmentPlan?.planId === plan.planId
                            ? 'border-indigo-700 bg-indigo-700 text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {plan.category} &middot; {plan.durationDays}d (
                        {plan.completedDays.length}/{plan.durationDays} done)
                      </button>
                    ))}
                  </div>
                )}

                {activeAssessmentPlan && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="font-display text-base font-semibold text-slate-900">
                          {activeAssessmentPlan.plan.title}
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {activeAssessmentPlan.durationDays}-Day Plan &middot;{' '}
                          {activeAssessmentPlan.targetRole} &middot;{' '}
                          {activeAssessmentPlan.completedDays.length}/
                          {activeAssessmentPlan.durationDays} days completed
                        </p>
                      </div>
                      {(() => {
                        const matchedReport =
                          assessmentReports.find(
                            (r) =>
                              r.reportId === activeAssessmentPlan.sourceReportId,
                          ) ?? null;
                        if (!matchedReport) return null;
                        return (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              downloadAssessmentReportPdf({
                                studentName,
                                report: matchedReport,
                                studyPlan: activeAssessmentPlan,
                              })
                            }
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Export Linked Assessment PDF</span>
                          </Button>
                        );
                      })()}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-indigo-200 bg-white p-3">
                        <p className="font-semibold text-indigo-900">
                          Assessment Weak Topics Targeted
                        </p>
                        <p className="mt-1 text-slate-700 leading-relaxed">
                          {activeAssessmentPlan.plan.focusTopics.length > 0
                            ? activeAssessmentPlan.plan.focusTopics.join(', ')
                            : 'General placement readiness reinforcement'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-3">
                        <p className="font-semibold text-slate-900">
                          Assessment vs. Resume Boundary
                        </p>
                        <p className="mt-1 text-slate-700 leading-relaxed">
                          {activeAssessmentPlan.plan.assessmentVsResumeNote}
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                      {activeAssessmentPlan.plan.days.map((day) => {
                        const done = activeAssessmentPlan.completedDays.includes(
                          day.dayNumber,
                        );
                        const isBusy =
                          togglingAssessmentDay ===
                          `${activeAssessmentPlan.planId}:${day.dayNumber}`;
                        return (
                          <label
                            key={day.dayNumber}
                            className="flex items-start gap-3 p-3.5 cursor-pointer hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={done}
                              disabled={isBusy}
                              onChange={() =>
                                void handleToggleAssessmentPlanDay(
                                  activeAssessmentPlan,
                                  day.dayNumber,
                                )
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-indigo-700">
                                  Day {day.dayNumber}
                                </span>
                                <span
                                  className={`text-sm font-semibold ${
                                    done
                                      ? 'line-through text-slate-500'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {day.focusTopic}: {day.objective}
                                </span>
                                {done && (
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 text-emerald-600 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              <p className="mt-1 text-xs text-slate-600">
                                {day.practiceActivity} ({day.targetQuestionCount} Qs &middot;{' '}
                                {day.estimatedMinutes} min)
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Companion Module 04 Stage 4.5: Coding Interview & Practice Study Plans (kept strictly separate from Skill Gap Roadmaps) */}
        {!isLoadingWorkspace && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-indigo-700">
                  Module 04 &middot; Stage 4.5 Coding Preparation
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Coding Interview &amp; Practice Study Plans
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Topic-targeted daily coding &amp; SQL schedules saved under `users/&#123;uid&#125;/codingStudyPlans` — completely separate from your Resume Skill Gap roadmaps.
                </p>
              </div>
              <Link
                to={ROUTES.STUDENT_CODING_PRACTICE}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors shrink-0"
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Coding Practice</span>
              </Link>
            </div>

            {codingStudyPlans.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-xs sm:text-sm text-slate-600">
                No coding study plans saved yet. Generate a Daily, 7-day, 15-day, or 30-day coding plan inside the Coding Practice workspace.
              </div>
            ) : (
              <div className="space-y-4">
                {codingStudyPlans.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {codingStudyPlans.map((plan) => (
                      <button
                        key={plan.planId}
                        type="button"
                        onClick={() => setActiveCodingPlanId(plan.planId)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          activeCodingPlan?.planId === plan.planId
                            ? 'border-indigo-700 bg-indigo-700 text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {plan.targetRole} &middot; {plan.durationDays}d (
                        {(plan.completedDays ?? []).length}/{plan.durationDays} done)
                      </button>
                    ))}
                  </div>
                )}

                {activeCodingPlan && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                    <div>
                      <h4 className="font-display text-base font-semibold text-slate-900">
                        {activeCodingPlan.plan.title}
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {activeCodingPlan.durationDays}-Day Plan &middot;{' '}
                        {activeCodingPlan.targetRole} &middot; Language:{' '}
                        {activeCodingPlan.preferredLanguage.toUpperCase()} &middot;{' '}
                        {(activeCodingPlan.completedDays ?? []).length}/
                        {activeCodingPlan.durationDays} days completed
                      </p>
                      <p className="mt-2 text-xs text-slate-700 leading-relaxed">
                        {activeCodingPlan.plan.summary}
                      </p>
                    </div>

                    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                      {activeCodingPlan.plan.days.map((day) => {
                        const done = activeCodingPlan.completedDays.includes(
                          day.dayNumber,
                        );
                        const isBusy =
                          togglingCodingDay ===
                          `${activeCodingPlan.planId}:${day.dayNumber}`;
                        return (
                          <label
                            key={day.dayNumber}
                            className="flex items-start gap-3 p-3.5 cursor-pointer hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={done}
                              disabled={isBusy}
                              onChange={() =>
                                void handleToggleCodingPlanDay(
                                  activeCodingPlan,
                                  day.dayNumber,
                                )
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-indigo-700">
                                  Day {day.dayNumber}
                                </span>
                                <span
                                  className={`text-sm font-semibold ${
                                    done
                                      ? 'line-through text-slate-500'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {day.focusTopic}: {day.objective}
                                </span>
                                {done && (
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 text-emerald-600 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              <p className="mt-1 text-xs text-slate-600">
                                {day.recommendedProblems.join(' · ')} ({day.estimatedMinutes} min)
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
