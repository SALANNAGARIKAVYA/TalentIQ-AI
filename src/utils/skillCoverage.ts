import type {
  ResumeAnalysisResult,
  SkillGapEvaluationResult,
  SkillGapImportance,
  SkillGapItemEvaluation,
  SkillGapPriority,
} from '../types/index.ts';

export interface CanonicalSkillInfo {
  canonicalKey: string;
  canonicalLabel: string;
  evidenceItems: string[];
}

export interface NormalizedSkillEntry {
  normalizedKey: string;
  displayName: string;
  status: 'matching' | 'missing';
  inTechnical: boolean;
  inSoft: boolean;
  evidenceItems?: string[];
}

export interface SkillCoverageMetrics {
  matchingCount: number;
  missingCount: number;
  technicalCount: number;
  softCount: number;
  coveragePercentage: number;
  roleRelevanceScore: number;
  overallResumeScore: number;
}

export interface ComputedSkillInventory {
  matchingSkills: string[];
  missingSkills: string[];
  technicalSkills: string[];
  softSkills: string[];
  comparisonRows: NormalizedSkillEntry[];
  metrics: SkillCoverageMetrics;
}

export interface ReconciledComparisonRow {
  entry: NormalizedSkillEntry;
  aiDetail: SkillGapItemEvaluation | null;
  categoryLabel: string;
}

export interface ReconciledSkillGapDataset {
  inventory: ComputedSkillInventory;
  evaluation: SkillGapEvaluationResult | null;
  comparisonRows: ReconciledComparisonRow[];
  unresolvedMissingSkills: NormalizedSkillEntry[];
  isEvaluationComplete: boolean;
}

