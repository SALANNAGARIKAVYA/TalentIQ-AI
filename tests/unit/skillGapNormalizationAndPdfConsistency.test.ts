import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  canonicalizeSkillCompetency,
  computeSkillInventory,
  deduplicateAndMergeSkillEvaluations,
  reconcileSkillGapDataset,
  reconcileSkillGapForReport,
} from '../../src/utils/skillCoverage';
import { parseAndNormalizeSkillGapEvaluation } from '../../src/schemas/skillGapSchema';
import {
  createCombinedCareerReportPdfDocument,
  createSkillGapPdfDocument,
} from '../../src/services/pdfReportService';
import { ResumeAnalysisResult, SkillGapEvaluationResult } from '../../src/types';
import { SYNTHETIC_STUDENT_UID } from '../fixtures/syntheticAuthFixtures';
import {
  SYNTHETIC_PROGRESS_RECORD,
  SYNTHETIC_RESUME_RECORD,
  SYNTHETIC_SKILL_GAP_RECORD,
  createSyntheticRoadmapRecord,
} from '../fixtures/syntheticCareerChainFixtures';

function extractPdfAsciiText(doc: { output: (type: 'arraybuffer') => ArrayBuffer }): string {
  const bytes = Buffer.from(doc.output('arraybuffer'));
  const chunks: string[] = [];

  const streamMarker = Buffer.from('stream');
  const endstreamMarker = Buffer.from('endstream');
  let offset = 0;

  while (offset < bytes.length) {
    const startIdx = bytes.indexOf(streamMarker, offset);
    if (startIdx === -1) break;
    let payloadStart = startIdx + streamMarker.length;
    if (bytes[payloadStart] === 0x0d && bytes[payloadStart + 1] === 0x0a) {
      payloadStart += 2;
    } else if (bytes[payloadStart] === 0x0a || bytes[payloadStart] === 0x0d) {
      payloadStart += 1;
    }
    const endIdx = bytes.indexOf(endstreamMarker, payloadStart);
    if (endIdx === -1) break;
    let payloadEnd = endIdx;
    while (
      payloadEnd > payloadStart &&
      (bytes[payloadEnd - 1] === 0x0a || bytes[payloadEnd - 1] === 0x0d)
    ) {
      payloadEnd -= 1;
    }
    try {
      const inflated = zlib.inflateSync(bytes.subarray(payloadStart, payloadEnd));
      chunks.push(inflated.toString('latin1'));
    } catch {
      // Non-deflated stream
      chunks.push(bytes.subarray(payloadStart, payloadEnd).toString('latin1'));
    }
    offset = endIdx + endstreamMarker.length;
  }

  return chunks.length > 0 ? chunks.join('\n') : bytes.toString('latin1');
}

const FULL_STACK_DUPLICATED_ANALYSIS: ResumeAnalysisResult = {
  ...SYNTHETIC_RESUME_RECORD.results,
  overallScore: 76,
  roleRelevanceScore: 74,
  technicalSkills: [
    'TypeScript',
    'JS',
    'React.js',
    'Node.js',
    'Express',
    'PostgreSQL',
    'MongoDB',
    'HTML5',
    'CSS3',
  ],
  softSkills: ['Communication', 'Agile Collaboration'],
  matchingSkills: [
    'JavaScript',
    'JS',
    'TypeScript',
    'ts',
    'React',
    'React.js',
    'Node.js',
    'HTML5',
    'CSS3',
    'RESTful APIs',
    'REST API',
    'Git / GitHub',
    'Version Control (Git)',
  ],
  missingSkills: [
    'Backend Frameworks (Node.js / Express)',
    'Backend Framework',
    'Back-End Frameworks',
    'Database Management (SQL & NoSQL)',
    'DBMS',
    'Database Systems (PostgreSQL, MongoDB)',
    'Docker',
    'K8s',
    'Kubernetes',
    'CI/CD',
    'Continuous Integration',
  ],
};

