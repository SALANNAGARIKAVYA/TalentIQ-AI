import { z } from 'zod';
import {
  EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  WORKPLACE_TYPES,
  containsUnsafeMarkup,
  sanitizePlainText,
} from './jobSchema.ts';
import { formatZodIssuePaths } from './resumeAnalysisSchema.ts';
import type {
  EducationLevel,
  EmploymentType,
  JobPostingRecord,
  ResumeAnalysisRecord,
  WorkplaceType,
} from '../types/index.ts';

export const MATCH_ALGORITHM_VERSION = '3.4.0';

export const MATCH_WEIGHTS = {
  requiredSkills: 40,
  preferredSkills: 15,
  education: 15,
  experience: 15,
  softSkills: 10,
  workplaceLocation: 5,
} as const;

export const MATCH_ADVISORY_DISCLAIMER =
  'Advisory Match Notice: Compatibility scores combine deterministic requirement weighting with Gemini AI explanation grounded in your analyzed resume and saved preferences. Missing resume evidence does not imply lack of ability, and hiring decisions are always made by human recruiters.';

export const COMPATIBILITY_BANDS = [
  'Very High Compatibility',
  'High Compatibility',
  'Moderate Compatibility',
  'Low Compatibility',
] as const;
export type CompatibilityBand = (typeof COMPATIBILITY_BANDS)[number];

export const CRITERION_STATUSES = [
  'matched',
  'partial',
  'mismatch',
  'missing_evidence',
  'not_specified',
] as const;
export type CriterionMatchStatus = (typeof CRITERION_STATUSES)[number];

export const CRITERION_KEYS = [
  'requiredSkills',
  'preferredSkills',
  'education',
  'experience',
  'softSkills',
  'workplaceLocation',
] as const;
export type MatchCriterionKey = (typeof CRITERION_KEYS)[number];

/**
 * Controlled canonical skill aliases.
 * Strictly preserves domain boundaries (e.g. never equates java with javascript,
 * react with angular, or postgresql with mysql).
 */
const SKILL_CANONICAL_ALIASES: Record<string, string> = {
  js: 'javascript',
  ecmascript: 'javascript',
  'es6+': 'javascript',
  es6: 'javascript',
  ts: 'typescript',
  py: 'python',
  python3: 'python',
  'python 3': 'python',
  node: 'node.js',
  nodejs: 'node.js',
  'node js': 'node.js',
  reactjs: 'react',
  'react.js': 'react',
  'react js': 'react',
  nextjs: 'next.js',
  'next js': 'next.js',
  vuejs: 'vue.js',
  vue: 'vue.js',
  angularjs: 'angular',
  expressjs: 'express',
  'express.js': 'express',
  postgres: 'postgresql',
  pgsql: 'postgresql',
  mongo: 'mongodb',
  k8s: 'kubernetes',
  gcp: 'google cloud platform',
  'google cloud': 'google cloud platform',
  aws: 'amazon web services',
  'ci/cd': 'ci-cd',
  cicd: 'ci-cd',
  'ci cd': 'ci-cd',
  html5: 'html',
  css3: 'css',
  tailwind: 'tailwind css',
  tailwindcss: 'tailwind css',
  'tailwind-css': 'tailwind css',
  ml: 'machine learning',
  ai: 'artificial intelligence',
  'genai': 'generative ai',
  'gen ai': 'generative ai',
  rest: 'rest api',
  'rest apis': 'rest api',
  'restful api': 'rest api',
  'restful apis': 'rest api',
  graphqlapi: 'graphql',
  'ms sql': 'microsoft sql server',
  mssql: 'microsoft sql server',
  'sql server': 'microsoft sql server',
  powerbi: 'power bi',
  'power-bi': 'power bi',
  scikit: 'scikit-learn',
  sklearn: 'scikit-learn',
  tf: 'tensorflow',
  'git/github': 'git',
  github: 'git',
  problem_solving: 'problem solving',
  'problem-solving': 'problem solving',
  teamwork: 'team collaboration',
  'team work': 'team collaboration',
};

export function canonicalizeSkill(raw: string): string {
  const cleaned = sanitizePlainText(raw)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[.,;:()[\]]+|[.,;:()[\]]+$/g, '')
    .trim();

  if (!cleaned) return '';
  return SKILL_CANONICAL_ALIASES[cleaned] ?? cleaned;
}

export function deduplicateCanonicalSkills(
  rawSkills: readonly string[],
): Array<{ canonical: string; display: string }> {
  const map = new Map<string, string>();
  for (const raw of rawSkills) {
    const cleaned = sanitizePlainText(raw).replace(/\s+/g, ' ').trim();
    if (!cleaned || containsUnsafeMarkup(cleaned)) continue;
    const canonical = canonicalizeSkill(cleaned);
    if (canonical && !map.has(canonical)) {
      map.set(canonical, cleaned);
    }
  }
  return Array.from(map.entries()).map(([canonical, display]) => ({
    canonical,
    display,
  }));
}

export function classifyCompatibilityBand(score: number): CompatibilityBand {
  if (score >= 85) return 'Very High Compatibility';
  if (score >= 70) return 'High Compatibility';
  if (score >= 50) return 'Moderate Compatibility';
  return 'Low Compatibility';
}

export interface StudentMatchingPreferences {
  preferredLocations: string[];
  preferredWorkplaceTypes: WorkplaceType[];
  preferredEmploymentTypes: EmploymentType[];
  yearsOfExperience: number | null;
  graduationYear: number | null;
  highestEducation: EducationLevel | '';
}

export const EMPTY_STUDENT_MATCHING_PREFERENCES: StudentMatchingPreferences = {
  preferredLocations: [],
  preferredWorkplaceTypes: [],
  preferredEmploymentTypes: [],
  yearsOfExperience: null,
  graduationYear: null,
  highestEducation: '',
};