const CANONICAL_SKILL_ALIASES: Record<string, { key: string; label: string }> = {
  js: { key: 'javascript', label: 'JavaScript' },
  javascript: { key: 'javascript', label: 'JavaScript' },
  ecmascript: { key: 'javascript', label: 'JavaScript' },
  es6: { key: 'javascript', label: 'JavaScript' },
  'es6+': { key: 'javascript', label: 'JavaScript' },
  ts: { key: 'typescript', label: 'TypeScript' },
  typescript: { key: 'typescript', label: 'TypeScript' },
  react: { key: 'react', label: 'React' },
  reactjs: { key: 'react', label: 'React' },
  'react.js': { key: 'react', label: 'React' },
  'react js': { key: 'react', label: 'React' },
  next: { key: 'next.js', label: 'Next.js' },
  nextjs: { key: 'next.js', label: 'Next.js' },
  'next.js': { key: 'next.js', label: 'Next.js' },
  'next js': { key: 'next.js', label: 'Next.js' },
  vue: { key: 'vue.js', label: 'Vue.js' },
  vuejs: { key: 'vue.js', label: 'Vue.js' },
  'vue.js': { key: 'vue.js', label: 'Vue.js' },
  'vue js': { key: 'vue.js', label: 'Vue.js' },
  angular: { key: 'angular', label: 'Angular' },
  angularjs: { key: 'angular', label: 'Angular' },
  'angular.js': { key: 'angular', label: 'Angular' },
  node: { key: 'node.js', label: 'Node.js' },
  nodejs: { key: 'node.js', label: 'Node.js' },
  'node.js': { key: 'node.js', label: 'Node.js' },
  'node js': { key: 'node.js', label: 'Node.js' },
  express: { key: 'express.js', label: 'Express.js' },
  expressjs: { key: 'express.js', label: 'Express.js' },
  'express.js': { key: 'express.js', label: 'Express.js' },
  'express js': { key: 'express.js', label: 'Express.js' },
  nestjs: { key: 'nest.js', label: 'NestJS' },
  'nest.js': { key: 'nest.js', label: 'NestJS' },
  'nest js': { key: 'nest.js', label: 'NestJS' },
  django: { key: 'django', label: 'Django' },
  flask: { key: 'flask', label: 'Flask' },
  fastapi: { key: 'fastapi', label: 'FastAPI' },
  'fast api': { key: 'fastapi', label: 'FastAPI' },
  'spring boot': { key: 'spring boot', label: 'Spring Boot' },
  springboot: { key: 'spring boot', label: 'Spring Boot' },
  postgres: { key: 'postgresql', label: 'PostgreSQL' },
  postgresql: { key: 'postgresql', label: 'PostgreSQL' },
  'postgre sql': { key: 'postgresql', label: 'PostgreSQL' },
  mongo: { key: 'mongodb', label: 'MongoDB' },
  mongodb: { key: 'mongodb', label: 'MongoDB' },
  'mongo db': { key: 'mongodb', label: 'MongoDB' },
  mysql: { key: 'mysql', label: 'MySQL' },
  redis: { key: 'redis', label: 'Redis' },
  sqlite: { key: 'sqlite', label: 'SQLite' },
  sql: { key: 'sql', label: 'SQL' },
  nosql: { key: 'nosql', label: 'NoSQL' },
  k8s: { key: 'kubernetes', label: 'Kubernetes' },
  kubernetes: { key: 'kubernetes', label: 'Kubernetes' },
  docker: { key: 'docker', label: 'Docker' },
  'docker containers': { key: 'docker', label: 'Docker' },
  rest: { key: 'restful apis', label: 'RESTful APIs' },
  'rest api': { key: 'restful apis', label: 'RESTful APIs' },
  'rest apis': { key: 'restful apis', label: 'RESTful APIs' },
  'restful api': { key: 'restful apis', label: 'RESTful APIs' },
  'restful apis': { key: 'restful apis', label: 'RESTful APIs' },
  'restful web services': { key: 'restful apis', label: 'RESTful APIs' },
  graphql: { key: 'graphql', label: 'GraphQL' },
  'graph ql': { key: 'graphql', label: 'GraphQL' },
  'ci/cd': { key: 'ci/cd', label: 'CI/CD' },
  cicd: { key: 'ci/cd', label: 'CI/CD' },
  'ci cd': { key: 'ci/cd', label: 'CI/CD' },
  'continuous integration': { key: 'ci/cd', label: 'CI/CD' },
  'continuous integration and deployment': { key: 'ci/cd', label: 'CI/CD' },
  'continuous integration and delivery': { key: 'ci/cd', label: 'CI/CD' },
  'continuous integration/deployment': { key: 'ci/cd', label: 'CI/CD' },
  git: { key: 'git', label: 'Git' },
  'git/github': { key: 'git', label: 'Git' },
  'git and github': { key: 'git', label: 'Git' },
  'version control': { key: 'git', label: 'Git' },
  'version control system': { key: 'git', label: 'Git' },
  'version control systems': { key: 'git', label: 'Git' },
  aws: { key: 'aws', label: 'AWS' },
  'amazon web services': { key: 'aws', label: 'AWS' },
  gcp: { key: 'google cloud', label: 'Google Cloud' },
  'google cloud': { key: 'google cloud', label: 'Google Cloud' },
  'google cloud platform': { key: 'google cloud', label: 'Google Cloud' },
  tailwind: { key: 'tailwind css', label: 'Tailwind CSS' },
  tailwindcss: { key: 'tailwind css', label: 'Tailwind CSS' },
  'tailwind css': { key: 'tailwind css', label: 'Tailwind CSS' },
  html: { key: 'html', label: 'HTML' },
  html5: { key: 'html', label: 'HTML' },
  css: { key: 'css', label: 'CSS' },
  css3: { key: 'css', label: 'CSS' },
  python: { key: 'python', label: 'Python' },
  python3: { key: 'python', label: 'Python' },
  'python 3': { key: 'python', label: 'Python' },
  java: { key: 'java', label: 'Java' },
  'c++': { key: 'c++', label: 'C++' },
  cpp: { key: 'c++', label: 'C++' },
  'c#': { key: 'c#', label: 'C#' },
  csharp: { key: 'c#', label: 'C#' },
};

const BACKEND_FRAMEWORK_KEYS = new Set([
  'node.js',
  'express.js',
  'nest.js',
  'django',
  'flask',
  'fastapi',
  'spring boot',
  'ruby on rails',
  'asp.net',
  'laravel',
  'koa',
  'hono',
]);

