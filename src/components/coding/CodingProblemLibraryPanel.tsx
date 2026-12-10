import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  Search,
  Wrench,
} from 'lucide-react';
import {
  ALL_CODING_TOPICS,
  CODING_COMPANY_PRESETS,
  CODING_DIFFICULTIES,
  CODING_LANGUAGES,
  CODING_LANGUAGE_LABELS,
  CODING_TOPIC_GROUPS,
  type CodingDifficulty,
  type CodingLanguage,
  type CodingProblemPublic,
} from '../../schemas/codingSchema';
import type { CodingProgressRecord } from '../../types';

interface CodingProblemLibraryPanelProps {
  problems: CodingProblemPublic[];
  progressList: CodingProgressRecord[];
  isLoading: boolean;
  initialTopicGroup?: string;
  onSelectProblem: (problem: CodingProblemPublic, initialLang?: CodingLanguage) => void;
  onReportIssueClick?: (problem: CodingProblemPublic) => void;
}

type LibraryQuickTab = 'all' | 'sql' | 'debugging' | 'solved' | 'attempted' | 'unsolved';

function getDifficultyTextClass(diff: CodingDifficulty): string {
  if (diff === 'Easy') return 'text-emerald-700';
  if (diff === 'Medium') return 'text-amber-700';
  return 'text-rose-700';
}