export interface CriterionScoreDetail {
  key: MatchCriterionKey;
  label: string;
  weight: number;
  applicable: boolean;
  status: CriterionMatchStatus;
  earnedPoints: number;
  maxPoints: number;
  evidenceSummary: string;
  matchedItems: string[];
  missingItems: string[];
}

export interface DeterministicJobMatchResult {
  jobId: string;
  sourceResumeAnalysisId: string;
  algorithmVersion: string;
  resumeVersion: string;
  jobVersion: string;
  overallScore: number;
  compatibilityBand: CompatibilityBand;
  evidenceCoverage: number;
  meetsMandatoryRequirements: boolean;
  eligibilityConcerns: string[];
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  matchedPreferredSkills: string[];
  missingPreferredSkills: string[];
  matchedSoftSkills: string[];
  missingSoftSkills: string[];
  criteria: CriterionScoreDetail[];
  detectedEducationLevel: EducationLevel | null;
  detectedGraduationYear: number | null;
  detectedExperienceYears: number | null;
}

const EDUCATION_TIER_RANK: Record<EducationLevel, number> = {
  'Any Graduate': 1,
  'Equivalent Practical Experience': 1,
  'High School / Diploma': 2,
  "Bachelor's Degree": 3,
  "Master's Degree": 4,
  'PhD / Doctorate': 5,
};

function detectEducationFromSummary(
  educationSummary: string,
  preferredEducation?: EducationLevel | '',
  preferredGradYear?: number | null,
): {
  level: EducationLevel | null;
  degrees: string[];
  graduationYear: number | null;
} {
  const lower = educationSummary.toLowerCase();
  const isAbsentText =
    !lower.trim() ||
    lower.includes('no formal education details detected') ||
    lower.includes('not specified');

  let level: EducationLevel | null = preferredEducation || null;

  if (!level && !isAbsentText) {
    if (/\b(ph\.?d|doctorate|doctoral)\b/.test(lower)) {
      level = 'PhD / Doctorate';
    } else if (
      /\b(m\.?\s?tech|m\.?\s?e\.?|m\.?\s?sc|mca|mba|master|ms\s+in|masters)\b/.test(
        lower,
      )
    ) {
      level = "Master's Degree";
    } else if (
      /\b(b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|bca|b\.?a\.?|bachelor|bs\s+in|bachelors|undergraduate)\b/.test(
        lower,
      )
    ) {
      level = "Bachelor's Degree";
    } else if (/\b(diploma|high school|secondary|12th|polytechnic)\b/.test(lower)) {
      level = 'High School / Diploma';
    }
  }

  const degreeCandidates: string[] = [];
  if (!isAbsentText) {
    const degreePatterns: Array<[RegExp, string]> = [
      [/\bb\.?\s?tech\b/i, 'b.tech'],
      [/\bb\.?\s?e\.?\b/i, 'b.e.'],
      [/\bb\.?\s?sc\b/i, 'b.sc'],
      [/\bbca\b/i, 'bca'],
      [/\bm\.?\s?tech\b/i, 'm.tech'],
      [/\bm\.?\s?sc\b/i, 'm.sc'],
      [/\bmca\b/i, 'mca'],
      [/\bmba\b/i, 'mba'],
      [/\bph\.?\s?d\b/i, 'phd'],
      [/computer science/i, 'computer science'],
      [/information technology/i, 'information technology'],
      [/data science/i, 'data science'],
      [/software engineering/i, 'software engineering'],
      [/electronics/i, 'electronics'],
    ];
    for (const [regex, tag] of degreePatterns) {
      if (regex.test(educationSummary)) {
        degreeCandidates.push(tag);
      }
    }
  }

  let graduationYear: number | null =
    preferredGradYear && Number.isInteger(preferredGradYear)
      ? preferredGradYear
      : null;

  if (graduationYear === null && !isAbsentText) {
    const yearMatches = educationSummary.match(/\b(20[1-3]\d)\b/g);
    if (yearMatches && yearMatches.length > 0) {
      const numericYears = yearMatches
        .map(Number)
        .filter((y) => y >= 2010 && y <= 2035);
      if (numericYears.length > 0) {
        graduationYear = Math.max(...numericYears);
      }
    }
  }

  return { level, degrees: degreeCandidates, graduationYear };
}

