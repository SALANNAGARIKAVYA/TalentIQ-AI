import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { CareerStudyPlannerPanel } from '../../components/assistant/CareerStudyPlannerPanel';
import { SafeMarkdownRenderer } from '../../components/common/SafeMarkdownRenderer';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  CAREER_ASSISTANT_ADVISORY_NOTICE,
  CAREER_ASSISTANT_CATEGORIES,
  CAREER_ASSISTANT_LANGUAGES,
  type CareerAssistantCategory,
  type CareerAssistantLanguage,
  type CareerAssistantMessage,
} from '../../schemas/careerAssistantSchema';
import { careerAssistantService } from '../../services/careerAssistantService';
import { placementReadinessService } from '../../services/placementReadinessService';
import type {
  CareerAssistantThreadRecord,
  CareerStudyPlanRecord,
} from '../../types';
import {
  getSuggestedPromptsForCategory,
  selectRelevantCareerContext,
} from '../../utils/careerAssistantContext';
import {
  type PlacementReadinessInputBundle,
  computeCareerReadinessReport,
} from '../../utils/placementReadinessAnalytics';

const EMPTY_BUNDLE: PlacementReadinessInputBundle = {
  resumes: [],
  skillGaps: [],
  roadmaps: [],
  roadmapProgressMap: {},
  assessmentSessions: [],
  assessmentReports: [],
  assessmentStudyPlans: [],
  mockInterviews: [],
  jobMatches: [],
  savedInternalJobs: [],
  savedExternalJobs: [],
  internalApplications: [],
  externalApplications: [],
  universalProfile: null,
  openCampusDrives: [],
};

function makeLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const CareerAssistantPage: React.FC = () => {
  useDocumentTitle('AI Career Assistant — TalentIQ AI');
  const { firebaseUser, userProfile } = useAuth();
  const uid = userProfile?.uid || firebaseUser?.uid || '';

  const [activeTab, setActiveTab] = useState<'chat' | 'planner'>('chat');
  const [loading, setLoading] = useState(true);
  const [bundle, setBundle] = useState<PlacementReadinessInputBundle>(EMPTY_BUNDLE);
  const [threads, setThreads] = useState<CareerAssistantThreadRecord[]>([]);
  const [studyPlans, setStudyPlans] = useState<CareerStudyPlanRecord[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [category, setCategory] =
    useState<CareerAssistantCategory>('Career guidance');
  const [language, setLanguage] = useState<CareerAssistantLanguage>('English');
  const [searchQuery, setSearchQuery] = useState('');
  const [inputText, setInputText] = useState('');
  const [showContextPanel, setShowContextPanel] = useState(false);
  const [mobileThreadsOpen, setMobileThreadsOpen] = useState(false);

  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [failedTurn, setFailedTurn] = useState<{
    threadId: string;
    userMessageId: string;
    errorMessage: string;
  } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightTurnRef = useRef(false);
  const streamingTextRef = useRef('');
  const threadsRef = useRef<CareerAssistantThreadRecord[]>([]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    setLoading(true);
    Promise.all([
      placementReadinessService.loadAllCareerReadinessData(uid),
      careerAssistantService.listThreads(uid).catch(() => []),
      careerAssistantService.listCareerStudyPlans(uid).catch(() => []),
    ])
      .then(([readinessRes, loadedThreads, loadedPlans]) => {
        if (!active) return;
        setBundle(readinessRes.bundle);
        setThreads(loadedThreads);
        setStudyPlans(loadedPlans);
        if (loadedThreads.length > 0) {
          setActiveThreadId(loadedThreads[0].threadId);
          setCategory(loadedThreads[0].category);
          setLanguage(loadedThreads[0].language);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [uid]);

  const readinessReport = useMemo(
    () => computeCareerReadinessReport(bundle),
    [bundle],
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.threadId === activeThreadId) ?? null,
    [threads, activeThreadId],
  );

  const selectedContext = useMemo(
    () =>
      selectRelevantCareerContext({
        category,
        language,
        userQuery: inputText,
        bundle,
        userProfile,
        careerStudyPlans: studyPlans,
        readinessReport,
      }),
    [
      category,
      language,
      inputText,
      bundle,
      userProfile,
      studyPlans,
      readinessReport,
    ],
  );

  const suggestedPrompts = useMemo(
    () => getSuggestedPromptsForCategory(category, language, readinessReport),
    [category, language, readinessReport],
  );

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.lastMessagePreview.toLowerCase().includes(q),
    );
  }, [threads, searchQuery]);

  useEffect(() => {
    if (messagesEndRef.current && typeof messagesEndRef.current.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeThread?.messages.length, streamingText]);

  const handleSelectThread = (t: CareerAssistantThreadRecord) => {
    setActiveThreadId(t.threadId);
    setCategory(t.category);
    setLanguage(t.language);
    setChatError(null);
    setFailedTurn((prev) => (prev && prev.threadId === t.threadId ? prev : null));
    setMobileThreadsOpen(false);
  };

  const handleCreateNewThread = async () => {
    if (!uid || sending || inFlightTurnRef.current) return;
    setChatError(null);
    setFailedTurn(null);
    try {
      const created = await careerAssistantService.createThread(uid, {
        title: `${category} (${language})`,
        category,
        language,
        targetRole: readinessReport.primaryTargetRole,
      });
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.threadId);
      setMobileThreadsOpen(false);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Unable to start a new thread.',
      );
    }
  };

  const handleSaveRename = async (threadId: string) => {
    if (!uid || !renameDraft.trim()) {
      setRenamingThreadId(null);
      return;
    }
    const clean = renameDraft.trim().slice(0, 140);
    try {
      await careerAssistantService.updateThread(uid, threadId, { title: clean });
      setThreads((prev) =>
        prev.map((t) =>
          t.threadId === threadId ? { ...t, title: clean, updatedAtMs: Date.now() } : t,
        ),
      );
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to rename conversation.');
    } finally {
      setRenamingThreadId(null);
    }
  };

  const handleClearThread = async () => {
    if (!uid || !activeThread || sending || inFlightTurnRef.current) return;
    try {
      await careerAssistantService.updateThread(uid, activeThread.threadId, {
        messages: [],
        lastMessagePreview: '',
      });
      setThreads((prev) =>
        prev.map((t) =>
          t.threadId === activeThread.threadId
            ? { ...t, messages: [], messageCount: 0, lastMessagePreview: '', updatedAtMs: Date.now() }
            : t,
        ),
      );
      setFailedTurn(null);
      setChatError(null);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to clear conversation.');
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    if (!uid || sending || inFlightTurnRef.current) return;
    try {
      await careerAssistantService.deleteThread(uid, threadId);
      const next = threads.filter((t) => t.threadId !== threadId);
      setThreads(next);
      if (activeThreadId === threadId) {
        setActiveThreadId(next[0]?.threadId ?? '');
        setFailedTurn(null);
        setChatError(null);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to delete conversation.');
    }
  };

  const executeAssistantTurn = async (params: {
    promptText: string;
    retryUserMessageId?: string;
    baseMessagesOverride?: CareerAssistantMessage[];
  }) => {
    const cleanPrompt = params.promptText.trim();
    if (!uid || cleanPrompt.length < 2 || inFlightTurnRef.current || sending) {
      return;
    }

    inFlightTurnRef.current = true;
    setChatError(null);
    setFailedTurn(null);
    setSending(true);
    streamingTextRef.current = '';
    setStreamingText('');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let targetThread =
      threadsRef.current.find((t) => t.threadId === activeThreadId) ?? activeThread;
    let activeUserMessageId = params.retryUserMessageId ?? '';
    let createdNewThread = false;

    try {
      if (!targetThread) {
        targetThread = await careerAssistantService.createThread(uid, {
          title: cleanPrompt.slice(0, 60),
          category,
          language,
          targetRole: readinessReport.primaryTargetRole,
        });
        createdNewThread = true;
      }

      const freshContext = selectRelevantCareerContext({
        category,
        language,
        userQuery: cleanPrompt,
        bundle,
        userProfile,
        careerStudyPlans: studyPlans,
        readinessReport,
      });

      const sourceMessages = params.baseMessagesOverride ?? targetThread.messages;
      let workingMessages: CareerAssistantMessage[];
      let historyForApi: CareerAssistantMessage[];

      const existingIdx = params.retryUserMessageId
        ? sourceMessages.findIndex(
            (m) => m.id === params.retryUserMessageId && m.role === 'user',
          )
        : -1;

      if (existingIdx !== -1) {
        const existingUserMsg = sourceMessages[existingIdx];
        activeUserMessageId = existingUserMsg.id;
        historyForApi = sourceMessages
          .slice(0, existingIdx)
          .filter((m) => m.status !== 'failed');
        workingMessages = sourceMessages.map((m) =>
          m.id === activeUserMessageId
            ? {
                ...m,
                category,
                language,
                contextSourcesUsed: freshContext.contextSourcesUsed,
                status: 'pending' as const,
                errorMessage: undefined,
              }
            : m,
        );
      } else {
        activeUserMessageId = makeLocalId('u');
        historyForApi = sourceMessages.filter((m) => m.status !== 'failed');
        const userMsg: CareerAssistantMessage = {
          id: activeUserMessageId,
          role: 'user',
          content: cleanPrompt,
          category,
          language,
          createdAtMs: Date.now(),
          modelName: '',
          contextSourcesUsed: freshContext.contextSourcesUsed,
          advisoryNotice: '',
          status: 'pending',
        };
        workingMessages = [...sourceMessages, userMsg].slice(-60);
        setInputText('');
      }

      const updatedTitle =
        historyForApi.length === 0
          ? cleanPrompt.slice(0, 72)
          : targetThread.title;

      const updatedThreadSnapshot: CareerAssistantThreadRecord = {
        ...targetThread,
        title: updatedTitle,
        category,
        language,
        messages: workingMessages,
        messageCount: workingMessages.length,
        lastMessagePreview: cleanPrompt.slice(0, 220),
        updatedAtMs: Date.now(),
      };

      if (createdNewThread) {
        setActiveThreadId(targetThread.threadId);
      }
      setThreads((prev) => {
        const exists = prev.some((t) => t.threadId === targetThread!.threadId);
        return exists
          ? prev.map((t) =>
              t.threadId === targetThread!.threadId ? updatedThreadSnapshot : t,
            )
          : [updatedThreadSnapshot, ...prev];
      });

      const response = await careerAssistantService.sendChatMessage(
        {
          threadId: targetThread.threadId,
          category,
          language,
          userMessage: cleanPrompt,
          history: historyForApi.slice(-12).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          selectedContext: freshContext,
          stream: true,
        },
        {
          signal: controller.signal,
          onDelta: (partial) => {
            streamingTextRef.current = partial;
            setStreamingText(partial);
          },
        },
      );

      const assistantMsg: CareerAssistantMessage = {
        id: makeLocalId('a'),
        role: 'assistant',
        content: response.reply,
        category: response.category,
        language: response.language,
        createdAtMs: Date.now(),
        modelName: response.modelName,
        contextSourcesUsed: response.contextSourcesUsed,
        advisoryNotice: response.advisoryNotice,
        status: 'completed',
      };

      const completedUserMessages = workingMessages.map((m) =>
        m.id === activeUserMessageId
          ? { ...m, status: 'completed' as const, errorMessage: undefined }
          : m,
      );
      const userPos = completedUserMessages.findIndex(
        (m) => m.id === activeUserMessageId,
      );
      const withAssistant =
        userPos !== -1 && userPos < completedUserMessages.length - 1
          ? [
              ...completedUserMessages.slice(0, userPos + 1),
              assistantMsg,
              ...completedUserMessages.slice(userPos + 1),
            ]
          : [...completedUserMessages, assistantMsg];

      const finalMessages = withAssistant.slice(-60);
      await careerAssistantService.updateThread(uid, targetThread.threadId, {
        title: updatedTitle,
        category,
        language,
        targetRole: readinessReport.primaryTargetRole,
        messages: finalMessages,
      });

      setThreads((prev) =>
        prev.map((t) =>
          t.threadId === targetThread!.threadId
            ? {
                ...t,
                title: updatedTitle,
                category,
                language,
                messages: finalMessages,
                messageCount: finalMessages.length,
                lastMessagePreview: assistantMsg.content.slice(0, 220),
                updatedAtMs: Date.now(),
              }
            : t,
        ),
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const partialReply = streamingTextRef.current.trim();
        if (partialReply && targetThread) {
          const stoppedMsg: CareerAssistantMessage = {
            id: makeLocalId('a'),
            role: 'assistant',
            content: `${partialReply}\n\n_[Response stopped by student]_`,
            category,
            language,
            createdAtMs: Date.now(),
            modelName: 'stopped',
            contextSourcesUsed: selectedContext.contextSourcesUsed,
            advisoryNotice: CAREER_ASSISTANT_ADVISORY_NOTICE,
            status: 'completed',
          };
          const currentThread = threadsRef.current.find(
            (t) => t.threadId === targetThread!.threadId,
          );
          const base = (currentThread?.messages ?? []).map((m) =>
            m.id === activeUserMessageId
              ? { ...m, status: 'completed' as const, errorMessage: undefined }
              : m,
          );
          const msgs = [...base, stoppedMsg].slice(-60);
          await careerAssistantService
            .updateThread(uid, targetThread.threadId, { messages: msgs })
            .catch(() => {});
          setThreads((prev) =>
            prev.map((t) =>
              t.threadId === targetThread!.threadId
                ? { ...t, messages: msgs, messageCount: msgs.length }
                : t,
            ),
          );
        } else if (targetThread && activeUserMessageId) {
          const stoppedErr = 'Generation stopped before completion.';
          setThreads((prev) =>
            prev.map((t) =>
              t.threadId === targetThread!.threadId
                ? {
                    ...t,
                    messages: t.messages.map((m) =>
                      m.id === activeUserMessageId
                        ? { ...m, status: 'failed' as const, errorMessage: stoppedErr }
                        : m,
                    ),
                  }
                : t,
            ),
          );
          setFailedTurn({
            threadId: targetThread.threadId,
            userMessageId: activeUserMessageId,
            errorMessage: stoppedErr,
          });
          setChatError(stoppedErr);
        }
      } else {
        const errMessage =
          err instanceof Error
            ? err.message
            : 'Unable to generate AI Career Assistant response.';
        if (targetThread && activeUserMessageId) {
          setThreads((prev) =>
            prev.map((t) =>
              t.threadId === targetThread!.threadId
                ? {
                    ...t,
                    messages: t.messages.map((m) =>
                      m.id === activeUserMessageId
                        ? { ...m, status: 'failed' as const, errorMessage: errMessage }
                        : m,
                    ),
                  }
                : t,
            ),
          );
          setFailedTurn({
            threadId: targetThread.threadId,
            userMessageId: activeUserMessageId,
            errorMessage: errMessage,
          });
        }
        setChatError(errMessage);
      }
    } finally {
      abortControllerRef.current = null;
      inFlightTurnRef.current = false;
      streamingTextRef.current = '';
      setStreamingText('');
      setSending(false);
    }
  };

  const handleStopStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const handleRetryMessage = async (userMessageId: string) => {
    if (!activeThread || sending || inFlightTurnRef.current) return;
    const targetMsg = activeThread.messages.find(
      (m) => m.id === userMessageId && m.role === 'user',
    );
    if (!targetMsg) return;
    await executeAssistantTurn({
      promptText: targetMsg.content,
      retryUserMessageId: targetMsg.id,
    });
  };

  const handleRegenerate = async (assistantMessageIndex: number) => {
    if (!activeThread || sending || inFlightTurnRef.current) return;
    const precedingSlice = activeThread.messages.slice(0, assistantMessageIndex);
    const lastUser = [...precedingSlice].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const withoutTargetAssistant = activeThread.messages.filter(
      (_m, idx) => idx !== assistantMessageIndex,
    );
    await executeAssistantTurn({
      promptText: lastUser.content,
      retryUserMessageId: lastUser.id,
      baseMessagesOverride: withoutTargetAssistant,
    });
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // Clipboard fallback ignored in non-HTTPS test runners
    }
  };

  return (
    <DashboardLayout
      pageTitle="AI Career Assistant"
      breadcrumb="Student Workspace / AI Career Assistant"
    >
      <div className="space-y-4">
        {/* Top bar: Mode Switcher + Language + Context Transparency Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'chat'
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              AI Career Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('planner')}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'planner'
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Personalized Study Planner ({studyPlans.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="assistant-lang" className="text-xs font-semibold text-slate-600">
              Language
            </label>
            <select
              id="assistant-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as CareerAssistantLanguage)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-600 focus:outline-none"
            >
              {CAREER_ASSISTANT_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowContextPanel((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showContextPanel ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              {showContextPanel ? 'Hide Context Signals' : 'Inspect Grounded Context'}
            </button>
          </div>
        </div>

        {/* Context Transparency Drawer */}
        {showContextPanel && (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Selective Career Intelligence Context ({category})
                </h3>
                <p className="text-xs text-slate-600">
                  Sources retrieved: {selectedContext.contextSourcesUsed.join(' · ')}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500">
                Role: {selectedContext.targetRole}
              </span>
            </div>

            <div className="mt-3 grid gap-4 md:grid-cols-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Student-Provided Facts
                </div>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                  {selectedContext.studentProvidedFacts.map((f, idx) => (
                    <li key={idx}>
                      <span className="font-semibold text-slate-900">{f.label}:</span>{' '}
                      {f.value}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Calculated Metrics
                </div>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                  {selectedContext.calculatedMetrics.map((m, idx) => (
                    <li key={idx}>
                      <span className="font-semibold text-slate-900">{m.label}:</span>{' '}
                      <span className="font-mono">{m.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Unavailable / Not Started Modules
                </div>
                {selectedContext.unavailableSignals.length === 0 ? (
                  <p className="mt-1.5 text-xs text-emerald-700">
                    All retrieved signal domains contain saved records.
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-xs text-amber-800">
                    {selectedContext.unavailableSignals.map((u, idx) => (
                      <li key={idx}>{u} (never fabricated)</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-20">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            <span className="ml-3 text-sm font-medium text-slate-600">
              Loading your TalentIQ AI career intelligence & conversations...
            </span>
          </div>
        ) : activeTab === 'planner' ? (
          <CareerStudyPlannerPanel
            uid={uid}
            studentName={userProfile?.fullName || bundle.universalProfile?.fullName || 'Student'}
            studentEmail={userProfile?.email || firebaseUser?.email || undefined}
            institution={userProfile?.institution || bundle.universalProfile?.university}
            defaultTargetRole={readinessReport.primaryTargetRole}
            language={language}
            selectedContext={selectedContext}
            roadmaps={bundle.roadmaps}
            plans={studyPlans}
            onPlansChange={setStudyPlans}
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[290px_1fr]">
            {/* Thread History Sidebar */}
            <aside
              className={`rounded-xl border border-slate-200 bg-white p-3.5 ${
                mobileThreadsOpen ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Conversations ({threads.length})
                </h2>
                <button
                  type="button"
                  onClick={handleCreateNewThread}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Chat
                </button>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search conversations..."
                  className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="mt-3 max-h-[520px] space-y-1.5 overflow-y-auto">
                {filteredThreads.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    {threads.length === 0
                      ? 'Start a new conversation to save your career coaching history.'
                      : 'No matching conversations found.'}
                  </p>
                ) : (
                  filteredThreads.map((t) => {
                    const isActive = t.threadId === activeThread?.threadId;
                    const isRenaming = renamingThreadId === t.threadId;
                    return (
                      <div
                        key={t.threadId}
                        className={`rounded-lg border p-2.5 transition ${
                          isActive
                            ? 'border-indigo-300 bg-indigo-50/70'
                            : 'border-slate-100 hover:bg-slate-50'
                        }`}
                      >
                        {isRenaming ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveRename(t.threadId);
                                if (e.key === 'Escape') setRenamingThreadId(null);
                              }}
                              className="min-w-0 flex-1 rounded border border-indigo-400 px-2 py-1 text-xs text-slate-900"
                              autoFocus
                            />
                            <button
                              type="button"
                              aria-label="Confirm rename"
                              onClick={() => handleSaveRename(t.threadId)}
                              className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel rename"
                              onClick={() => setRenamingThreadId(null)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleSelectThread(t)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <p className="truncate text-xs font-semibold text-slate-900">
                                {t.title}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                {t.category} · {t.language}
                              </p>
                              {t.lastMessagePreview && (
                                <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                                  {t.lastMessagePreview}
                                </p>
                              )}
                            </button>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                aria-label={`Rename ${t.title}`}
                                onClick={() => {
                                  setRenamingThreadId(t.threadId);
                                  setRenameDraft(t.title);
                                }}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Edit2 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${t.title}`}
                                onClick={() => handleDeleteThread(t.threadId)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Main Chat Canvas */}
            <section className="flex min-h-[620px] flex-col rounded-xl border border-slate-200 bg-white">
              {/* Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileThreadsOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 lg:hidden"
                  >
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                    History
                  </button>
                  <label htmlFor="assistant-category" className="text-xs font-semibold text-slate-600">
                    Focus Area
                  </label>
                  <select
                    id="assistant-category"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as CareerAssistantCategory)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                  >
                    {CAREER_ASSISTANT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  {activeThread && activeThread.messages.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearThread}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Clear Messages
                    </button>
                  )}
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                {(!activeThread || activeThread.messages.length === 0) && !sending && (
                  <div className="mx-auto max-w-2xl py-6">
                    <div className="flex items-center gap-2.5 text-indigo-700">
                      <Sparkles className="h-5 w-5" />
                      <h3 className="text-base font-bold text-slate-900">
                        Personalized Career Guidance ({language})
                      </h3>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-600">
                      Grounded in your target role ({readinessReport.primaryTargetRole}),{' '}
                      {readinessReport.startedDimensionsCount}/7 active readiness dimensions, and real TalentIQ records. Select a suggested prompt or ask any career question.
                    </p>

                    <div className="mt-4 grid gap-2.5">
                      {suggestedPrompts.map((sp, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={sending}
                          onClick={() => executeAssistantTurn({ promptText: sp })}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-left text-sm font-medium text-slate-800 transition hover:border-indigo-300 hover:bg-indigo-50/60 disabled:opacity-50"
                        >
                          {sp}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeThread?.messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const msgStatus = msg.status ?? 'completed';
                  const isFailedUser = isUser && msgStatus === 'failed';
                  const isPendingUser = isUser && msgStatus === 'pending';
                  return (
                    <div
                      key={msg.id}
                      data-testid={`chat-message-${msg.id}`}
                      data-message-status={msgStatus}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl px-4 py-3 ${
                          isFailedUser
                            ? 'bg-rose-700 text-white ring-1 ring-rose-300'
                            : isUser
                              ? 'bg-indigo-600 text-white'
                              : 'border border-slate-200 bg-slate-50/70 text-slate-800'
                        }`}
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-85">
                          <span className="font-semibold">
                            {isUser ? 'You' : 'TalentIQ Career Assistant'} · {msg.category}
                          </span>
                          <span className="flex items-center gap-2 font-mono">
                            {isPendingUser && (
                              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-sans font-semibold">
                                Pending
                              </span>
                            )}
                            {isFailedUser && (
                              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-sans font-semibold">
                                Failed
                              </span>
                            )}
                            {msg.createdAtMs
                              ? new Date(msg.createdAtMs).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>

                        {isUser ? (
                          <p className="whitespace-pre-wrap text-sm leading-relaxed">
                            {msg.content}
                          </p>
                        ) : (
                          <SafeMarkdownRenderer content={msg.content} />
                        )}

                        {isFailedUser && (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/20 pt-2 text-[11px] text-rose-100">
                            <span className="truncate">
                              {msg.errorMessage || 'Message failed to send.'}
                            </span>
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() => handleRetryMessage(msg.id)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Retry message
                            </button>
                          </div>
                        )}

                        {!isUser && (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2 text-[11px] text-slate-500">
                            <span className="truncate">
                              Sources: {msg.contextSourcesUsed.join(', ') || 'Profile'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(msg.id, msg.content)}
                                className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-200/70"
                              >
                                {copiedMsgId === msg.id ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                {copiedMsgId === msg.id ? 'Copied' : 'Copy'}
                              </button>
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() => handleRegenerate(idx)}
                                className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-200/70 disabled:opacity-50"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Regenerate
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {sending && (
                  <div className="flex justify-start">
                    <div className="max-w-[88%] rounded-xl border border-indigo-200 bg-indigo-50/40 px-4 py-3 text-slate-800">
                      <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-indigo-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating personalized guidance ({language})...
                      </div>
                      {streamingText ? (
                        <SafeMarkdownRenderer content={streamingText} />
                      ) : (
                        <p className="text-xs text-slate-500">
                          Retrieving grounded career context and formulating steps...
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {chatError && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                      <span>{chatError}</span>
                    </div>
                    {failedTurn && failedTurn.threadId === activeThread?.threadId && (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => handleRetryMessage(failedTurn.userMessageId)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Retry
                      </button>
                    )}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Input Composer */}
              <div className="border-t border-slate-200 p-3.5">
                {activeThread && activeThread.messages.length > 0 && !sending && (
                  <div className="mb-2.5 flex flex-wrap gap-1.5">
                    {suggestedPrompts.slice(0, 2).map((sp, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setInputText(sp)}
                        className="max-w-xs truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    executeAssistantTurn({ promptText: inputText });
                  }}
                  className="flex items-end gap-2"
                >
                  <textarea
                    rows={2}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        executeAssistantTurn({ promptText: inputText });
                      }
                    }}
                    placeholder={`Ask about ${category.toLowerCase()} in ${language}... (Enter to send, Shift+Enter for new line)`}
                    className="min-h-[52px] flex-1 resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                  {sending ? (
                    <button
                      type="button"
                      onClick={handleStopStreaming}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-4 py-3 text-xs font-semibold text-white transition hover:bg-rose-700"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={sending || inputText.trim().length < 2}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-4 py-3 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send
                    </button>
                  )}
                </form>
                <p className="mt-2 text-[11px] text-slate-500">
                  {CAREER_ASSISTANT_ADVISORY_NOTICE}
                </p>
              </div>
            </section>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};