describe('Skill Gap Normalization, Consolidation, Dynamic Coverage & PDF Consistency', () => {
  it('1. Consolidates Backend Frameworks and Database Management duplicates while preserving evidence', () => {
    const bf1 = canonicalizeSkillCompetency('Backend Frameworks (Node.js / Express)');
    const bf2 = canonicalizeSkillCompetency('Back-End Framework');
    const bf3 = canonicalizeSkillCompetency('Server-Side Frameworks: Django, FastAPI');

    expect(bf1.canonicalKey).toBe('backend frameworks');
    expect(bf2.canonicalKey).toBe('backend frameworks');
    expect(bf3.canonicalKey).toBe('backend frameworks');
    expect(bf1.canonicalLabel).toBe('Backend Frameworks');
    expect(bf1.evidenceItems).toEqual(['Node.js', 'Express']);
    expect(bf3.evidenceItems).toEqual(['Django', 'FastAPI']);

    const db1 = canonicalizeSkillCompetency('Database Management (SQL & NoSQL)');
    const db2 = canonicalizeSkillCompetency('DBMS');
    const db3 = canonicalizeSkillCompetency('Database Systems (PostgreSQL, MongoDB)');

    expect(db1.canonicalKey).toBe('database management');
    expect(db2.canonicalKey).toBe('database management');
    expect(db3.canonicalKey).toBe('database management');
    expect(db1.canonicalLabel).toBe('Database Management');
    expect(db1.evidenceItems).toEqual(['SQL', 'NoSQL']);
    expect(db3.evidenceItems).toEqual(['PostgreSQL', 'MongoDB']);
  });

  it('2. Matches technical skill aliases cleanly while enforcing strict domain separation', () => {
    expect(canonicalizeSkillCompetency('JS').canonicalKey).toBe(
      canonicalizeSkillCompetency('JavaScript').canonicalKey,
    );
    expect(canonicalizeSkillCompetency('TS').canonicalKey).toBe(
      canonicalizeSkillCompetency('TypeScript').canonicalKey,
    );
    expect(canonicalizeSkillCompetency('React.js').canonicalKey).toBe(
      canonicalizeSkillCompetency('React').canonicalKey,
    );
    expect(canonicalizeSkillCompetency('Postgres').canonicalKey).toBe(
      canonicalizeSkillCompetency('PostgreSQL').canonicalKey,
    );
    expect(canonicalizeSkillCompetency('K8s').canonicalKey).toBe(
      canonicalizeSkillCompetency('Kubernetes').canonicalKey,
    );

    // Strict domain boundaries must never collapse distinct technologies
    expect(canonicalizeSkillCompetency('Java').canonicalKey).not.toBe(
      canonicalizeSkillCompetency('JavaScript').canonicalKey,
    );
    expect(canonicalizeSkillCompetency('PostgreSQL').canonicalKey).not.toBe(
      canonicalizeSkillCompetency('MySQL').canonicalKey,
    );
    expect(canonicalizeSkillCompetency('React').canonicalKey).not.toBe(
      canonicalizeSkillCompetency('Angular').canonicalKey,
    );
  });

  it('3. Produces exact 8 matching + 5 missing = 13 unique Full Stack rows without 15-row drift or Pending gaps', () => {
    const rawEval: SkillGapEvaluationResult = {
      summary: 'Candidate shows strong frontend & JS alignment with 5 missing competencies.',
      verificationDisclaimer: 'Advisory evaluation.',
      skillEvaluations: [
        {
          skillName: 'Backend Frameworks (Node.js / Express)',
          skillCategory: 'Backend',
          importance: 'High',
          learningPriority: 'High',
          whyRelevant: 'Builds production APIs.',
          recommendedTopics: ['Express routing', 'Middleware'],
          practicalExercise: 'Create modular Express API.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'Backend Framework (Django)',
          skillCategory: 'Server-Side',
          importance: 'Critical',
          learningPriority: 'Medium',
          whyRelevant: 'Structured backend architecture.',
          recommendedTopics: ['ORM models', 'Middleware'],
          practicalExercise: 'Build Django REST service.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'Database Management (SQL)',
          skillCategory: 'Databases',
          importance: 'High',
          learningPriority: 'High',
          whyRelevant: 'Data integrity and indexing.',
          recommendedTopics: ['Joins', 'Transactions'],
          practicalExercise: 'Design normalized schema.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'DBMS (NoSQL)',
          skillCategory: 'Databases',
          importance: 'Moderate',
          learningPriority: 'Medium',
          whyRelevant: 'Document storage scalability.',
          recommendedTopics: ['Document modeling'],
          practicalExercise: 'Index MongoDB collections.',
          estimatedDuration: '5 days',
        },
        {
          skillName: 'Docker',
          skillCategory: 'DevOps',
          importance: 'High',
          learningPriority: 'Medium',
          whyRelevant: 'Consistent container builds.',
          recommendedTopics: ['Dockerfile', 'Compose'],
          practicalExercise: 'Dockerize web app.',
          estimatedDuration: '4 days',
        },
        {
          skillName: 'K8s',
          skillCategory: 'DevOps',
          importance: 'Moderate',
          learningPriority: 'Low',
          whyRelevant: 'Container orchestration.',
          recommendedTopics: ['Pods', 'Services'],
          practicalExercise: 'Deploy pod manifest.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'CI/CD',
          skillCategory: 'DevOps',
          importance: 'High',
          learningPriority: 'High',
          whyRelevant: 'Automated build and test pipelines.',
          recommendedTopics: ['GitHub Actions'],
          practicalExercise: 'Add automated CI workflow.',
          estimatedDuration: '3 days',
        },
      ],
    };

    const reconciled = reconcileSkillGapDataset({
      analysis: FULL_STACK_DUPLICATED_ANALYSIS,
      evaluation: rawEval,
    });

    expect(reconciled.inventory.metrics.matchingCount).toBe(8);
    expect(reconciled.inventory.metrics.missingCount).toBe(5);
    expect(reconciled.inventory.metrics.coveragePercentage).toBe(62);
    expect(reconciled.comparisonRows).toHaveLength(13);
    expect(reconciled.unresolvedMissingSkills).toHaveLength(0);
    expect(reconciled.isEvaluationComplete).toBe(true);
    expect(reconciled.evaluation?.skillEvaluations).toHaveLength(5);

    const bfRow = reconciled.comparisonRows.find(
      (r) => r.entry.normalizedKey === 'backend frameworks',
    );
    expect(bfRow?.entry.displayName).toBe('Backend Frameworks');
    expect(bfRow?.entry.evidenceItems).toEqual(
      expect.arrayContaining(['Node.js', 'Express']),
    );
    expect(bfRow?.aiDetail?.importance).toBe('Critical'); // Highest merged importance
    expect(bfRow?.aiDetail?.learningPriority).toBe('High'); // Highest merged priority

    const dbRow = reconciled.comparisonRows.find(
      (r) => r.entry.normalizedKey === 'database management',
    );
    expect(dbRow?.entry.displayName).toBe('Database Management');
    expect(dbRow?.entry.evidenceItems).toEqual(
      expect.arrayContaining(['SQL', 'NoSQL', 'PostgreSQL', 'MongoDB']),
    );
    expect(dbRow?.aiDetail?.recommendedTopics).toEqual(
      expect.arrayContaining(['Joins', 'Transactions', 'Document modeling']),
    );
  });

  it('4. Calculates skill coverage dynamically across varying match/gap ratios (never hardcoded)', () => {
    const emptyInv = computeSkillInventory({
      ...SYNTHETIC_RESUME_RECORD.results,
      matchingSkills: [],
      missingSkills: [],
    });
    expect(emptyInv.metrics.coveragePercentage).toBe(0);

    const fiftyInv = computeSkillInventory({
      ...SYNTHETIC_RESUME_RECORD.results,
      matchingSkills: ['React', 'TypeScript', 'SQL', 'Docker', 'Git'],
      missingSkills: ['Kubernetes', 'GraphQL', 'CI/CD', 'AWS', 'Redis'],
    });
    expect(fiftyInv.metrics.coveragePercentage).toBe(50);

    const seventyInv = computeSkillInventory({
      ...SYNTHETIC_RESUME_RECORD.results,
      matchingSkills: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
      missingSkills: ['H', 'I', 'J'],
    });
    expect(seventyInv.metrics.coveragePercentage).toBe(70);

    const fullInv = computeSkillInventory({
      ...SYNTHETIC_RESUME_RECORD.results,
      matchingSkills: ['TypeScript', 'React', 'Node.js'],
      missingSkills: ['ts', 'reactjs'], // Both already matched via alias!
    });
    expect(fullInv.metrics.matchingCount).toBe(3);
    expect(fullInv.metrics.missingCount).toBe(0);
    expect(fullInv.metrics.coveragePercentage).toBe(100);
  });

  it('5. Merges duplicate skillEvaluations cleanly inside parseAndNormalizeSkillGapEvaluation', () => {
    const rawJson = JSON.stringify({
      summary: 'Consolidated skill gap summary.',
      skillEvaluations: [
        {
          skillName: 'Database Management (SQL)',
          skillCategory: 'Database',
          importance: 'high',
          learningPriority: 'medium',
          whyRelevant: 'SQL schemas.',
          recommendedTopics: ['Indexes'],
          practicalExercise: 'Write SQL queries.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'DBMS',
          skillCategory: 'Database Systems',
          importance: 'critical',
          learningPriority: 'high',
          whyRelevant: 'Transaction isolation.',
          recommendedTopics: ['ACID Transactions', 'Indexes'],
          practicalExercise: 'Benchmark Postgres transactions.',
          estimatedDuration: '1 week',
        },
      ],
    });

    const outcome = parseAndNormalizeSkillGapEvaluation(rawJson);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.skillEvaluations).toHaveLength(1);
      expect(outcome.data.skillEvaluations[0].skillName).toBe('Database Management');
      expect(outcome.data.skillEvaluations[0].importance).toBe('Critical');
      expect(outcome.data.skillEvaluations[0].learningPriority).toBe('High');
      expect(outcome.data.skillEvaluations[0].recommendedTopics).toEqual([
        'Indexes',
        'ACID Transactions',
      ]);
    }
  });

  it('6. Emits identical deduplicated counts and coverage % in standalone Skill Gap PDF & Combined Career PDF', () => {
    const roadmap = createSyntheticRoadmapRecord(15);
    const resumeWithDupes = {
      ...SYNTHETIC_RESUME_RECORD,
      targetRole: 'Full Stack Developer',
      results: FULL_STACK_DUPLICATED_ANALYSIS,
    };

    const duplicatedEval: SkillGapEvaluationResult = {
      ...SYNTHETIC_SKILL_GAP_RECORD.evaluation,
      skillEvaluations: deduplicateAndMergeSkillEvaluations([
        ...SYNTHETIC_SKILL_GAP_RECORD.evaluation.skillEvaluations,
        {
          skillName: 'Backend Frameworks (Node.js)',
          skillCategory: 'Backend',
          importance: 'High',
          learningPriority: 'High',
          whyRelevant: 'REST API routing.',
          recommendedTopics: ['Middleware'],
          practicalExercise: 'Build API.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'Backend Framework',
          skillCategory: 'Backend',
          importance: 'High',
          learningPriority: 'Medium',
          whyRelevant: 'Server logic.',
          recommendedTopics: ['Auth'],
          practicalExercise: 'Secure routes.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'Database Management',
          skillCategory: 'Database',
          importance: 'High',
          learningPriority: 'High',
          whyRelevant: 'Relational modeling.',
          recommendedTopics: ['SQL Indexing'],
          practicalExercise: 'Tune queries.',
          estimatedDuration: '1 week',
        },
        {
          skillName: 'Docker',
          skillCategory: 'DevOps',
          importance: 'Moderate',
          learningPriority: 'Low',
          whyRelevant: 'Containers.',
          recommendedTopics: ['Images'],
          practicalExercise: 'Build image.',
          estimatedDuration: '3 days',
        },
        {
          skillName: 'CI/CD',
          skillCategory: 'DevOps',
          importance: 'High',
          learningPriority: 'Medium',
          whyRelevant: 'Pipelines.',
          recommendedTopics: ['Actions'],
          practicalExercise: 'Add test check.',
          estimatedDuration: '3 days',
        },
      ]),
    };

    // Simulate a legacy saved record with stale 15-row / 50% counts
    const staleMetricsGap = {
      ...SYNTHETIC_SKILL_GAP_RECORD,
      targetRole: 'Full Stack Developer',
      coverageMetrics: {
        matchingCount: 8,
        missingCount: 7,
        technicalCount: 9,
        softCount: 2,
        coveragePercentage: 31,
        roleRelevanceScore: 74,
        overallResumeScore: 76,
      },
      evaluation: duplicatedEval,
    };

    const reportReconciled = reconcileSkillGapForReport({
      metrics: staleMetricsGap.coverageMetrics,
      matchingSkills: resumeWithDupes.results.matchingSkills,
      missingSkills: resumeWithDupes.results.missingSkills,
      evaluation: duplicatedEval,
    });
    expect(reportReconciled.metrics.matchingCount).toBe(8);
    expect(reportReconciled.metrics.missingCount).toBe(5);
    expect(reportReconciled.metrics.coveragePercentage).toBe(62);

    const skillGapDoc = createSkillGapPdfDocument({
      studentName: 'Jordan Student',
      targetRole: 'Full Stack Developer',
      sourceFileName: resumeWithDupes.fileName,
      metrics: staleMetricsGap.coverageMetrics,
      matchingSkills: resumeWithDupes.results.matchingSkills,
      missingSkills: resumeWithDupes.results.missingSkills,
      evaluation: duplicatedEval,
    });
    const gapPdfRaw = extractPdfAsciiText(skillGapDoc);
    expect(gapPdfRaw).toContain('62%');
    expect(gapPdfRaw).toContain('8 / 13');
    expect(gapPdfRaw).toContain('8 matching / 5 missing');
    expect(gapPdfRaw).not.toContain('31%');

    const combinedDoc = createCombinedCareerReportPdfDocument({
      uid: SYNTHETIC_STUDENT_UID,
      studentName: 'Jordan Student',
      resumeRecord: resumeWithDupes,
      skillGapRecord: staleMetricsGap,
      roadmapRecord: { ...roadmap, targetRole: 'Full Stack Developer' },
      progressRecord: SYNTHETIC_PROGRESS_RECORD,
    });
    const combinedPdfRaw = extractPdfAsciiText(combinedDoc);
    expect(combinedPdfRaw).toContain('62%');
    expect(combinedPdfRaw).toContain('62% baseline coverage');
    expect(combinedPdfRaw).toContain('8 matched / 5 gaps');
    expect(combinedPdfRaw).not.toContain('31%');
  });

  it('7. Enforces owner-only private Firestore rules for skillGapAnalyses', () => {
    const rulesText = fs.readFileSync(
      path.resolve(process.cwd(), 'firestore.rules'),
      'utf8',
    );
    const startIdx = rulesText.indexOf('match /skillGapAnalyses/{analysisId}');
    expect(startIdx).toBeGreaterThan(-1);
    const section = rulesText.slice(startIdx, startIdx + 900);
    expect(section).toContain('allow get: if isValidId(uid) && isValidId(analysisId) && isVerifiedOwner(uid);');
    expect(section).toContain('resource.data.uid == request.auth.uid;');
    expect(section).toContain('isValidSkillGapAnalysis(incoming(), uid, analysisId)');
    expect(section).toContain("data.role == 'student'");
    expect(section).toContain('allow update: if false;');
    expect(section).toContain('allow delete: if isValidId(uid) && isValidId(analysisId) && isVerifiedOwner(uid);');
  });
});