const DATABASE_TECH_KEYS = new Set([
  'sql',
  'nosql',
  'postgresql',
  'mysql',
  'mongodb',
  'redis',
  'sqlite',
  'firestore',
  'dynamodb',
  'oracle',
  'supabase',
  'mariadb',
  'cassandra',
]);

const BACKEND_FRAMEWORK_FAMILY_RE =
  /^(?:(?:backend|server-side)(?:\s+(?:web|application|api|development))?\s+frameworks?(?:\s*(?:and|\/)\s*apis?)?|(?:web\s+)?backend\s+(?:framework|frameworks|stack|development frameworks?))$/i;

const DATABASE_MANAGEMENT_FAMILY_RE =
  /^(?:(?:database|db)(?:\s+(?:management(?:\s+systems?)?|systems?|design(?:\s*(?:and|\/)\s*management)?|administration|engineering|handling|technologies))?|databases|dbms|rdbms|(?:sql|relational)\s*(?:and|\/)\s*(?:nosql|non[- ]?relational)\s*databases?|data\s+persistence(?:\s*(?:and|\/)\s*databases?)?)$/i;

const FRONTEND_FRAMEWORK_FAMILY_RE =
  /^(?:(?:frontend|client-side)(?:\s+(?:web|ui))?\s+frameworks?)$/i;

const PRIORITY_RANK: Record<SkillGapPriority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

const IMPORTANCE_RANK: Record<SkillGapImportance, number> = {
  Critical: 3,
  High: 2,
  Moderate: 1,
};

/**
 * Simple lowercase normalization retained for backwards-compatible exact token matching
 * across job schemas and job matching utilities.
 */
export function normalizeSkillName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function splitEvidenceSegment(segment: string): string[] {
  const cleaned = segment
    .replace(/^(?:e\.g\.|eg|such as|including|like)\s*[,:]?\s*/i, '')
    .trim();
  if (!cleaned) return [];

  return cleaned
    .split(/[,;/|]|\s+&\s+|\s+and\s+/i)
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && token.length <= 60);
}

function mergeEvidenceLists(...lists: Array<readonly string[] | undefined>): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const list of lists) {
    if (!list) continue;
    for (const rawItem of list) {
      const cleaned = rawItem.trim().replace(/\s+/g, ' ');
      if (!cleaned) continue;
      const key = normalizeSkillName(cleaned);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(cleaned);
      }
    }
  }

  return merged;
}

function formatNormalizedLookupKey(base: string): string {
  return base
    .trim()
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\bback[- ]end\b/g, 'backend')
    .replace(/\bfront[- ]end\b/g, 'frontend')
    .replace(/\bserver[- ]side\b/g, 'server-side')
    .replace(/\bclient[- ]side\b/g, 'client-side')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes skill aliases, capitalization, punctuation, parenthetical qualifiers,
 * and overlapping competency names (such as Backend Frameworks and Database Management)
 * while preserving individual framework/database evidence items.
 */