function estimateExperienceYears(
  workExperience: readonly string[],
  preferredYears?: number | null,
): { years: number | null; source: 'preference' | 'resume' | 'none' } {
  if (
    typeof preferredYears === 'number' &&
    Number.isFinite(preferredYears) &&
    preferredYears >= 0
  ) {
    return {
      years: Math.round(preferredYears * 10) / 10,
      source: 'preference',
    };
  }

  const cleanedEntries = workExperience
    .map((entry) => sanitizePlainText(entry))
    .filter((entry) => entry.length > 0);

  if (cleanedEntries.length === 0) {
    return { years: null, source: 'none' };
  }

  let totalMonths = 0;
  let foundExplicitDuration = false;

  for (const entry of cleanedEntries) {
    const yearMatch = entry.match(/(\d+(?:\.\d+)?)\s*(?:\+\s*)?(?:years?|yrs?)\b/i);
    if (yearMatch) {
      totalMonths += Number(yearMatch[1]) * 12;
      foundExplicitDuration = true;
      continue;
    }

    const monthMatch = entry.match(/(\d+)\s*(?:months?|mos?)\b/i);
    if (monthMatch) {
      totalMonths += Number(monthMatch[1]);
      foundExplicitDuration = true;
      continue;
    }

    const yearSpanMatch = entry.match(/\b(20\d{2})\s*[-–to]+\s*(20\d{2}|present|current)\b/i);
    if (yearSpanMatch) {
      const startYear = Number(yearSpanMatch[1]);
      const endYear = /present|current/i.test(yearSpanMatch[2])
        ? new Date().getUTCFullYear()
        : Number(yearSpanMatch[2]);
      if (endYear >= startYear && endYear - startYear <= 40) {
        totalMonths += Math.max(6, (endYear - startYear) * 12);
        foundExplicitDuration = true;
        continue;
      }
    }

    if (/\bintern(?:ship)?\b/i.test(entry)) {
      totalMonths += 4;
      foundExplicitDuration = true;
    }
  }

  if (!foundExplicitDuration) {
    // Concrete work entries exist without explicit durations; conservatively estimate 0.5 yr per entry capped at 2 yrs.
    return {
      years: Math.min(2, cleanedEntries.length * 0.5),
      source: 'resume',
    };
  }

  return {
    years: Math.round((totalMonths / 12) * 10) / 10,
    source: 'resume',
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectStudentCanonicalSkillSet(
  resume: ResumeAnalysisRecord,
  jobSkillsToProbe: readonly string[],
): Set<string> {
  const canonicalSet = new Set<string>();

  for (const item of [
    ...resume.results.technicalSkills,
    ...resume.results.matchingSkills,
  ]) {
    const key = canonicalizeSkill(item);
    if (key) canonicalSet.add(key);
  }

  const evidenceCorpus = [
    ...resume.results.projectExperience,
    ...resume.results.workExperience,
  ]
    .join('\n')
    .toLowerCase();

  if (evidenceCorpus.trim()) {
    for (const candidateSkill of jobSkillsToProbe) {
      const canonical = canonicalizeSkill(candidateSkill);
      if (!canonical || canonicalSet.has(canonical)) continue;
      // Match whole token boundary so "java" never triggers on "javascript"
      const escaped = escapeRegex(canonical);
      const boundaryRegex = new RegExp(`(^|[^a-z0-9+#.])${escaped}([^a-z0-9+#.]|$)`, 'i');
      if (boundaryRegex.test(evidenceCorpus)) {
        canonicalSet.add(canonical);
      }
    }
  }

  return canonicalSet;
}

function degreeMatchesAny(
  studentDegrees: readonly string[],
  eligibleDegrees: readonly string[],
  studentLevel: EducationLevel | null,
): boolean {
  const normalizedEligible = eligibleDegrees.map((d) =>
    d.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim(),
  );
  const normalizedStudent = studentDegrees.map((d) =>
    d.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim(),
  );

  for (const stu of normalizedStudent) {
    for (const elig of normalizedEligible) {
      if (stu === elig || stu.includes(elig) || elig.includes(stu)) {
        return true;
      }
    }
  }

  if (studentLevel === "Bachelor's Degree") {
    if (normalizedEligible.some((e) => e.includes('bachelor') || e === 'any graduate')) {
      return true;
    }
  }
  if (studentLevel === "Master's Degree") {
    if (normalizedEligible.some((e) => e.includes('master') || e === 'any graduate')) {
      return true;
    }
  }

  return false;
}

function computeFnvHash(payload: unknown): string {
  const serialized = JSON.stringify(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < serialized.length; i += 1) {
    const ch = serialized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeResumeVersionHash(resume: ResumeAnalysisRecord): string {
  return computeFnvHash({
    analysisId: resume.analysisId,
    targetRole: resume.targetRole,
    technicalSkills: resume.results.technicalSkills,
    softSkills: resume.results.softSkills,
    matchingSkills: resume.results.matchingSkills,
    missingSkills: resume.results.missingSkills,
    educationSummary: resume.results.educationSummary,
    workExperience: resume.results.workExperience,
    projectExperience: resume.results.projectExperience,
  });
}

export function computeJobVersionHash(job: JobPostingRecord): string {
  return computeFnvHash({
    jobId: job.jobId,
    title: job.title,
    department: job.department,
    employmentType: job.employmentType,
    workplaceType: job.workplaceType,
    location: job.location,
    education: job.education,
    eligibleDegrees: job.eligibleDegrees,
    graduationYears: job.graduationYears,
    experienceMin: job.experienceMin,
    experienceMax: job.experienceMax,
    requiredSkills: job.requiredSkills,
    preferredSkills: job.preferredSkills,
    softSkills: job.softSkills,
    certifications: job.certifications,
    status: job.status,
    applicationDeadlineMs: job.applicationDeadline?.toMillis() ?? null,
    updatedAtMs: job.updatedAt?.toMillis() ?? null,
  });
}

/**
 * Pure, deterministic weighted compatibility evaluator.
 * - Never mutates inputs.
 * - Normalizes and deduplicates technical & soft skills with controlled aliases.
 * - Separates missing evidence from confirmed incompatibility.
 * - Computes mandatory eligibility concerns independently from total score.
 */
export function evaluateDeterministicJobMatch(
  resume: ResumeAnalysisRecord,
  job: JobPostingRecord,
  preferences: StudentMatchingPreferences = EMPTY_STUDENT_MATCHING_PREFERENCES,
): DeterministicJobMatchResult {
  const requiredDeduplicated = deduplicateCanonicalSkills(job.requiredSkills);
  const preferredDeduplicated = deduplicateCanonicalSkills(job.preferredSkills).filter(
    (pref) => !requiredDeduplicated.some((req) => req.canonical === pref.canonical),
  );
  const softDeduplicated = deduplicateCanonicalSkills(job.softSkills);

  const studentTechnicalSet = collectStudentCanonicalSkillSet(resume, [
    ...requiredDeduplicated.map((s) => s.display),
    ...preferredDeduplicated.map((s) => s.display),
  ]);
  const studentSoftSet = new Set(
    resume.results.softSkills.map(canonicalizeSkill).filter(Boolean),
  );

  // 1. Required Technical Skills (Weight: 40)
  const matchedRequiredSkills: string[] = [];
  const missingRequiredSkills: string[] = [];
  for (const item of requiredDeduplicated) {
    if (studentTechnicalSet.has(item.canonical)) {
      matchedRequiredSkills.push(item.display);
    } else {
      missingRequiredSkills.push(item.display);
    }
  }

  let requiredCriterion: CriterionScoreDetail;
  if (requiredDeduplicated.length === 0) {
    requiredCriterion = {
      key: 'requiredSkills',
      label: 'Required Technical Skills',
      weight: MATCH_WEIGHTS.requiredSkills,
      applicable: false,
      status: 'not_specified',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.requiredSkills,
      evidenceSummary: 'Employer did not list mandatory technical skill tags.',
      matchedItems: [],
      missingItems: [],
    };
  } else if (studentTechnicalSet.size === 0) {
    requiredCriterion = {
      key: 'requiredSkills',
      label: 'Required Technical Skills',
      weight: MATCH_WEIGHTS.requiredSkills,
      applicable: true,
      status: 'missing_evidence',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.requiredSkills,
      evidenceSummary:
        'No technical skills were detected in your analyzed resume report to verify against required skills.',
      matchedItems: [],
      missingItems: missingRequiredSkills,
    };
  } else {
    const ratio = matchedRequiredSkills.length / requiredDeduplicated.length;
    const status: CriterionMatchStatus =
      ratio === 1 ? 'matched' : ratio > 0 ? 'partial' : 'mismatch';
    requiredCriterion = {
      key: 'requiredSkills',
      label: 'Required Technical Skills',
      weight: MATCH_WEIGHTS.requiredSkills,
      applicable: true,
      status,
      earnedPoints: Math.round(ratio * MATCH_WEIGHTS.requiredSkills * 10) / 10,
      maxPoints: MATCH_WEIGHTS.requiredSkills,
      evidenceSummary: `Matched ${matchedRequiredSkills.length} of ${requiredDeduplicated.length} required technical skills.`,
      matchedItems: matchedRequiredSkills,
      missingItems: missingRequiredSkills,
    };
  }

  // 2. Preferred Technical Skills (Weight: 15)
  const matchedPreferredSkills: string[] = [];
  const missingPreferredSkills: string[] = [];
  for (const item of preferredDeduplicated) {
    if (studentTechnicalSet.has(item.canonical)) {
      matchedPreferredSkills.push(item.display);
    } else {
      missingPreferredSkills.push(item.display);
    }
  }

  let preferredCriterion: CriterionScoreDetail;
  if (preferredDeduplicated.length === 0) {
    preferredCriterion = {
      key: 'preferredSkills',
      label: 'Preferred Technical Skills',
      weight: MATCH_WEIGHTS.preferredSkills,
      applicable: false,
      status: 'not_specified',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.preferredSkills,
      evidenceSummary: 'No preferred bonus technical skills listed for this role.',
      matchedItems: [],
      missingItems: [],
    };
  } else if (studentTechnicalSet.size === 0) {
    preferredCriterion = {
      key: 'preferredSkills',
      label: 'Preferred Technical Skills',
      weight: MATCH_WEIGHTS.preferredSkills,
      applicable: true,
      status: 'missing_evidence',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.preferredSkills,
      evidenceSummary:
        'Resume report lacks structured technical skill evidence to verify preferred skills.',
      matchedItems: [],
      missingItems: missingPreferredSkills,
    };
  } else {
    const ratio = matchedPreferredSkills.length / preferredDeduplicated.length;
    const status: CriterionMatchStatus =
      ratio === 1 ? 'matched' : ratio > 0 ? 'partial' : 'mismatch';
    preferredCriterion = {
      key: 'preferredSkills',
      label: 'Preferred Technical Skills',
      weight: MATCH_WEIGHTS.preferredSkills,
      applicable: true,
      status,
      earnedPoints: Math.round(ratio * MATCH_WEIGHTS.preferredSkills * 10) / 10,
      maxPoints: MATCH_WEIGHTS.preferredSkills,
      evidenceSummary: `Matched ${matchedPreferredSkills.length} of ${preferredDeduplicated.length} preferred technical skills.`,
      matchedItems: matchedPreferredSkills,
      missingItems: missingPreferredSkills,
    };
  }

  // 3. Education Alignment (Weight: 15)
  const eduDetected = detectEducationFromSummary(
    resume.results.educationSummary,
    preferences.highestEducation,
    preferences.graduationYear,
  );
  const eligibilityConcerns: string[] = [];

  if (missingRequiredSkills.length > 0) {
    eligibilityConcerns.push(
      `Missing mandatory technical skills (${missingRequiredSkills.length}): ${missingRequiredSkills.join(', ')}.`,
    );
  }

  let educationCriterion: CriterionScoreDetail;
  const requiresSpecificDegree = job.eligibleDegrees.length > 0;
  const requiresSpecificBatch = job.graduationYears.length > 0;
  const jobMinRank = EDUCATION_TIER_RANK[job.education];

  if (
    job.education === 'Any Graduate' &&
    !requiresSpecificDegree &&
    !requiresSpecificBatch &&
    eduDetected.level === null
  ) {
    educationCriterion = {
      key: 'education',
      label: 'Education & Academic Eligibility',
      weight: MATCH_WEIGHTS.education,
      applicable: true,
      status: 'missing_evidence',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.education,
      evidenceSummary:
        'Role accepts any graduate, but no formal education summary was evidenced in your resume or preferences.',
      matchedItems: [],
      missingItems: [job.education],
    };
  } else if (eduDetected.level === null) {
    educationCriterion = {
      key: 'education',
      label: 'Education & Academic Eligibility',
      weight: MATCH_WEIGHTS.education,
      applicable: true,
      status: 'missing_evidence',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.education,
      evidenceSummary: `Education details could not be verified from resume text against ${job.education}.`,
      matchedItems: [],
      missingItems: [job.education],
    };
    if (job.education !== 'Any Graduate' && job.education !== 'Equivalent Practical Experience') {
      eligibilityConcerns.push(
        `Education requirement (${job.education}) could not be verified from your analyzed resume.`,
      );
    }
  } else {
    const stuRank = EDUCATION_TIER_RANK[eduDetected.level];
    const levelMeets = stuRank >= jobMinRank;
    if (!levelMeets) {
      eligibilityConcerns.push(
        `Minimum education requires ${job.education}; resume reflects ${eduDetected.level}.`,
      );
    }

    let degreeRatio = 1;
    if (requiresSpecificDegree) {
      if (eduDetected.degrees.length === 0) {
        degreeRatio = 0.6;
        eligibilityConcerns.push(
          `Eligible degrees listed (${job.eligibleDegrees.join(', ')}) were not explicitly verified on resume.`,
        );
      } else if (
        degreeMatchesAny(eduDetected.degrees, job.eligibleDegrees, eduDetected.level)
      ) {
        degreeRatio = 1;
      } else {
        degreeRatio = 0.2;
        eligibilityConcerns.push(
          `Resume degree may not match eligible degrees: ${job.eligibleDegrees.join(', ')}.`,
        );
      }
    }

    let batchRatio = 1;
    if (requiresSpecificBatch) {
      if (eduDetected.graduationYear === null) {
        batchRatio = 0.6;
        eligibilityConcerns.push(
          `Target graduation years (${job.graduationYears.join(', ')}) could not be verified from resume or preferences.`,
        );
      } else if (job.graduationYears.includes(eduDetected.graduationYear)) {
        batchRatio = 1;
      } else {
        batchRatio = 0;
        eligibilityConcerns.push(
          `Graduation year ${eduDetected.graduationYear} does not match eligible batches (${job.graduationYears.join(', ')}).`,
        );
      }
    }

    const rawEduRatio = levelMeets
      ? 0.5 + 0.25 * degreeRatio + 0.25 * batchRatio
      : 0.25 * degreeRatio * batchRatio;

    const status: CriterionMatchStatus =
      rawEduRatio >= 0.95 ? 'matched' : rawEduRatio >= 0.45 ? 'partial' : 'mismatch';

    educationCriterion = {
      key: 'education',
      label: 'Education & Academic Eligibility',
      weight: MATCH_WEIGHTS.education,
      applicable: true,
      status,
      earnedPoints: Math.round(rawEduRatio * MATCH_WEIGHTS.education * 10) / 10,
      maxPoints: MATCH_WEIGHTS.education,
      evidenceSummary: `${eduDetected.level}${eduDetected.graduationYear ? ` (Batch ${eduDetected.graduationYear})` : ''} evaluated against ${job.education}.`,
      matchedItems: levelMeets ? [eduDetected.level] : [],
      missingItems: levelMeets ? [] : [job.education],
    };
  }

  // 4. Experience Fit (Weight: 15)
  const expDetected = estimateExperienceYears(
    resume.results.workExperience,
    preferences.yearsOfExperience,
  );

  let experienceCriterion: CriterionScoreDetail;
  if (expDetected.years === null) {
    if (job.experienceMin === 0) {
      // Entry-level / fresher-friendly role when no work history is present.
      const hasProjects = resume.results.projectExperience.length > 0;
      experienceCriterion = {
        key: 'experience',
        label: 'Experience Alignment',
        weight: MATCH_WEIGHTS.experience,
        applicable: true,
        status: hasProjects ? 'matched' : 'partial',
        earnedPoints: hasProjects ? MATCH_WEIGHTS.experience : Math.round(MATCH_WEIGHTS.experience * 0.7 * 10) / 10,
        maxPoints: MATCH_WEIGHTS.experience,
        evidenceSummary: hasProjects
          ? `Entry-level friendly role (${job.experienceMin}–${job.experienceMax} yrs) aligned with your practical project background.`
          : `Role starts at 0 yrs experience; adding internship or work experience strengthens this criterion.`,
        matchedItems: hasProjects ? ['Entry-level eligibility'] : [],
        missingItems: [],
      };
    } else {
      experienceCriterion = {
        key: 'experience',
        label: 'Experience Alignment',
        weight: MATCH_WEIGHTS.experience,
        applicable: true,
        status: 'missing_evidence',
        earnedPoints: 0,
        maxPoints: MATCH_WEIGHTS.experience,
        evidenceSummary: `Role requires ${job.experienceMin}–${job.experienceMax} yrs experience, but no quantified work history was evidenced in your resume or preferences.`,
        matchedItems: [],
        missingItems: [`${job.experienceMin}+ yrs experience`],
      };
      eligibilityConcerns.push(
        `Minimum ${job.experienceMin} years of experience required; no matching work experience duration evidenced.`,
      );
    }
  } else {
    const yrs = expDetected.years;
    if (yrs >= job.experienceMin && yrs <= job.experienceMax) {
      experienceCriterion = {
        key: 'experience',
        label: 'Experience Alignment',
        weight: MATCH_WEIGHTS.experience,
        applicable: true,
        status: 'matched',
        earnedPoints: MATCH_WEIGHTS.experience,
        maxPoints: MATCH_WEIGHTS.experience,
        evidenceSummary: `Evidenced ~${yrs} yrs fits the ${job.experienceMin}–${job.experienceMax} yr target range.`,
        matchedItems: [`~${yrs} yrs experience`],
        missingItems: [],
      };
    } else if (yrs > job.experienceMax) {
      // Slightly over max range still meets minimum requirement; partial credit.
      const gapOver = yrs - job.experienceMax;
      const ratio = gapOver <= 2 ? 0.85 : 0.65;
      experienceCriterion = {
        key: 'experience',
        label: 'Experience Alignment',
        weight: MATCH_WEIGHTS.experience,
        applicable: true,
        status: 'partial',
        earnedPoints: Math.round(ratio * MATCH_WEIGHTS.experience * 10) / 10,
        maxPoints: MATCH_WEIGHTS.experience,
        evidenceSummary: `Evidenced ~${yrs} yrs exceeds the ${job.experienceMin}–${job.experienceMax} yr range.`,
        matchedItems: [`~${yrs} yrs experience`],
        missingItems: [],
      };
    } else {
      const deficit = job.experienceMin - yrs;
      const ratio = deficit <= 0.5 ? 0.65 : deficit <= 1.5 ? 0.35 : 0.1;
      experienceCriterion = {
        key: 'experience',
        label: 'Experience Alignment',
        weight: MATCH_WEIGHTS.experience,
        applicable: true,
        status: deficit <= 1 ? 'partial' : 'mismatch',
        earnedPoints: Math.round(ratio * MATCH_WEIGHTS.experience * 10) / 10,
        maxPoints: MATCH_WEIGHTS.experience,
        evidenceSummary: `Evidenced ~${yrs} yrs is below the ${job.experienceMin} yr minimum requirement.`,
        matchedItems: yrs > 0 ? [`~${yrs} yrs experience`] : [],
        missingItems: [`${job.experienceMin} yrs minimum`],
      };
      eligibilityConcerns.push(
        `Requires at least ${job.experienceMin} yrs experience (evidenced ~${yrs} yrs).`,
      );
    }
  }

  // 5. Soft Skills Alignment (Weight: 10)
  const matchedSoftSkills: string[] = [];
  const missingSoftSkills: string[] = [];
  for (const item of softDeduplicated) {
    if (studentSoftSet.has(item.canonical)) {
      matchedSoftSkills.push(item.display);
    } else {
      missingSoftSkills.push(item.display);
    }
  }

  let softCriterion: CriterionScoreDetail;
  if (softDeduplicated.length === 0) {
    softCriterion = {
      key: 'softSkills',
      label: 'Soft Skills & Collaboration',
      weight: MATCH_WEIGHTS.softSkills,
      applicable: false,
      status: 'not_specified',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.softSkills,
      evidenceSummary: 'Employer did not specify soft skill tags for this role.',
      matchedItems: [],
      missingItems: [],
    };
  } else if (studentSoftSet.size === 0) {
    softCriterion = {
      key: 'softSkills',
      label: 'Soft Skills & Collaboration',
      weight: MATCH_WEIGHTS.softSkills,
      applicable: true,
      status: 'missing_evidence',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.softSkills,
      evidenceSummary:
        'Soft skills were not separately extracted in this resume report; missing evidence does not penalize real interpersonal ability.',
      matchedItems: [],
      missingItems: missingSoftSkills,
    };
  } else {
    const ratio = matchedSoftSkills.length / softDeduplicated.length;
    const status: CriterionMatchStatus =
      ratio === 1 ? 'matched' : ratio > 0 ? 'partial' : 'mismatch';
    softCriterion = {
      key: 'softSkills',
      label: 'Soft Skills & Collaboration',
      weight: MATCH_WEIGHTS.softSkills,
      applicable: true,
      status,
      earnedPoints: Math.round(ratio * MATCH_WEIGHTS.softSkills * 10) / 10,
      maxPoints: MATCH_WEIGHTS.softSkills,
      evidenceSummary: `Matched ${matchedSoftSkills.length} of ${softDeduplicated.length} listed soft skills.`,
      matchedItems: matchedSoftSkills,
      missingItems: missingSoftSkills,
    };
  }

  // 6. Workplace & Location Preferences (Weight: 5)
  const hasWorkplacePref = preferences.preferredWorkplaceTypes.length > 0;
  const hasLocationPref = preferences.preferredLocations.some((l) => l.trim().length > 0);
  const hasEmploymentPref = preferences.preferredEmploymentTypes.length > 0;
  const hasAnyLocationPreference =
    hasWorkplacePref || hasLocationPref || hasEmploymentPref;

  let workplaceCriterion: CriterionScoreDetail;
  if (!hasAnyLocationPreference) {
    workplaceCriterion = {
      key: 'workplaceLocation',
      label: 'Workplace & Location Fit',
      weight: MATCH_WEIGHTS.workplaceLocation,
      applicable: true,
      status: 'missing_evidence',
      earnedPoints: 0,
      maxPoints: MATCH_WEIGHTS.workplaceLocation,
      evidenceSummary:
        'Optional student location/workplace preferences are not set yet. Excluded from compatibility penalty.',
      matchedItems: [],
      missingItems: [],
    };
  } else {
    const subScores: number[] = [];
    const matchedPrefLabels: string[] = [];
    const unmatchedPrefLabels: string[] = [];

    if (hasWorkplacePref) {
      if (preferences.preferredWorkplaceTypes.includes(job.workplaceType)) {
        subScores.push(1);
        matchedPrefLabels.push(job.workplaceType);
      } else {
        subScores.push(0);
        unmatchedPrefLabels.push(`Workplace: ${job.workplaceType}`);
      }
    }

    if (hasLocationPref) {
      const normalizedJobLoc = job.location.toLowerCase();
      const locMatched =
        job.workplaceType === 'Remote' ||
        preferences.preferredLocations.some((pref) => {
          const p = pref.trim().toLowerCase();
          return (
            p.length > 0 &&
            (normalizedJobLoc.includes(p) || p.includes(normalizedJobLoc))
          );
        });
      if (locMatched) {
        subScores.push(1);
        matchedPrefLabels.push(job.location);
      } else {
        subScores.push(0);
        unmatchedPrefLabels.push(`Location: ${job.location}`);
      }
    }

    if (hasEmploymentPref) {
      if (preferences.preferredEmploymentTypes.includes(job.employmentType)) {
        subScores.push(1);
        matchedPrefLabels.push(job.employmentType);
      } else {
        subScores.push(0);
        unmatchedPrefLabels.push(`Type: ${job.employmentType}`);
      }
    }

    const avgRatio =
      subScores.reduce((acc, val) => acc + val, 0) / subScores.length;
    const status: CriterionMatchStatus =
      avgRatio === 1 ? 'matched' : avgRatio > 0 ? 'partial' : 'mismatch';

    workplaceCriterion = {
      key: 'workplaceLocation',
      label: 'Workplace & Location Fit',
      weight: MATCH_WEIGHTS.workplaceLocation,
      applicable: true,
      status,
      earnedPoints: Math.round(avgRatio * MATCH_WEIGHTS.workplaceLocation * 10) / 10,
      maxPoints: MATCH_WEIGHTS.workplaceLocation,
      evidenceSummary:
        status === 'matched'
          ? `Matches your workplace & location preferences (${matchedPrefLabels.join(', ')}).`
          : `Partial or differing fit against your saved preferences.`,
      matchedItems: matchedPrefLabels,
      missingItems: unmatchedPrefLabels,
    };
  }

  const criteria: CriterionScoreDetail[] = [
    requiredCriterion,
    preferredCriterion,
    educationCriterion,
    experienceCriterion,
    softCriterion,
    workplaceCriterion,
  ];

  // Aggregate weighted score cleanly:
  // - Non-applicable (not_specified) criteria are excluded from denominator.
  // - Optional workplaceLocation when `missing_evidence` is excluded from denominator so absent optional preferences never penalize a candidate.
  // - Core resume requirements remain in denominator so missing required resume skills/education/experience cannot score 100%.
  let scoreNumerator = 0;
  let scoreDenominator = 0;
  let totalApplicableWeight = 0;
  let evidencedWeight = 0;

  for (const c of criteria) {
    if (!c.applicable) continue;
    totalApplicableWeight += c.weight;
    if (c.status !== 'missing_evidence') {
      evidencedWeight += c.weight;
    }

    if (c.key === 'workplaceLocation' && c.status === 'missing_evidence') {
      continue;
    }
    scoreNumerator += c.earnedPoints;
    scoreDenominator += c.weight;
  }

  const overallScore =
    scoreDenominator === 0
      ? 0
      : Math.max(0, Math.min(100, Math.round((scoreNumerator / scoreDenominator) * 100)));

  const evidenceCoverage =
    totalApplicableWeight === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round((evidencedWeight / totalApplicableWeight) * 100)));

  const meetsMandatoryRequirements = eligibilityConcerns.length === 0;

  return {
    jobId: job.jobId,
    sourceResumeAnalysisId: resume.analysisId,
    algorithmVersion: MATCH_ALGORITHM_VERSION,
    resumeVersion: computeResumeVersionHash(resume),
    jobVersion: computeJobVersionHash(job),
    overallScore,
    compatibilityBand: classifyCompatibilityBand(overallScore),
    evidenceCoverage,
    meetsMandatoryRequirements,
    eligibilityConcerns,
    matchedRequiredSkills,
    missingRequiredSkills,
    matchedPreferredSkills,
    missingPreferredSkills,
    matchedSoftSkills,
    missingSoftSkills,
    criteria,
    detectedEducationLevel: eduDetected.level,
    detectedGraduationYear: eduDetected.graduationYear,
    detectedExperienceYears: expDetected.years,
  };
}

// ---------------------------------------------------------------------------
// Zod Schemas for POST /api/jobs/match/explain & Firestore persistence
// ---------------------------------------------------------------------------

export const AiMatchExplanationSchema = z.object({
  overallSummary: z.string().trim().min(10).max(900),
  advisoryDisclaimer: z.string().trim().min(10).max(500),
  recommendationReasons: z.array(z.string().trim().min(2).max(260)).max(6),
  evidencedMatchingSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  missingOrUnverifiedSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  eligibilityConcerns: z.array(z.string().trim().min(2).max(260)).max(8),
  relevantProjectExperience: z.array(z.string().trim().min(2).max(900)).max(8),
  suggestedResumeImprovements: z.array(z.string().trim().min(2).max(260)).max(8),
  recommendedLearningPriorities: z.array(z.string().trim().min(2).max(200)).max(8),
  practicalPreparationActivities: z.array(z.string().trim().min(2).max(280)).max(6),
});
export type AiMatchExplanation = z.infer<typeof AiMatchExplanationSchema>;

export const DeterministicScoreBreakdownSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  compatibilityBand: z.enum(COMPATIBILITY_BANDS),
  evidenceCoverage: z.number().int().min(0).max(100),
  meetsMandatoryRequirements: z.boolean(),
  eligibilityConcerns: z.array(z.string().trim().min(1).max(260)).max(8),
  matchedRequiredSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  missingRequiredSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  matchedPreferredSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  missingPreferredSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  matchedSoftSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  missingSoftSkills: z.array(z.string().trim().min(1).max(80)).max(30),
  criteria: z
    .array(
      z.object({
        key: z.enum(CRITERION_KEYS),
        label: z.string().trim().min(1).max(80),
        weight: z.number().min(0).max(100),
        applicable: z.boolean(),
        status: z.enum(CRITERION_STATUSES),
        earnedPoints: z.number().min(0).max(100),
        maxPoints: z.number().min(0).max(100),
        evidenceSummary: z.string().trim().min(1).max(320),
        matchedItems: z.array(z.string().trim().min(1).max(80)).max(30),
        missingItems: z.array(z.string().trim().min(1).max(80)).max(30),
      }),
    )
    .length(6),
});

