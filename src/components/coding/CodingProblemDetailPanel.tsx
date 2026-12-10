import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  FileCode2,
  Info,
  Wrench,
} from 'lucide-react';
import {
  CODING_LANGUAGE_LABELS,
  type CodingDifficulty,
  type CodingLanguage,
  type CodingProblemPublic,
} from '../../schemas/codingSchema';
import type { CodingDraftRecord, CodingProgressRecord } from '../../types';

interface CodingProblemDetailPanelProps {
  problem: CodingProblemPublic;
  initialLanguage?: CodingLanguage;
  progress?: CodingProgressRecord | null;
  drafts: CodingDraftRecord[];
  onBack: () => void;
}

function getDifficultyColor(difficulty: CodingDifficulty): string {
  if (difficulty === 'Easy') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (difficulty === 'Medium') return 'text-amber-700 bg-amber-50 border-amber-200';
  return 'text-rose-700 bg-rose-50 border-rose-200';
}

export function CodingProblemDetailPanel({
  problem,
  initialLanguage,
  progress,
  drafts,
  onBack,
}: CodingProblemDetailPanelProps) {
  const defaultLanguage = useMemo<CodingLanguage>(() => {
    if (initialLanguage && problem.supportedLanguages.includes(initialLanguage)) {
      return initialLanguage;
    }
    return problem.supportedLanguages[0] ?? 'python';
  }, [initialLanguage, problem.supportedLanguages]);

  const [selectedLanguage, setSelectedLanguage] =
    useState<CodingLanguage>(defaultLanguage);

  const matchingDraft = useMemo(
    () =>
      drafts.find(
        (d) =>
          d.problemId === problem.problemId && d.language === selectedLanguage,
      ) ?? null,
    [drafts, problem.problemId, selectedLanguage],
  );

  const previewCode = useMemo(() => {
    if (matchingDraft?.code) return matchingDraft.code;
    return (
      problem.starterCode[selectedLanguage] ||
      `// Starter template for ${CODING_LANGUAGE_LABELS[selectedLanguage]}`
    );
  }, [matchingDraft, problem.starterCode, selectedLanguage]);

  const isSolved = progress?.status === 'solved';
  const isAttempted = Boolean(progress) && !isSolved;

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Problem Library</span>
        </button>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isSolved && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Solved</span>
            </span>
          )}
          {isAttempted && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-700">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Attempted ({progress?.attemptsCount ?? 1}x)</span>
            </span>
          )}
        </div>
      </div>

      {/* Stage 4.5.1 Informational Banner */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-3 flex items-start gap-2.5 text-xs text-indigo-950">
        <Info className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Problem Specification View (Stage 4.5.1):</strong> Review the complete prompt, constraints, sample test cases, and starter template below. Interactive code execution, AI code review, and timed coding examinations are reserved for subsequent stages.
        </p>
      </div>

      {/* Main Responsive Specification Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Prompt, Examples, Constraints, SQL Schema */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6">
          <div className="space-y-3 border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-md border px-2 py-0.5 font-semibold ${getDifficultyColor(
                  problem.difficulty,
                )}`}
              >
                {problem.difficulty}
              </span>
              <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800">
                {problem.topicGroup}
              </span>
              <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                {problem.problemType === 'sql' ? (
                  <Database className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                ) : problem.problemType === 'debugging' ? (
                  <Wrench className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                ) : (
                  <Code2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                )}
                <span>{problem.problemType.toUpperCase()}</span>
              </span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              {problem.title}
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>Topics: {problem.topicTags.join(', ')}</span>
              {problem.companyTags.length > 0 && (
                <span>Interview Styles: {problem.companyTags.join(', ')}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-500">
              <span>Target: {problem.expectedComplexityHint}</span>
              <span>Time Limit: {problem.timeLimitMs}ms</span>
              <span>Memory Limit: {problem.memoryLimitMb}MB</span>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Problem Statement
            </h3>
            <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-line">
              {problem.statement}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
              <h4 className="text-xs font-semibold text-slate-800">Input Format</h4>
              <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                {problem.inputFormat}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
              <h4 className="text-xs font-semibold text-slate-800">Output Format</h4>
              <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                {problem.outputFormat}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Constraints
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-xs font-mono text-slate-700">
              {problem.constraints.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
          </div>

          {problem.sqlTables && problem.sqlTables.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                Database Schema
              </h3>
              {problem.sqlTables.map((table) => (
                <div
                  key={table.tableName}
                  className="rounded-lg border border-slate-200 overflow-hidden"
                >
                  <div className="bg-slate-100 px-3 py-2 text-xs font-mono font-semibold text-slate-900 border-b border-slate-200">
                    Table: {table.tableName}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-xs font-mono">
                      <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                        <tr>
                          {table.columns.map((col) => (
                            <th key={col} className="px-3 py-1.5 font-semibold">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {table.sampleRows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-1.5">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Sample Examples
            </h3>
            {problem.examples.map((ex, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs"
              >
                <p className="font-semibold text-slate-800">Example {idx + 1}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <p className="font-medium text-slate-600 mb-1">Input</p>
                    <pre className="rounded bg-white border border-slate-200 p-2 font-mono text-slate-900 overflow-x-auto">
                      {ex.input}
                    </pre>
                  </div>
                  <div>
                    <p className="font-medium text-slate-600 mb-1">Output</p>
                    <pre className="rounded bg-white border border-slate-200 p-2 font-mono text-slate-900 overflow-x-auto">
                      {ex.output}
                    </pre>
                  </div>
                </div>
                <p className="text-slate-600">{ex.explanation}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Right: Read-only Starter Template & Public Test Case Preview */}
        <aside className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Starter Code Preview
                </h3>
              </div>
              <select
                aria-label="Preview starter language"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value as CodingLanguage)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-600 focus:outline-none"
              >
                {problem.supportedLanguages.map((lang) => (
                  <option key={lang} value={lang}>
                    {CODING_LANGUAGE_LABELS[lang]}
                  </option>
                ))}
              </select>
            </div>

            {matchingDraft && (
              <p className="text-[11px] font-medium text-indigo-700">
                Showing your saved Firestore draft (updated{' '}
                {new Date(matchingDraft.updatedAtMs).toLocaleDateString()}).
              </p>
            )}

            <pre className="rounded-lg bg-slate-950 p-4 text-xs font-mono text-slate-100 overflow-x-auto max-h-[420px]">
              {previewCode}
            </pre>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Public Sample Test Cases ({problem.publicTestCases.length})
            </h3>
            <div className="space-y-2.5">
              {problem.publicTestCases.map((tc) => (
                <div
                  key={tc.testCaseId}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5"
                >
                  <p className="font-semibold text-slate-800">{tc.label}</p>
                  <div className="font-mono text-[11px] text-slate-700">
                    <span className="text-slate-500">Input:</span>{' '}
                    <code className="break-all">{tc.input}</code>
                  </div>
                  <div className="font-mono text-[11px] text-slate-700">
                    <span className="text-slate-500">Expected:</span>{' '}
                    <code className="break-all">{tc.expectedOutput}</code>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