export function canonicalizeSkillCompetency(raw: string): CanonicalSkillInfo {
  const cleanedRaw = raw.trim().replace(/\s+/g, ' ');
  if (!cleanedRaw) {
    return { canonicalKey: '', canonicalLabel: '', evidenceItems: [] };
  }

  let base = cleanedRaw;
  const extractedEvidence: string[] = [];

  const parenMatches = cleanedRaw.matchAll(/\(([^)]+)\)/g);
  for (const match of parenMatches) {
    if (match[1]) {
      extractedEvidence.push(...splitEvidenceSegment(match[1]));
    }
  }
  base = base.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!base) {
    base = cleanedRaw;
  }

  const colonOrDashMatch = base.match(/^([^:]+?)(?:\s*:\s*|\s+-\s+)(.+)$/);
  if (colonOrDashMatch) {
    const prefix = colonOrDashMatch[1].trim();
    const suffix = colonOrDashMatch[2].trim();
    const prefixLookup = formatNormalizedLookupKey(prefix);
    if (
      BACKEND_FRAMEWORK_FAMILY_RE.test(prefixLookup) ||
      DATABASE_MANAGEMENT_FAMILY_RE.test(prefixLookup) ||
      FRONTEND_FRAMEWORK_FAMILY_RE.test(prefixLookup) ||
      Boolean(CANONICAL_SKILL_ALIASES[prefixLookup])
    ) {
      base = prefix;
      extractedEvidence.push(...splitEvidenceSegment(suffix));
    }
  }

  const lookupKey = formatNormalizedLookupKey(base);

  if (BACKEND_FRAMEWORK_FAMILY_RE.test(lookupKey)) {
    return {
      canonicalKey: 'backend frameworks',
      canonicalLabel: 'Backend Frameworks',
      evidenceItems: mergeEvidenceLists(extractedEvidence),
    };
  }

  if (DATABASE_MANAGEMENT_FAMILY_RE.test(lookupKey)) {
    return {
      canonicalKey: 'database management',
      canonicalLabel: 'Database Management',
      evidenceItems: mergeEvidenceLists(extractedEvidence),
    };
  }

  if (FRONTEND_FRAMEWORK_FAMILY_RE.test(lookupKey)) {
    return {
      canonicalKey: 'frontend frameworks',
      canonicalLabel: 'Frontend Frameworks',
      evidenceItems: mergeEvidenceLists(extractedEvidence),
    };
  }

  const alias = CANONICAL_SKILL_ALIASES[lookupKey];
  if (alias) {
    const extraEvidence =
      alias.key === 'git' && /\bgithub\b/i.test(cleanedRaw) ? ['GitHub'] : [];
    return {
      canonicalKey: alias.key,
      canonicalLabel: alias.label,
      evidenceItems: mergeEvidenceLists(extractedEvidence, extraEvidence),
    };
  }

  return {
    canonicalKey: lookupKey,
    canonicalLabel: base,
    evidenceItems: mergeEvidenceLists(extractedEvidence),
  };
}

interface CanonicalBucket {
  key: string;
  label: string;
  evidenceItems: string[];
}

function deduplicateCanonicalSkills(rawSkills: string[]): Map<string, CanonicalBucket> {
  const map = new Map<string, CanonicalBucket>();
  for (const raw of rawSkills) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const canonical = canonicalizeSkillCompetency(trimmed);
    if (!canonical.canonicalKey) continue;

    const existing = map.get(canonical.canonicalKey);
    if (!existing) {
      map.set(canonical.canonicalKey, {
        key: canonical.canonicalKey,
        label: canonical.canonicalLabel,
        evidenceItems: [...canonical.evidenceItems],
      });
    } else {
      existing.evidenceItems = mergeEvidenceLists(
        existing.evidenceItems,
        canonical.evidenceItems,
      );
    }
  }
  return map;
}

export function deduplicateCanonicalSkillList(rawSkills: string[]): string[] {
  return Array.from(deduplicateCanonicalSkills(rawSkills).values()).map(
    (bucket) => bucket.label,
  );
}

function collectFamilyEvidence(
  canonicalKey: string,
  technicalMap: Map<string, CanonicalBucket>,
  matchingMap: Map<string, CanonicalBucket>,
): string[] {
  const candidateMap =
    canonicalKey === 'backend frameworks'
      ? BACKEND_FRAMEWORK_KEYS
      : canonicalKey === 'database management'
        ? DATABASE_TECH_KEYS
        : null;

  if (!candidateMap) return [];

  const collected: string[] = [];
  for (const sourceMap of [matchingMap, technicalMap]) {
    for (const [key, bucket] of sourceMap.entries()) {
      if (candidateMap.has(key)) {
        collected.push(bucket.label);
      }
    }
  }
  return mergeEvidenceLists(collected);
}

/**
 * Computes deduplicated skill sets and Skill Coverage using:
 *   Skill Coverage = Matching Skills / (Matching Skills + Missing Skills) * 100
 * Distinct from the weighted overall resume quality score.
 */