export const JobMatchExplainRequestSchema = z.object({
  jobId: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  sourceResumeAnalysisId: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  algorithmVersion: z.string().trim().min(1).max(24),
  resumeVersion: z.string().trim().min(1).max(32),
  jobVersion: z.string().trim().min(1).max(32),
  jobTitle: z.string().trim().min(2).max(120),
  companyName: z.string().trim().min(2).max(140),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  workplaceType: z.enum(WORKPLACE_TYPES),
  location: z.string().trim().max(120),
  educationRequirement: z.enum(EDUCATION_LEVELS),
  experienceMin: z.number().min(0).max(60),
  experienceMax: z.number().min(0).max(60),
  jobDescriptionSnippet: z.string().trim().max(2500),
  targetRole: z.string().trim().min(2).max(120),
  educationSummary: z.string().trim().max(1000),
  projectExperience: z.array(z.string().trim().min(1).max(900)).max(12),
  workExperience: z.array(z.string().trim().min(1).max(900)).max(12),
  deterministicScore: DeterministicScoreBreakdownSchema,
});
export type JobMatchExplainRequest = z.infer<typeof JobMatchExplainRequestSchema>;

export const JobMatchExplainApiSuccessSchema = z.object({
  jobId: z.string().trim().min(1),
  sourceResumeAnalysisId: z.string().trim().min(1),
  algorithmVersion: z.string().trim().min(1),
  resumeVersion: z.string().trim().min(1),
  jobVersion: z.string().trim().min(1),
  deterministicScore: z.number().int().min(0).max(100),
  compatibilityBand: z.enum(COMPATIBILITY_BANDS),
  explanation: AiMatchExplanationSchema,
});
export type JobMatchExplainApiSuccess = z.infer<
  typeof JobMatchExplainApiSuccessSchema
