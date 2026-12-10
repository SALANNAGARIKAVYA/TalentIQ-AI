import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  CODING_DIFFICULTIES,
  CODING_TOPIC_GROUPS,
  type AdminCodingProblemInput,
  type CodingDifficulty,
  type CodingProblemPublic,
  type CodingTopicGroup,
  type ExecutionProviderStatus,
} from '../../schemas/codingSchema';
import { codingService } from '../../services/codingService';
import type { CodingProblemIssueRecord } from '../../types';

function slugifyId(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || `custom-${Date.now()}`
  );
}

export function AdminCodingManagementPage() {
  useDocumentTitle('Admin Coding Problem Library — TalentIQ AI');

  const [problems, setProblems] = useState<CodingProblemPublic[]>([]);
  const [issues, setIssues] = useState<CodingProblemIssueRecord[]>([]);
  const [executionStatus, setExecutionStatus] =
    useState<ExecutionProviderStatus | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Problem Authoring Form
  const [problemId, setProblemId] = useState('custom-sum-pair');
  const [title, setTitle] = useState('Custom Pair Target Check');
  const [difficulty, setDifficulty] = useState<CodingDifficulty>('Easy');
  const [topicGroup, setTopicGroup] = useState<CodingTopicGroup>('Data Structures');
  const [topicTagsText, setTopicTagsText] = useState('Arrays, Hash Maps');
  const [statement, setStatement] = useState(
    'Given n and target followed by n space-separated integers, output YES if any two distinct indices sum to target, else NO.',
  );
  const [inputFormat, setInputFormat] = useState(
    'First line: n and target. Second line: n space-separated integers.',
  );
  const [outputFormat, setOutputFormat] = useState('YES or NO.');
  const [constraintsText, setConstraintsText] = useState('1 <= n <= 10^5');
  const [sampleInput, setSampleInput] = useState('4 9\n2 7 11 15');
  const [sampleOutput, setSampleOutput] = useState('YES');
  const [hiddenInput, setHiddenInput] = useState('3 10\n1 2 3');
  const [hiddenOutput, setHiddenOutput] = useState('NO');
  const [pythonStarter, setPythonStarter] = useState(
    'import sys\n# Read from sys.stdin and print YES or NO\n',
  );
  const [pythonReference, setPythonReference] = useState(
    'import sys\ndata = list(map(int, sys.stdin.read().split()))\nn, target = data[0], data[1]\nseen = set()\nans = "NO"\nfor x in data[2:2+n]:\n    if target - x in seen:\n        ans = "YES"\n        break\n    seen.add(x)\nprint(ans)',
  );
  const [solutionExplanation, setSolutionExplanation] = useState(
    'Use a hash set to look up complement (target - x) in O(1) expected time.',
  );
  const [isPublished, setIsPublished] = useState(true);

  const [isValidating, setIsValidating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [validationStatus, setValidationStatus] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [probList, issueList, execStatus] = await Promise.all([
        codingService.listProblems(true),
        codingService.adminListIssues().catch(() => [] as CodingProblemIssueRecord[]),
        codingService.getExecutionStatus().catch(() => null),
      ]);
      setProblems(probList);
      setIssues(issueList);
      setExecutionStatus(execStatus);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load admin coding library.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const buildPayload = (): AdminCodingProblemInput => {
    const cleanId = problemId.trim() || slugifyId(title);
    const topicTags = topicTagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const constraints = constraintsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const publicCase = {
      testCaseId: 'pub-1',
      label: 'Sample 1',
      input: sampleInput,
      expectedOutput: sampleOutput,
      explanation: 'Public sample case',
      isBoundary: false,
      isHidden: false,
      orderMatters: true,
    };
    const hiddenCase = {
      testCaseId: 'hid-1',
      label: 'Hidden 1',
      input: hiddenInput,
      expectedOutput: hiddenOutput,
      explanation: 'Hidden boundary case',
      isBoundary: true,
      isHidden: true,
      orderMatters: true,
    };

    return {
      publicProblem: {
        problemId: cleanId,
        title: title.trim(),
        problemType: 'algorithmic',
        topicGroup,
        topicTags: topicTags.length > 0 ? topicTags : ['Arrays'],
        difficulty,
        companyTags: [],
        statement: statement.trim(),
        inputFormat: inputFormat.trim(),
        outputFormat: outputFormat.trim(),
        constraints: constraints.length > 0 ? constraints : ['1 <= n <= 10^5'],
        examples: [
          {
            input: sampleInput,
            output: sampleOutput,
            explanation: 'Sample input and output verification.',
          },
        ],
        publicTestCases: [publicCase],
        supportedLanguages: ['python'],
        starterCode: { python: pythonStarter },
        timeLimitMs: 2000,
        memoryLimitMb: 256,
        expectedComplexityHint: 'O(n) time, O(n) space',
        isPublished,
        isCustomAdminProblem: true,
      },
      secretProblem: {
        problemId: cleanId,
        hiddenTestCases: [hiddenCase],
        referenceSolution: { python: pythonReference },
        solutionExplanation: solutionExplanation.trim(),
        referenceTimeComplexity: 'O(n)',
        referenceSpaceComplexity: 'O(n)',
        sqlOrderMatters: true,
      },
    };
  };

  const handleValidateReference = async () => {
    setIsValidating(true);
    setErrorMsg(null);
    setValidationStatus(null);
    try {
      const payload = buildPayload();
      const res = await codingService.adminValidateSolution({
        language: 'python',
        code: pythonReference,
        testCases: [
          ...payload.publicProblem.publicTestCases,
          ...payload.secretProblem.hiddenTestCases,
        ],
        timeLimitMs: payload.publicProblem.timeLimitMs,
        memoryLimitMb: payload.publicProblem.memoryLimitMb,
      });
      const overall = String(res.overallStatus ?? 'Unknown');
      const passed = Number(res.passedCount ?? 0);
      const total = Number(res.totalCount ?? 0);
      setValidationStatus(`Sandbox check: ${overall} (${passed}/${total} cases passed)`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Reference solution validation failed.',
      );
    } finally {
      setIsValidating(false);
    }
  };

  const handleSaveProblem = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const payload = buildPayload();
      const res = await codingService.adminSaveProblem(payload);
      setProblems((prev) => [
        res.publicProblem,
        ...prev.filter((p) => p.problemId !== res.publicProblem.problemId),
      ]);
      setSuccessMsg(
        `Saved "${res.publicProblem.title}" after validating reference solution against public & hidden test cases.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save coding problem.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditExisting = async (id: string) => {
    setErrorMsg(null);
    try {
      const bundle = await codingService.adminGetProblem(id);
      const pub = bundle.publicProblem;
      const sec = bundle.secretProblem;
      setProblemId(pub.problemId);
      setTitle(pub.title);
      setDifficulty(pub.difficulty);
      setTopicGroup(pub.topicGroup);
      setTopicTagsText(pub.topicTags.join(', '));
      setStatement(pub.statement);
      setInputFormat(pub.inputFormat);
      setOutputFormat(pub.outputFormat);
      setConstraintsText(pub.constraints.join('\n'));
      setSampleInput(pub.publicTestCases[0]?.input ?? '');
      setSampleOutput(pub.publicTestCases[0]?.expectedOutput ?? '');
      setHiddenInput(sec.hiddenTestCases[0]?.input ?? '');
      setHiddenOutput(sec.hiddenTestCases[0]?.expectedOutput ?? '');
      setPythonStarter(pub.starterCode.python ?? '');
      setPythonReference(sec.referenceSolution.python ?? '');
      setSolutionExplanation(sec.solutionExplanation);
      setIsPublished(pub.isPublished);
      setSuccessMsg(`Loaded "${pub.title}" into editor.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load problem.');
    }
  };

  const handleIssueStatusUpdate = async (
    issueId: string,
    status: 'open' | 'reviewed' | 'resolved',
  ) => {
    try {
      await codingService.adminUpdateIssue(issueId, status, `Marked ${status} by admin.`);
      setIssues((prev) =>
        prev.map((i) => (i.issueId === issueId ? { ...i, status } : i)),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update issue.');
    }
  };

  return (
    <DashboardLayout
      pageTitle="Coding Library (Admin)"
      breadcrumb="Admin / Coding Problem Management"
    >
      <div className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-indigo-700">
              Admin Controls &middot; Coding Problem Authoring &amp; Sandbox Telemetry
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
              Manage Coding Problems &amp; Student Issue Reports
            </h2>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isLoading}
            onClick={() => void loadAdminData()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Library</span>
          </Button>
        </section>

        {executionStatus && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
            <p className="flex items-center gap-2 font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>
                Sandbox Provider: {executionStatus.provider} &middot; Network Namespace:{' '}
                {String(executionStatus.isolationCapabilities.networkNamespaceUnshare)} &middot;
                Unprivileged UID: {String(executionStatus.isolationCapabilities.unprivilegedUid)}
              </span>
            </p>
            <div className="flex flex-wrap gap-3 text-slate-700">
              {Object.entries(executionStatus.languages).map(([lang, meta]) => (
                <span key={lang}>
                  <strong>{lang.toUpperCase()}</strong>:{' '}
                  {meta.available ? meta.runtimeLabel : `Unavailable (${meta.reason})`}
                </span>
              ))}
            </div>
          </section>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2 text-xs text-rose-900"
          >
            <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-2 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Author / Edit Problem Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="h-4 w-4 text-indigo-700" />
              <span>Create / Update Coding Problem</span>
            </h3>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
              />
              <span>Publish to Students</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <input
              type="text"
              value={problemId}
              onChange={(e) => setProblemId(e.target.value)}
              placeholder="Problem slug ID"
              className="h-9 rounded-lg border border-slate-300 px-3 font-mono text-slate-900"
            />
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Problem Title"
              className="h-9 rounded-lg border border-slate-300 px-3 text-slate-900"
            />
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as CodingDifficulty)}
              className="h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
            >
              {CODING_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={topicGroup}
              onChange={(e) => setTopicGroup(e.target.value as CodingTopicGroup)}
              className="h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
            >
              {CODING_TOPIC_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <input
              type="text"
              value={topicTagsText}
              onChange={(e) => setTopicTagsText(e.target.value)}
              placeholder="Topic tags (comma separated)"
              className="h-9 rounded-lg border border-slate-300 px-3 text-slate-900"
            />
            <input
              type="text"
              value={constraintsText}
              onChange={(e) => setConstraintsText(e.target.value)}
              placeholder="Constraints"
              className="h-9 rounded-lg border border-slate-300 px-3 font-mono text-slate-900"
            />
          </div>

          <textarea
            rows={3}
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            placeholder="Problem statement..."
            className="w-full rounded-lg border border-slate-300 p-3 text-xs text-slate-900"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs font-mono">
            <textarea
              rows={3}
              value={sampleInput}
              onChange={(e) => setSampleInput(e.target.value)}
              placeholder="Sample Input"
              className="rounded-lg border border-slate-300 p-2.5 text-slate-900"
            />
            <textarea
              rows={3}
              value={sampleOutput}
              onChange={(e) => setSampleOutput(e.target.value)}
              placeholder="Sample Expected Output"
              className="rounded-lg border border-slate-300 p-2.5 text-slate-900"
            />
            <textarea
              rows={3}
              value={hiddenInput}
              onChange={(e) => setHiddenInput(e.target.value)}
              placeholder="Hidden Boundary Input"
              className="rounded-lg border border-slate-300 p-2.5 text-slate-900"
            />
            <textarea
              rows={3}
              value={hiddenOutput}
              onChange={(e) => setHiddenOutput(e.target.value)}
              placeholder="Hidden Expected Output"
              className="rounded-lg border border-slate-300 p-2.5 text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs font-mono">
            <textarea
              rows={5}
              value={pythonStarter}
              onChange={(e) => setPythonStarter(e.target.value)}
              placeholder="Python starter code"
              className="rounded-lg border border-slate-300 p-2.5 text-slate-900"
            />
            <textarea
              rows={5}
              value={pythonReference}
              onChange={(e) => setPythonReference(e.target.value)}
              placeholder="Python verified reference solution"
              className="rounded-lg border border-slate-300 p-2.5 text-slate-900"
            />
          </div>

          {validationStatus && (
            <p className="text-xs font-semibold text-indigo-800">{validationStatus}</p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isValidating}
              onClick={() => void handleValidateReference()}
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isValidating ? 'Testing...' : 'Validate Reference Solution'}</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isSaving}
              onClick={() => void handleSaveProblem()}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isSaving ? 'Saving...' : 'Save & Publish Problem'}</span>
            </Button>
          </div>
        </section>

        {/* Catalog + Issues */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Code2 className="h-4 w-4 text-indigo-700" />
              <span>Problem Catalog ({problems.length})</span>
            </h3>
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 max-h-96 overflow-y-auto">
              {problems.map((p) => (
                <div
                  key={p.problemId}
                  className="p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{p.title}</p>
                    <p className="text-slate-500">
                      {p.difficulty} &middot; {p.topicGroup} &middot;{' '}
                      {p.isPublished ? 'Published' : 'Unpublished'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleEditExisting(p.problemId)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    Load
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900">
              Reported Problem Issues ({issues.length})
            </h3>
            {issues.length === 0 ? (
              <p className="text-xs text-slate-500">No student issue reports yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 max-h-96 overflow-y-auto">
                {issues.map((issue) => (
                  <div key={issue.issueId} className="p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {issue.problemTitle} ({issue.category})
                      </span>
                      <span className="font-mono uppercase text-[11px] text-indigo-700">
                        {issue.status}
                      </span>
                    </div>
                    <p className="text-slate-700">{issue.description}</p>
                    <div className="flex gap-2">
                      {(['open', 'reviewed', 'resolved'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void handleIssueStatusUpdate(issue.issueId, st)}
                          className={`rounded border px-2 py-0.5 text-[11px] cursor-pointer ${
                            issue.status === st
                              ? 'border-indigo-700 bg-indigo-50 text-indigo-800'
                              : 'border-slate-300 text-slate-700'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