export function computeSkillInventory(
  analysis: ResumeAnalysisResult,
): ComputedSkillInventory {
  const technicalMap = deduplicateCanonicalSkills(analysis.technicalSkills ?? []);
  const softMap = deduplicateCanonicalSkills(analysis.softSkills ?? []);
  const matchingMap = deduplicateCanonicalSkills(analysis.matchingSkills ?? []);
  const rawMissingMap = deduplicateCanonicalSkills(analysis.missingSkills ?? []);

  // Prevent any skill already verified as matching from also inflating the missing set.
  const missingMap = new Map<string, CanonicalBucket>();
  for (const [key, bucket] of rawMissingMap.entries()) {
    const matchingExisting = matchingMap.get(key);
    if (matchingExisting) {
      matchingExisting.evidenceItems = mergeEvidenceLists(
        matchingExisting.evidenceItems,
        bucket.evidenceItems,
      );
      continue;
    }
    missingMap.set(key, {
      ...bucket,
      evidenceItems: [...bucket.evidenceItems],
    });
  }

  const matchingCount = matchingMap.size;
  const missingCount = missingMap.size;
  const totalRoleSkills = matchingCount + missingCount;
  const coveragePercentage =
    totalRoleSkills === 0 ? 0 : Math.round((matchingCount / totalRoleSkills) * 100);

  const comparisonRows: NormalizedSkillEntry[] = [];

  for (const [key, bucket] of matchingMap.entries()) {
    const familyEvidence = collectFamilyEvidence(key, technicalMap, matchingMap);
    const evidenceItems = mergeEvidenceLists(bucket.evidenceItems, familyEvidence);
    comparisonRows.push({
      normalizedKey: key,
      displayName: bucket.label,
      status: 'matching',
      inTechnical: technicalMap.has(key),
      inSoft: softMap.has(key),
      ...(evidenceItems.length > 0 ? { evidenceItems } : {}),
    });
  }

  for (const [key, bucket] of missingMap.entries()) {
    const familyEvidence = collectFamilyEvidence(key, technicalMap, matchingMap);
    const evidenceItems = mergeEvidenceLists(bucket.evidenceItems, familyEvidence);
    comparisonRows.push({
      normalizedKey: key,
      displayName: bucket.label,
      status: 'missing',
      inTechnical: technicalMap.has(key),
      inSoft: softMap.has(key),
      ...(evidenceItems.length > 0 ? { evidenceItems } : {}),
    });
  }

  return {
    matchingSkills: Array.from(matchingMap.values()).map((b) => b.label),
    missingSkills: Array.from(missingMap.values()).map((b) => b.label),
    technicalSkills: Array.from(technicalMap.values()).map((b) => b.label),
    softSkills: Array.from(softMap.values()).map((b) => b.label),
    comparisonRows,
    metrics: {
      matchingCount,
      missingCount,
      technicalCount: technicalMap.size,
      softCount: softMap.size,
      coveragePercentage,
      roleRelevanceScore: analysis.roleRelevanceScore,
      overallResumeScore: analysis.overallScore,
    },
  };
}

function mergeTextPair(primary: string, secondary: string, maxLen: number): string {
  const a = primary.trim();
  const b = secondary.trim();
  if (!b || a.toLowerCase() === b.toLowerCase() || a.toLowerCase().includes(b.toLowerCase())) {
    return a.slice(0, maxLen);
  }
  if (b.toLowerCase().includes(a.toLowerCase())) {
    return b.slice(0, maxLen);
  }
  return `${a} ${b}`.slice(0, maxLen);
}

/**
 * Deduplicates and merges SkillGapItemEvaluation entries that refer to the same canonical
 * competency (e.g., duplicate Backend Frameworks or Database Management variants).
 */
