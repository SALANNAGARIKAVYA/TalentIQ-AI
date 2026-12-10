import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  CAREER_ASSISTANT_LANGUAGES,
  type CareerAssistantLanguage,
  type CareerAssistantSelectedContext,
  type CareerStudyPlanPreset,
} from '../../schemas/careerAssistantSchema';
import { careerAssistantService } from '../../services/careerAssistantService';
import { downloadCareerStudyPlanPdf } from '../../services/pdfReportService';
import type {
  CareerStudyPlanRecord,
  LearningRoadmapRecord,
} from '../../types';
import { normalizeCareerSelectedContext } from '../../utils/careerAssistantContext';

interface CareerStudyPlannerPanelProps {
  uid: string;
  studentName: string;
  studentEmail?: string;
  institution?: string;
  defaultTargetRole: string;
  language: CareerAssistantLanguage;
  selectedContext: CareerAssistantSelectedContext;
  roadmaps: LearningRoadmapRecord[];
  plans: CareerStudyPlanRecord[];
  onPlansChange: (nextPlans: CareerStudyPlanRecord[]) => void;
}

const PRESET_OPTIONS: Array<{
  id: CareerStudyPlanPreset;
  label: string;
  days: number | null;
}> = [
  { id: 'daily', label: 'Daily Plan (1 Day)', days: 1 },
  { id: '7_days', label: '7-Day Sprint', days: 7 },
  { id: '15_days', label: '15-Day Plan', days: 15 },
  { id: '30_days', label: '30-Day Plan', days: 30 },
  { id: '60_days', label: '60-Day Plan', days: 60 },
  { id: '90_days', label: '90-Day Placement Arc', days: 90 },
  { id: 'custom', label: 'Custom Duration', days: null },
];