export function CodingProblemLibraryPanel({
  problems,
  progressList,
  isLoading,
  initialTopicGroup = 'all',
  onSelectProblem,
  onReportIssueClick,
}: CodingProblemLibraryPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickTab, setQuickTab] = useState<LibraryQuickTab>('all');
  const [topicGroupFilter, setTopicGroupFilter] = useState<string>(initialTopicGroup);
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');

  useEffect(() => {
    setTopicGroupFilter(initialTopicGroup);
  }, [initialTopicGroup]);

  const progressMap = useMemo(
    () => new Map(progressList.map((p) => [p.problemId, p])),
    [progressList],
  );

  const topicGroupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const g of CODING_TOPIC_GROUPS) {
      counts[g] = 0;
    }
    for (const p of problems) {
      counts[p.topicGroup] = (counts[p.topicGroup] ?? 0) + 1;
    }
    return counts;
  }, [problems]);

  const availableSubtopics = useMemo(() => {
    if (topicGroupFilter === 'all') {
      return [...ALL_CODING_TOPICS];
    }
    const tagsInGroup = new Set<string>();
    for (const p of problems) {
      if (p.topicGroup === topicGroupFilter) {
        for (const tag of p.topicTags) {
          tagsInGroup.add(tag);
        }
      }
    }
    return ALL_CODING_TOPICS.filter((t) => tagsInGroup.has(t));
  }, [problems, topicGroupFilter]);

  const handleTopicGroupChange = (nextGroup: string) => {
    setTopicGroupFilter(nextGroup);
    if (nextGroup !== 'all') {
      const validTags = new Set(
        problems
          .filter((p) => p.topicGroup === nextGroup)
          .flatMap((p) => p.topicTags),
      );
      if (topicFilter !== 'all' && !validTags.has(topicFilter)) {
        setTopicFilter('all');
      }
    }
  };

  const filteredProblems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return problems.filter((p) => {
      const prog = progressMap.get(p.problemId);
      const isSolved = prog?.status === 'solved';
      const isAttempted = Boolean(prog);

      if (quickTab === 'sql' && p.problemType !== 'sql') return false;
      if (quickTab === 'debugging' && p.problemType !== 'debugging') return false;
      if (quickTab === 'solved' && !isSolved) return false;
      if (quickTab === 'attempted' && (!isAttempted || isSolved)) return false;
      if (quickTab === 'unsolved' && isSolved) return false;

      if (topicGroupFilter !== 'all' && p.topicGroup !== topicGroupFilter) {
        return false;
      }
      if (topicFilter !== 'all' && !p.topicTags.includes(topicFilter)) {
        return false;
      }
      if (difficultyFilter !== 'all' && p.difficulty !== difficultyFilter) {
        return false;
      }
      if (
        languageFilter !== 'all' &&
        !p.supportedLanguages.includes(languageFilter as CodingLanguage)
      ) {
        return false;
      }
      if (companyFilter !== 'all' && !p.companyTags.includes(companyFilter)) {
        return false;
      }

      if (q) {
        const haystack = [
          p.title,
          p.problemType,
          p.topicGroup,
          p.topicTags.join(' '),
          p.companyTags.join(' '),
          p.statement,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    problems,
    progressMap,
    searchQuery,
    quickTab,
    topicGroupFilter,
    topicFilter,
    difficultyFilter,
    languageFilter,
    companyFilter,
  ]);

  const companyOptions = useMemo(
    () => CODING_COMPANY_PRESETS.filter((c) => c !== 'None' && c !== 'Custom Company'),
    [],
  );

  return (
    <section className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Coding Problem Library
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Explore Programming Fundamentals, Data Structures, Algorithms, OOP, Bit Manipulation, Debugging, and SQL Query Challenges.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-600">
            Showing {filteredProblems.length} of {problems.length} problems
          </span>
        </div>

        {/* Topic-Wise Problem Categories Bar */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <button
            type="button"
            onClick={() => handleTopicGroupChange('all')}
            className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
              topicGroupFilter === 'all'
                ? 'border-indigo-700 bg-indigo-50/70 text-indigo-900'
                : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100/70'
            }`}
          >
            <p className="text-[11px] font-semibold truncate">All Tracks</p>
            <p className="font-mono text-xs font-bold tabular-nums mt-0.5">
              {problems.length} problems
            </p>
          </button>

          {CODING_TOPIC_GROUPS.map((group) => (
            <button
              key={group}
              type="button"
              onClick={() => handleTopicGroupChange(group)}
              className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                topicGroupFilter === group
                  ? 'border-indigo-700 bg-indigo-50/70 text-indigo-900'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100/70'
              }`}
            >
              <p className="text-[11px] font-semibold truncate">{group}</p>
              <p className="font-mono text-xs font-bold tabular-nums mt-0.5">
                {topicGroupCounts[group] ?? 0} problems
              </p>
            </button>
          ))}
        </div>

        {/* Quick Segment Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
          {(
            [
              ['all', 'All Problems'],
              ['sql', 'SQL Challenges'],
              ['debugging', 'Debugging Exercises'],
              ['unsolved', 'Unsolved'],
              ['attempted', 'In Progress'],
              ['solved', 'Solved'],
            ] as Array<[LibraryQuickTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setQuickTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                quickTab === id
                  ? 'bg-indigo-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search & Multi-Facet Filter Controls */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2 relative">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search coding problems"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, topic, or company..."
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs sm:text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>

          <select
            aria-label="Filter by topic category"
            value={topicGroupFilter}
            onChange={(e) => handleTopicGroupChange(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">All Tracks</option>
            {CODING_TOPIC_GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by subtopic"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">All Subtopics</option>
            {availableSubtopics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">All Difficulties</option>
            {CODING_DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Filter by language"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
            >
              <option value="all">Any Lang</option>
              {CODING_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by company"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
            >
              <option value="all">Any Co.</option>
              {companyOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Problem Catalog List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse"
            />
          ))}
        </div>
      ) : filteredProblems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
          <Code2 className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
          <p className="font-display text-sm font-semibold text-slate-900">
            No matching coding problems found
          </p>
          <p className="text-xs text-slate-600">
            Clear one or more search or track filters above to view the full library.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setQuickTab('all');
              setTopicGroupFilter('all');
              setTopicFilter('all');
              setDifficultyFilter('all');
              setLanguageFilter('all');
              setCompanyFilter('all');
            }}
            className="mt-2 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {filteredProblems.map((problem) => {
            const prog = progressMap.get(problem.problemId);
            const isSolved = prog?.status === 'solved';
            const isAttempted = Boolean(prog) && !isSolved;

            return (
              <article
                key={problem.problemId}
                className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className={`font-semibold ${getDifficultyTextClass(problem.difficulty)}`}>
                      {problem.difficulty}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="font-medium text-indigo-700">
                      {problem.topicGroup}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      {problem.problemType === 'sql' ? (
                        <Database className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                      ) : problem.problemType === 'debugging' ? (
                        <Wrench className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                      ) : (
                        <Code2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      )}
                      <span>
                        {problem.topicTags.slice(0, 3).join(' · ')}
                      </span>
                    </span>
                    {problem.companyTags.length > 0 && (
                      <>
                        <span aria-hidden="true">&middot;</span>
                        <span className="text-slate-600">
                          Style: {problem.companyTags.slice(0, 3).join(', ')}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <h4 className="font-display text-base font-semibold text-slate-900">
                      {problem.title}
                    </h4>
                    {isSolved && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Solved</span>
                      </span>
                    )}
                    {isAttempted && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Attempted ({prog?.attemptsCount ?? 1}x)</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2 max-w-3xl">
                    {problem.statement}
                  </p>

                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Target: {problem.expectedComplexityHint} &middot; Languages:{' '}
                    {problem.supportedLanguages
                      .map((l) => CODING_LANGUAGE_LABELS[l].split(' ')[0])
                      .join(', ')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onReportIssueClick && (
                    <button
                      type="button"
                      onClick={() => onReportIssueClick(problem)}
                      title="Report an issue with this problem"
                      aria-label={`Report issue for ${problem.title}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Report</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onSelectProblem(
                        problem,
                        languageFilter !== 'all' &&
                          problem.supportedLanguages.includes(
                            languageFilter as CodingLanguage,
                          )
                          ? (languageFilter as CodingLanguage)
                          : undefined,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{isSolved ? 'Review Problem' : 'View Problem'}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