export function deduplicateAndMergeSkillEvaluations(
  evaluations: readonly SkillGapItemEvaluation[],
): SkillGapItemEvaluation[] {
  const byKey = new Map<string, SkillGapItemEvaluation>();

  for (const item of evaluations) {
    const canonical = canonicalizeSkillCompetency(item.skillName);
    if (!canonical.canonicalKey) continue;

    const evidenceNote =
      canonical.evidenceItems.length > 0
        ? `Includes: ${canonical.evidenceItems.join(', ')}.`
        : '';

    const normalizedItem: SkillGapItemEvaluation = {
      ...item,
      skillName: canonical.canonicalLabel,
      whyRelevant: evidenceNote
        ? mergeTextPair(item.whyRelevant, evidenceNote, 500)
        : item.whyRelevant.trim().slice(0, 500),
      recommendedTopics: mergeEvidenceLists(item.recommendedTopics).slice(0, 6),
    };

    const existing = byKey.get(canonical.canonicalKey);
    if (!existing) {
      byKey.set(canonical.canonicalKey, normalizedItem);
      continue;
    }

    const bestPriority =
      PRIORITY_RANK[normalizedItem.learningPriority] >
      PRIORITY_RANK[existing.learningPriority]
        ? normalizedItem.learningPriority
        : existing.learningPriority;

    const bestImportance =
      IMPORTANCE_RANK[normalizedItem.importance] >
      IMPORTANCE_RANK[existing.importance]
        ? normalizedItem.importance
        : existing.importance;

    const GENERIC_FALLBACK_TOPIC = 'Core fundamentals and practical implementation patterns';
    const rawMergedTopics = mergeEvidenceLists(
      existing.recommendedTopics,
      normalizedItem.recommendedTopics,
    );
    const specificTopics = rawMergedTopics.filter(
      (topic) => topic.toLowerCase() !== GENERIC_FALLBACK_TOPIC.toLowerCase(),
    );
    const mergedTopics = (
      specificTopics.length > 0 ? specificTopics : rawMergedTopics
    ).slice(0, 6);

    byKey.set(canonical.canonicalKey, {
      skillName: existing.skillName,
      skillCategory:
        existing.skillCategory.length >= normalizedItem.skillCategory.length
          ? existing.skillCategory
          : normalizedItem.skillCategory,
      importance: bestImportance,
      learningPriority: bestPriority,
      whyRelevant: mergeTextPair(
        existing.whyRelevant,
        normalizedItem.whyRelevant,
        500,
      ),
      recommendedTopics:
        mergedTopics.length > 0 ? mergedTopics : existing.recommendedTopics,
      practicalExercise:
        existing.practicalExercise.length >= normalizedItem.practicalExercise.length
          ? existing.practicalExercise
          : normalizedItem.practicalExercise,
      estimatedDuration:
        existing.estimatedDuration.trim() || normalizedItem.estimatedDuration.trim(),
    });
  }

  return Array.from(byKey.values());
}

/**
 * Reconciles normalized resume inventory and AI skill gap evaluation into a single
 * deterministic dataset so summary cards, charts, detailed comparison tables,
 * learning roadmaps, saved evaluations, and PDF exports always share identical counts.
 */
export function reconcileSkillGapDataset(params: {
  analysis: ResumeAnalysisResult;
  evaluation: SkillGapEvaluationResult | null;
}): ReconciledSkillGapDataset {
  const inventory = computeSkillInventory(params.analysis);

  if (!params.evaluation) {
    const comparisonRows: ReconciledComparisonRow[] = inventory.comparisonRows.map(
      (entry) => ({
        entry,
        aiDetail: null,
        categoryLabel:
          entry.inTechnical && entry.inSoft
            ? 'Technical & Soft'
            : entry.inTechnical
              ? 'Technical'
              : entry.inSoft
                ? 'Soft Skill'
                : 'Role Competency',
      }),
    );

    return {
      inventory,
      evaluation: null,
      comparisonRows,
      unresolvedMissingSkills: [],
      isEvaluationComplete: true,
    };
  }

  const dedupedEvaluations = deduplicateAndMergeSkillEvaluations(
    params.evaluation.skillEvaluations,
  );
  const evalByKey = new Map<string, SkillGapItemEvaluation>();
  for (const item of dedupedEvaluations) {
    const canonical = canonicalizeSkillCompetency(item.skillName);
    if (canonical.canonicalKey && !evalByKey.has(canonical.canonicalKey)) {
      evalByKey.set(canonical.canonicalKey, item);
    }
  }

  const alignedEvaluations: SkillGapItemEvaluation[] = [];
  const unresolvedMissingSkills: NormalizedSkillEntry[] = [];

  const comparisonRows: ReconciledComparisonRow[] = inventory.comparisonRows.map(
    (entry) => {
      if (entry.status === 'matching') {
        return {
          entry,
          aiDetail: null,
          categoryLabel:
            entry.inTechnical && entry.inSoft
              ? 'Technical & Soft'
              : entry.inTechnical
                ? 'Technical'
                : entry.inSoft
                  ? 'Soft Skill'
                  : 'Role Competency',
        };
      }

      const rawEval = evalByKey.get(entry.normalizedKey) ?? null;
      const aiDetail = rawEval
        ? {
            ...rawEval,
            skillName: entry.displayName,
          }
        : null;

      if (aiDetail) {
        alignedEvaluations.push(aiDetail);
      } else {
        unresolvedMissingSkills.push(entry);
      }

      return {
        entry,
        aiDetail,
        categoryLabel:
          aiDetail?.skillCategory ??
          (entry.inTechnical && entry.inSoft
            ? 'Technical & Soft'
            : entry.inTechnical
              ? 'Technical'
              : entry.inSoft
                ? 'Soft Skill'
                : 'Role Competency'),
      };
    },
  );

  return {
    inventory,
    evaluation: {
      ...params.evaluation,
      skillEvaluations: alignedEvaluations,
    },
    comparisonRows,
    unresolvedMissingSkills,
    isEvaluationComplete: unresolvedMissingSkills.length === 0,
  };
}