export const CareerStudyPlannerPanel: React.FC<CareerStudyPlannerPanelProps> = ({
  uid,
  studentName,
  studentEmail,
  institution,
  defaultTargetRole,
  language: initialLanguage,
  selectedContext,
  roadmaps,
  plans,
  onPlansChange,
}) => {
  const [preset, setPreset] = useState<CareerStudyPlanPreset>('7_days');
  const [customDays, setCustomDays] = useState<number>(14);
  const [dailyHours, setDailyHours] = useState<number>(2);
  const [targetRole, setTargetRole] = useState<string>(defaultTargetRole);
  const [planLanguage, setPlanLanguage] =
    useState<CareerAssistantLanguage>(initialLanguage);
  const [focusPriority, setFocusPriority] = useState<string>('');
  const [linkedRoadmapId, setLinkedRoadmapId] = useState<string>(
    roadmaps[0]?.roadmapId ?? '',
  );
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    plans[0]?.planId ?? '',
  );
  const [generating, setGenerating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inFlightGenerateRef = useRef(false);

  const effectiveDays = useMemo(() => {
    const found = PRESET_OPTIONS.find((p) => p.id === preset);
    if (found && found.days !== null) return found.days;
    return Math.max(1, Math.min(120, Math.round(customDays || 10)));
  }, [preset, customDays]);

  const activePlan = useMemo(
    () => plans.find((p) => p.planId === selectedPlanId) ?? plans[0] ?? null,
    [plans, selectedPlanId],
  );

  const totalTasksInActive = useMemo(() => {
    if (!activePlan) return 0;
    return activePlan.plan.days.reduce(
      (sum, d) =>
        sum +
        d.learningTasks.length +
        d.practicalExercises.length +
        d.revisionSessions.length,
      0,
    );
  }, [activePlan]);

  const completionPct = useMemo(() => {
    if (!activePlan || totalTasksInActive === 0) return 0;
    return Math.min(
      100,
      Math.round((activePlan.completedTaskIds.length / totalTasksInActive) * 100),
    );
  }, [activePlan, totalTasksInActive]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightGenerateRef.current || generating) return;
    inFlightGenerateRef.current = true;
    setErrorMsg(null);
    const cleanRole = targetRole.trim() || defaultTargetRole || 'Software Engineer';
    const linkedRoadmap =
      roadmaps.find((r) => r.roadmapId === linkedRoadmapId) ?? null;

    setGenerating(true);
    try {
      const normalizedContext = normalizeCareerSelectedContext({
        ...selectedContext,
        targetRole: cleanRole,
        language: planLanguage,
      });

      const apiRes = await careerAssistantService.generateStudyPlan({
        targetRole: cleanRole,
        preset,
        durationDays: effectiveDays,
        dailyAvailableHours: Math.max(0.5, Math.min(16, dailyHours)),
        language: planLanguage,
        focusPriority: focusPriority.trim() || undefined,
        linkedRoadmapId: linkedRoadmap?.roadmapId ?? null,
        linkedRoadmapTitle: linkedRoadmap
          ? `${linkedRoadmap.targetRole} (${linkedRoadmap.preferences.durationDays}d)`
          : null,
        selectedContext: normalizedContext,
      });

      const title = `${effectiveDays}-Day ${cleanRole} Prep Plan`;
      const saved = await careerAssistantService.saveCareerStudyPlan(uid, {
        title,
        targetRole: cleanRole,
        preset,
        durationDays: effectiveDays,
        dailyAvailableHours: Math.max(0.5, Math.min(16, dailyHours)),
        language: planLanguage,
        linkedRoadmapId: linkedRoadmap?.roadmapId ?? null,
        linkedRoadmapTitle: linkedRoadmap
          ? `${linkedRoadmap.targetRole} (${linkedRoadmap.preferences.durationDays}d)`
          : null,
        plan: apiRes.plan,
      });

      onPlansChange([saved, ...plans]);
      setSelectedPlanId(saved.planId);
      setFocusPriority('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to generate personalized study plan.',
      );
    } finally {
      inFlightGenerateRef.current = false;
      setGenerating(false);
    }
  };

  const handleToggleTask = async (taskId: string) => {
    if (!activePlan) return;
    const exists = activePlan.completedTaskIds.includes(taskId);
    const nextTasks = exists
      ? activePlan.completedTaskIds.filter((id) => id !== taskId)
      : [...activePlan.completedTaskIds, taskId];
    setUpdatingId(taskId);
    try {
      await careerAssistantService.updateCareerStudyPlanProgress(
        uid,
        activePlan.planId,
        nextTasks,
        activePlan.completedMilestoneIds,
      );
      onPlansChange(
        plans.map((p) =>
          p.planId === activePlan.planId
            ? { ...p, completedTaskIds: nextTasks, updatedAtMs: Date.now() }
            : p,
        ),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save progress.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleMilestone = async (milestoneId: string) => {
    if (!activePlan) return;
    const exists = activePlan.completedMilestoneIds.includes(milestoneId);
    const nextMilestones = exists
      ? activePlan.completedMilestoneIds.filter((id) => id !== milestoneId)
      : [...activePlan.completedMilestoneIds, milestoneId];
    setUpdatingId(milestoneId);
    try {
      await careerAssistantService.updateCareerStudyPlanProgress(
        uid,
        activePlan.planId,
        activePlan.completedTaskIds,
        nextMilestones,
      );
      onPlansChange(
        plans.map((p) =>
          p.planId === activePlan.planId
            ? {
                ...p,
                completedMilestoneIds: nextMilestones,
                updatedAtMs: Date.now(),
              }
            : p,
        ),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save milestone.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await careerAssistantService.deleteCareerStudyPlan(uid, planId);
      const remaining = plans.filter((p) => p.planId !== planId);
      onPlansChange(remaining);
      if (selectedPlanId === planId) {
        setSelectedPlanId(remaining[0]?.planId ?? '');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete plan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              AI Personalized Study Planner
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Generate Daily, 7-day, 15-day, 30-day, 60-day, 90-day, or custom schedules aligned with your target role and existing Learning Roadmap.
            </p>
          </div>
          {activePlan && (
            <button
              type="button"
              onClick={() =>
                downloadCareerStudyPlanPdf({
                  studentName,
                  studentEmail,
                  institution,
                  studyPlan: activePlan,
                })
              }
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Study Plan PDF
            </button>
          )}
        </div>

        <form onSubmit={handleGenerate} className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Duration Preset
            </label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as CareerStudyPlanPreset)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {preset === 'custom' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Custom Days (1–120)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={customDays}
                onChange={(e) => setCustomDays(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Daily Available Hours
              </label>
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={16}
                value={dailyHours}
                onChange={(e) => setDailyHours(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Target Job Role
            </label>
            <input
              type="text"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g., Full Stack Developer"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              required
            />
          </div>

          {preset === 'custom' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Daily Available Hours
              </label>
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={16}
                value={dailyHours}
                onChange={(e) => setDailyHours(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Plan Language
            </label>
            <select
              value={planLanguage}
              onChange={(e) =>
                setPlanLanguage(e.target.value as CareerAssistantLanguage)
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {CAREER_ASSISTANT_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Link Existing Learning Roadmap
            </label>
            <select
              value={linkedRoadmapId}
              onChange={(e) => setLinkedRoadmapId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              <option value="">Standalone Study Plan</option>
              {roadmaps.map((r) => (
                <option key={r.roadmapId} value={r.roadmapId}>
                  {r.targetRole} ({r.preferences.durationDays}d)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Focus Priority (Optional)
            </label>
            <input
              type="text"
              value={focusPriority}
              onChange={(e) => setFocusPriority(e.target.value)}
              placeholder="e.g., DSA arrays & System Design + Quantitative speed drills"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={generating}
              className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating Plan...
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Generate {effectiveDays}-Day Plan
                </>
              )}
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
            {errorMsg}
          </div>
        )}
      </div>

      {plans.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
          <Calendar className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900">
            No personalized study plans created yet
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Configure your daily hours and duration above to create an interactive schedule with tasks, revision, assessments, and mock interview checkpoints.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
            <div className="px-2 py-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Saved Study Plans ({plans.length})
            </div>
            {plans.map((p) => {
              const selected = p.planId === activePlan?.planId;
              return (
                <div
                  key={p.planId}
                  className={`flex items-start justify-between gap-2 rounded-lg border p-2.5 transition ${
                    selected
                      ? 'border-indigo-300 bg-indigo-50/70'
                      : 'border-slate-100 hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPlanId(p.planId)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {p.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {p.durationDays}d · {p.dailyAvailableHours}h/day · {p.language}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${p.title}`}
                    onClick={() => handleDeletePlan(p.planId)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {activePlan && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {activePlan.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {activePlan.plan.summary}
                    </p>
                    {activePlan.linkedRoadmapTitle && (
                      <p className="mt-1 text-xs text-indigo-700">
                        Synced context with Learning Roadmap:{' '}
                        <Link
                          to="/student/learning-roadmap"
                          className="font-semibold underline"
                        >
                          {activePlan.linkedRoadmapTitle}
                        </Link>
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-2xl font-bold text-indigo-700 tabular-nums">
                      {completionPct}%
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {activePlan.completedTaskIds.length}/{totalTasksInActive} tasks done
                    </div>
                  </div>
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-indigo-600 transition-all"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>

                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Daily Schedule Guidance:</span>{' '}
                  {activePlan.plan.dailyScheduleNote}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h4 className="text-sm font-bold text-slate-900">
                  Weekly Milestones ({activePlan.completedMilestoneIds.length}/
                  {activePlan.plan.weeklyMilestones.length})
                </h4>
                <div className="mt-3 space-y-2.5">
                  {activePlan.plan.weeklyMilestones.map((ms) => {
                    const checked = activePlan.completedMilestoneIds.includes(
                      ms.milestoneId,
                    );
                    return (
                      <button
                        key={ms.milestoneId}
                        type="button"
                        disabled={updatingId === ms.milestoneId}
                        onClick={() => handleToggleMilestone(ms.milestoneId)}
                        className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition ${
                          checked
                            ? 'border-emerald-200 bg-emerald-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {checked ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900">
                            Week {ms.weekNumber} · {ms.title}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {ms.successCriteria}
                          </p>
                          <p className="mt-1 text-[11px] font-medium text-indigo-700">
                            Check: {ms.recommendedAssessmentAction}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                {activePlan.plan.days.map((day) => {
                  const allDayTasks = [
                    ...day.learningTasks,
                    ...day.practicalExercises,
                    ...day.revisionSessions,
                  ];
                  const dayDone = allDayTasks.filter((t) =>
                    activePlan.completedTaskIds.includes(t.taskId),
                  ).length;
                  return (
                    <div
                      key={day.dayNumber}
                      className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            Day {day.dayNumber}: {day.focusTitle}
                          </div>
                          <div className="mt-0.5 flex items-center gap-3 text-xs text-slate-500 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {day.estimatedHours} hrs
                            </span>
                            <span>
                              {dayDone}/{allDayTasks.length} blocks done
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2">
                        {allDayTasks.map((task) => {
                          const isChecked = activePlan.completedTaskIds.includes(
                            task.taskId,
                          );
                          return (
                            <div
                              key={task.taskId}
                              className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                                isChecked
                                  ? 'border-emerald-200 bg-emerald-50/40 text-slate-500 line-through'
                                  : 'border-slate-200 bg-slate-50/50 text-slate-800'
                              }`}
                            >
                              <button
                                type="button"
                                disabled={updatingId === task.taskId}
                                onClick={() => handleToggleTask(task.taskId)}
                                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                              >
                                {isChecked ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                                ) : (
                                  <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                                )}
                                <span className="truncate font-medium">
                                  [{task.kind.replace('_', ' ')}] {task.title}
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-slate-500">
                                <span>{task.estimatedMinutes}m</span>
                                <Link
                                  to={task.targetModulePath}
                                  className="font-sans font-semibold text-indigo-700 no-underline hover:underline"
                                >
                                  Open
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3 grid gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600 sm:grid-cols-2">
                        <div>
                          <span className="font-semibold text-slate-800">
                            Assessment Drill:
                          </span>{' '}
                          {day.assessmentPractice}
                        </div>
                        <div>
                          <span className="font-semibold text-slate-800">
                            Mock Interview Prep:
                          </span>{' '}
                          {day.mockInterviewPrep}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