>;

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced && fenced[1] ? fenced[1].trim() : trimmed;
}

function normalizeBoundedStringArray(
  value: unknown,
  fallback: readonly string[],
  maxItems: number,
  maxLen: number,
): string[] {
  const source = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of source) {
    if (typeof item !== 'string') continue;
    const cleaned = sanitizePlainText(item).replace(/\s+/g, ' ').slice(0, maxLen).trim();
    if (!cleaned || containsUnsafeMarkup(cleaned)) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
    if (out.length >= maxItems) break;
  }

  if (out.length === 0 && fallback.length > 0) {
    return fallback.slice(0, maxItems).map((item) => item.slice(0, maxLen));
  }
  return out;
}

export type JobMatchExplanationParseOutcome =
  | { ok: true; data: AiMatchExplanation }
  | {
      ok: false;
      code: 'EMPTY' | 'MALFORMED_JSON' | 'INVALID_SCHEMA';
      message: string;
      fields?: string[];
    };

export function parseAndNormalizeAiMatchExplanation(
  rawText: string,
  request: JobMatchExplainRequest,
): JobMatchExplanationParseOutcome {
  const cleaned = stripJsonCodeFences(rawText);
  if (!cleaned) {
    return {
      ok: false,
      code: 'EMPTY',
      message: 'Gemini returned an empty job match explanation response.',
    };
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: 'MALFORMED_JSON',
      message: 'Gemini returned malformed JSON while generating match explanation.',
    };
  }

  if (
    !parsedUnknown ||
    typeof parsedUnknown !== 'object' ||
    Array.isArray(parsedUnknown)
  ) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: 'Gemini returned an unexpected JSON shape instead of a match explanation object.',
      fields: ['root'],
    };
  }

  const record = parsedUnknown as Record<string, unknown>;
  const det = request.deterministicScore;
  const fallbackSummary = `Your analyzed resume scores ${det.overallScore}/100 (${det.compatibilityBand}) for ${request.jobTitle} at ${request.companyName}, matching ${det.matchedRequiredSkills.length} required skills with ${det.missingRequiredSkills.length} required skills not yet evidenced.`;

  const overallSummary =
    typeof record.overallSummary === 'string' &&
    sanitizePlainText(record.overallSummary).length >= 10 &&
    !containsUnsafeMarkup(record.overallSummary)
      ? sanitizePlainText(record.overallSummary).slice(0, 900)
      : fallbackSummary.slice(0, 900);

  const missingUnion = Array.from(
    new Set([
      ...det.missingRequiredSkills,
      ...det.missingPreferredSkills,
    ]),
  );

  const matchedUnion = Array.from(
    new Set([
      ...det.matchedRequiredSkills,
      ...det.matchedPreferredSkills,
    ]),
  );

  const candidate: AiMatchExplanation = {
    overallSummary,
    advisoryDisclaimer: MATCH_ADVISORY_DISCLAIMER,
    recommendationReasons: normalizeBoundedStringArray(
      record.recommendationReasons,
      matchedUnion.length > 0
        ? [
            `Evidenced alignment on ${matchedUnion.slice(0, 4).join(', ')} for ${request.jobTitle}.`,
          ]
        : [`Role category and foundational resume structure evaluated for ${request.jobTitle}.`],
      6,
      260,
    ),
    // Ground matched & missing skills deterministically so AI never fabricates nonexistent skills.
    evidencedMatchingSkills: matchedUnion.slice(0, 30),
    missingOrUnverifiedSkills: missingUnion.slice(0, 30),
    eligibilityConcerns:
      det.eligibilityConcerns.length > 0
        ? det.eligibilityConcerns.slice(0, 8)
        : [],
    relevantProjectExperience: normalizeBoundedStringArray(
      record.relevantProjectExperience,
      request.projectExperience.slice(0, 4),
      8,
      320,
    ),
    suggestedResumeImprovements: normalizeBoundedStringArray(
      record.suggestedResumeImprovements,
      missingUnion.length > 0
        ? [
            `Quantify project outcomes demonstrating ${missingUnion.slice(0, 3).join(', ')} where you have hands-on experience.`,
          ]
        : ['Highlight measurable engineering impact aligned with role responsibilities.'],
      8,
      260,
    ),
    recommendedLearningPriorities: normalizeBoundedStringArray(
      record.recommendedLearningPriorities,
      missingUnion.slice(0, 5),
      8,
      200,
    ),
    practicalPreparationActivities: normalizeBoundedStringArray(
      record.practicalPreparationActivities,
      missingUnion.length > 0
        ? [
            `Build a scoped portfolio exercise practicing ${missingUnion.slice(0, 2).join(' and ')} tailored to ${request.jobTitle}.`,
          ]
        : [`Review architecture trade-offs and system design questions for ${request.jobTitle}.`],
      6,
      280,
    ),
  };

  const validation = AiMatchExplanationSchema.safeParse(candidate);
  if (!validation.success) {
    const fields = formatZodIssuePaths(validation.error);
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: `AI match explanation failed validation on fields: ${fields.join(', ')}.`,
      fields,
    };
  }

  return { ok: true, data: validation.data };
}