/**
 * Reconciles Skill Gap inputs used by PDF exports and report previews—including legacy
 * Firestore snapshots—so counts, skill arrays, coverage percentage, and evaluation tables
 * always match dynamically computed totals.
 */
export function reconcileSkillGapForReport(params: {
  metrics: SkillCoverageMetrics;
  matchingSkills: string[];
  missingSkills: string[];
  evaluation: SkillGapEvaluationResult;
}): {
  metrics: SkillCoverageMetrics;
  matchingSkills: string[];
  missingSkills: string[];
  evaluation: SkillGapEvaluationResult;
} {
  const dedupedEvaluations = deduplicateAndMergeSkillEvaluations(
    params.evaluation.skillEvaluations,
  );
  const evalByKey = new Map<string, SkillGapItemEvaluation>();
  for (const item of dedupedEvaluations) {
    const canonical = canonicalizeSkillCompetency(item.skillName);
    if (canonical.canonicalKey && !evalByKey.has(canonical.canonicalKey)) {
      evalByKey.set(canonical.canonicalKey, item);
    }
  }

  const matchingMap = deduplicateCanonicalSkills(params.matchingSkills);
  const rawMissingMap = deduplicateCanonicalSkills(params.missingSkills);
  const missingMap = new Map<string, CanonicalBucket>();
  for (const [key, bucket] of rawMissingMap.entries()) {
    if (!matchingMap.has(key)) {
      missingMap.set(key, bucket);
    }
  }

  const hasSkillArrays = matchingMap.size > 0 || missingMap.size > 0;
  if (!hasSkillArrays) {
    const missingCount = dedupedEvaluations.length;
    const matchingCount = Math.max(0, params.metrics.matchingCount);
    const total = matchingCount + missingCount;
    const coveragePercentage =
      total === 0 ? 0 : Math.round((matchingCount / total) * 100);

    return {
      metrics: {
        ...params.metrics,
        matchingCount,
        missingCount,
        coveragePercentage,
      },
      matchingSkills: [],
      missingSkills: dedupedEvaluations.map((e) => e.skillName),
      evaluation: {
        ...params.evaluation,
        skillEvaluations: dedupedEvaluations,
      },
    };
  }

  const alignedEvaluations: SkillGapItemEvaluation[] = [];
  for (const [key, bucket] of missingMap.entries()) {
    const found = evalByKey.get(key);
    if (found) {
      alignedEvaluations.push({
        ...found,
        skillName: bucket.label,
      });
    }
  }

  const matchingCount = matchingMap.size;
  const missingCount = missingMap.size;
  const total = matchingCount + missingCount;
  const coveragePercentage =
    total === 0 ? 0 : Math.round((matchingCount / total) * 100);

  return {
    metrics: {
      ...params.metrics,
      matchingCount,
      missingCount,
      coveragePercentage,
    },
    matchingSkills: Array.from(matchingMap.values()).map((b) => b.label),
    missingSkills: Array.from(missingMap.values()).map((b) => b.label),
    evaluation: {
      ...params.evaluation,
      skillEvaluations: alignedEvaluations,
    },
  };
}
