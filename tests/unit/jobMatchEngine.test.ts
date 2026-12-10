import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  MATCH_ADVISORY_DISCLAIMER,
  MATCH_ALGORITHM_VERSION,
  MATCH_WEIGHTS,
  canonicalizeSkill,
  classifyCompatibilityBand,
  computeJobVersionHash,
  computeResumeVersionHash,
  deduplicateCanonicalSkills,
  evaluateDeterministicJobMatch,
  parseAndNormalizeAiMatchExplanation,
  type StudentMatchingPreferences,
} from '../../src/schemas/jobMatchSchema';
import {
  computeMatchRecordStatus,
  findReusableSavedMatch,
} from '../../src/services/jobMatchService';
import type {
  JobMatchAnalysisRecord,
  JobPostingRecord,
  ResumeAnalysisRecord,
} from '../../src/types';

function makeResume(
  overrides: Omit<Partial<ResumeAnalysisRecord>, 'results'> & {
    results?: Partial<ResumeAnalysisRecord['results']>;
  } = {},
): ResumeAnalysisRecord {
  const { results: resultsOverrides, ...rest } = overrides;
  return {
    analysisId: 'res_001',
    uid: 'student_001',
    fileName: 'Jordan_Resume.pdf',
    targetRole: 'Full Stack Developer',
    createdAt: Timestamp.fromMillis(1_735_689_600_000),
    results: {
      overallScore: 84,
      roleRelevanceScore: 86,
      resumeStructureScore: 82,
      projectExperienceScore: 80,
      technicalSkills: ['React', 'TypeScript', 'PostgreSQL', 'Node.js'],
      softSkills: ['Communication', 'Teamwork'],
      educationSummary: 'B.Tech in Computer Science (2026)',
      projectExperience: ['Built an analytics platform with Docker and Redis caching.'],
      workExperience: ['Software Engineering Intern (6 months)'],
      strengths: ['Strong frontend and database architecture'],
      weaknesses: ['Limited Kubernetes production deployments'],
      matchingSkills: ['React', 'TypeScript'],
      missingSkills: ['Kubernetes'],
      recommendations: [
        {
          priority: 'Medium',
          title: 'Add deployment metrics',
          detail: 'Quantify container deployment and latency results.',
        },
      ],
      rubricNote: 'Deterministic + rubric note.',
      ...resultsOverrides,
    },
    ...rest,
  };
}

function makeJob(overrides: Partial<JobPostingRecord> = {}): JobPostingRecord {
  const future = Timestamp.fromMillis(Date.now() + 14 * 86_400_000);
  const created = Timestamp.fromMillis(1_735_600_000_000);
  return {
    jobId: 'job_001',
    recruiterId: '',
    companyName: 'Northstar Systems Inc.',
    title: 'Full Stack Engineer',
    department: 'Product Engineering',
    category: 'Software Engineering',
    employmentType: 'Full-time',
    workplaceType: 'Remote',
    location: 'Bengaluru, India',
    vacancies: 2,
    education: "Bachelor's Degree",
    eligibleDegrees: ['B.Tech', 'Computer Science'],
    graduationYears: [2026],
    experienceMin: 0,
    experienceMax: 2,
    requiredSkills: ['ReactJS', 'TS', 'Postgres'],
    preferredSkills: ['Docker', 'Kubernetes'],
    softSkills: ['Communication', 'Team Collaboration'],
    certifications: [],
    salaryMin: 900000,
    salaryMax: 1300000,
    stipend: null,
    currency: 'INR',
    salaryFrequency: 'Yearly',
    salaryVisible: true,
    benefits: [],
    description: 'Build production React and TypeScript applications.',
    responsibilities: ['Build full stack features'],
    qualifications: ['React & TypeScript'],
    preferredQualifications: ['Docker experience'],
    selectionProcess: 'Coding + System Design',
    applicationDeadline: future,
    additionalInfo: '',
    status: 'published',
    effectiveStatus: 'published',
    createdAt: created,
    updatedAt: created,
    publishedAt: created,
    closedAt: null,
    ...overrides,
  };
}

describe('Stage 3.4 Deterministic AI Job Matching Engine', () => {
  it('enforces exact weighted sums (100 total) and compatibility band boundaries', () => {
    const totalWeight =
      MATCH_WEIGHTS.requiredSkills +
      MATCH_WEIGHTS.preferredSkills +
      MATCH_WEIGHTS.education +
      MATCH_WEIGHTS.experience +
      MATCH_WEIGHTS.softSkills +
      MATCH_WEIGHTS.workplaceLocation;

    expect(totalWeight).toBe(100);
    expect(classifyCompatibilityBand(100)).toBe('Very High Compatibility');
    expect(classifyCompatibilityBand(85)).toBe('Very High Compatibility');
    expect(classifyCompatibilityBand(84)).toBe('High Compatibility');
    expect(classifyCompatibilityBand(70)).toBe('High Compatibility');
    expect(classifyCompatibilityBand(69)).toBe('Moderate Compatibility');
    expect(classifyCompatibilityBand(50)).toBe('Moderate Compatibility');
    expect(classifyCompatibilityBand(49)).toBe('Low Compatibility');
    expect(classifyCompatibilityBand(0)).toBe('Low Compatibility');
  });

  it('canonicalizes controlled aliases, preserves domain boundaries, and deduplicates duplicates', () => {
    expect(canonicalizeSkill('ReactJS')).toBe('react');
    expect(canonicalizeSkill('TS')).toBe('typescript');
    expect(canonicalizeSkill('Postgres')).toBe('postgresql');
    expect(canonicalizeSkill('k8s')).toBe('kubernetes');

    // Domain boundaries: Java != JavaScript; PostgreSQL != MySQL; React != Angular
    expect(canonicalizeSkill('Java')).not.toBe(canonicalizeSkill('JavaScript'));
    expect(canonicalizeSkill('PostgreSQL')).not.toBe(canonicalizeSkill('MySQL'));
    expect(canonicalizeSkill('React')).not.toBe(canonicalizeSkill('Angular'));

    const deduped = deduplicateCanonicalSkills([
      'React',
      'ReactJS',
      'react.js',
      'TypeScript',
      'TS',
      '<script>alert(1)</script>',
    ]);
    expect(deduped).toHaveLength(2);
    expect(deduped.map((d) => d.canonical)).toEqual(['react', 'typescript']);
  });

  it('produces reproducible high score without penalizing absent optional preferences', () => {
    const resume = makeResume();
    const job = makeJob();

    const first = evaluateDeterministicJobMatch(resume, job);
    const second = evaluateDeterministicJobMatch(resume, job);

    expect(first).toEqual(second);
    expect(first.algorithmVersion).toBe(MATCH_ALGORITHM_VERSION);
    expect(first.matchedRequiredSkills).toEqual(['ReactJS', 'TS', 'Postgres']);
    expect(first.missingRequiredSkills).toEqual([]);
    // Docker matched from projectExperience corpus, Kubernetes missing
    expect(first.matchedPreferredSkills).toEqual(['Docker']);
    expect(first.missingPreferredSkills).toEqual(['Kubernetes']);
    expect(first.matchedSoftSkills).toEqual(['Communication', 'Team Collaboration']);
    expect(first.meetsMandatoryRequirements).toBe(true);
    expect(first.eligibilityConcerns).toEqual([]);
    expect(first.overallScore).toBeGreaterThanOrEqual(85);
    expect(first.compatibilityBand).toBe('Very High Compatibility');

    const workplaceCriterion = first.criteria.find((c) => c.key === 'workplaceLocation');
    expect(workplaceCriterion?.status).toBe('missing_evidence');
    expect(first.evidenceCoverage).toBe(95);
  });

  it('never confuses "java" in "javascript" via word-boundary matching and avoids 100 on empty resumes', () => {
    const emptyResume = makeResume({
      results: {
        technicalSkills: [],
        matchingSkills: [],
        softSkills: [],
        educationSummary: 'Not specified',
        projectExperience: [],
        workExperience: [],
      },
    });
    const javaJob = makeJob({
      requiredSkills: ['Java', 'Spring Boot'],
      preferredSkills: [],
      softSkills: ['Communication'],
      education: "Bachelor's Degree",
      eligibleDegrees: ['B.Tech'],
      graduationYears: [2026],
      experienceMin: 2,
      experienceMax: 4,
    });

    const emptyResult = evaluateDeterministicJobMatch(emptyResume, javaJob);
    expect(emptyResult.overallScore).toBe(0);
    expect(emptyResult.compatibilityBand).toBe('Low Compatibility');
    expect(emptyResult.meetsMandatoryRequirements).toBe(false);
    expect(emptyResult.evidenceCoverage).toBe(0);

    const jsOnlyResume = makeResume({
      results: {
        technicalSkills: ['JavaScript', 'React'],
        matchingSkills: ['JavaScript'],
        projectExperience: ['Built a JavaScript analytics dashboard.'],
      },
    });
    const jsAgainstJava = evaluateDeterministicJobMatch(jsOnlyResume, javaJob);
    expect(jsAgainstJava.matchedRequiredSkills).toEqual([]);
    expect(jsAgainstJava.missingRequiredSkills).toEqual(['Java', 'Spring Boot']);
  });

  it('flags mandatory eligibility concerns independently of technical skill score', () => {
    const resume = makeResume({
      results: {
        technicalSkills: ['React', 'TypeScript', 'PostgreSQL'],
        matchingSkills: ['React', 'TypeScript', 'PostgreSQL'],
        educationSummary: 'High School / Diploma (2023)',
        workExperience: [],
      },
    });
    const seniorJob = makeJob({
      preferredSkills: [],
      softSkills: [],
      education: "Master's Degree",
      eligibleDegrees: ['M.Tech'],
      graduationYears: [2026],
      experienceMin: 3,
      experienceMax: 5,
    });

    const prefs: StudentMatchingPreferences = {
      preferredLocations: ['Bengaluru'],
      preferredWorkplaceTypes: ['Remote'],
      preferredEmploymentTypes: ['Full-time'],
      yearsOfExperience: 1,
      graduationYear: 2023,
      highestEducation: 'High School / Diploma',
    };

    const result = evaluateDeterministicJobMatch(resume, seniorJob, prefs);
    expect(result.matchedRequiredSkills).toHaveLength(3);
    expect(result.meetsMandatoryRequirements).toBe(false);
    expect(result.eligibilityConcerns.length).toBeGreaterThanOrEqual(3);
    expect(result.eligibilityConcerns.some((c) => c.includes("Master's Degree"))).toBe(true);
    expect(result.eligibilityConcerns.some((c) => c.includes('2023'))).toBe(true);
    expect(result.eligibilityConcerns.some((c) => c.includes('3 yrs experience'))).toBe(true);
  });

  it('normalizes Gemini explanation while keeping deterministic skill lists & disclaimer immutable', () => {
    const resume = makeResume();
    const job = makeJob();
    const det = evaluateDeterministicJobMatch(resume, job);

    const req = {
      jobId: job.jobId,
      sourceResumeAnalysisId: resume.analysisId,
      algorithmVersion: det.algorithmVersion,
      resumeVersion: det.resumeVersion,
      jobVersion: det.jobVersion,
      jobTitle: job.title,
      companyName: job.companyName,
      employmentType: job.employmentType,
      workplaceType: job.workplaceType,
      location: job.location,
      educationRequirement: job.education,
      experienceMin: job.experienceMin,
      experienceMax: job.experienceMax,
      jobDescriptionSnippet: job.description,
      targetRole: resume.targetRole,
      educationSummary: resume.results.educationSummary,
      projectExperience: resume.results.projectExperience,
      workExperience: resume.results.workExperience,
      deterministicScore: {
        overallScore: det.overallScore,
        compatibilityBand: det.compatibilityBand,
        evidenceCoverage: det.evidenceCoverage,
        meetsMandatoryRequirements: det.meetsMandatoryRequirements,
        eligibilityConcerns: det.eligibilityConcerns,
        matchedRequiredSkills: det.matchedRequiredSkills,
        missingRequiredSkills: det.missingRequiredSkills,
        matchedPreferredSkills: det.matchedPreferredSkills,
        missingPreferredSkills: det.missingPreferredSkills,
        matchedSoftSkills: det.matchedSoftSkills,
        missingSoftSkills: det.missingSoftSkills,
        criteria: det.criteria,
      },
    };

    const parsed = parseAndNormalizeAiMatchExplanation(
      JSON.stringify({
        overallSummary: 'Strong frontend and SQL foundation aligned with the team.',
        advisoryDisclaimer: 'Attempted override disclaimer',
        recommendationReasons: ['React and TypeScript skills match core requirements.'],
        evidencedMatchingSkills: ['FabricatedSkillShouldBeIgnored'],
        missingOrUnverifiedSkills: ['AnotherFabricatedSkill'],
        eligibilityConcerns: [],
        relevantProjectExperience: ['Analytics dashboard with Docker and Redis.'],
        suggestedResumeImprovements: ['Quantify API latency improvements.'],
        recommendedLearningPriorities: ['Kubernetes'],
        practicalPreparationActivities: ['Deploy a multi-service Docker demo to Kubernetes.'],
      }),
      req,
    );

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.advisoryDisclaimer).toBe(MATCH_ADVISORY_DISCLAIMER);
      expect(parsed.data.evidencedMatchingSkills).not.toContain(
        'FabricatedSkillShouldBeIgnored',
      );
      expect(parsed.data.missingOrUnverifiedSkills).toEqual(['Kubernetes']);
    }
  });

  it('computes stable hashes, prevents duplicates, and detects outdated/closed/deleted match records', () => {
    const resume = makeResume();
    const job = makeJob();
    const det = evaluateDeterministicJobMatch(resume, job);

    expect(computeResumeVersionHash(resume)).toBe(det.resumeVersion);
    expect(computeJobVersionHash(job)).toBe(det.jobVersion);

    const savedRecord: JobMatchAnalysisRecord = {
      analysisId: 'match_001',
      uid: 'student_001',
      jobId: job.jobId,
      jobTitle: job.title,
      companyName: job.companyName,
      employmentType: job.employmentType,
      workplaceType: job.workplaceType,
      location: job.location,
      jobStatusAtAnalysis: 'published',
      applicationDeadline: job.applicationDeadline,
      sourceResumeAnalysisId: resume.analysisId,
      sourceResumeFileName: resume.fileName,
      targetRole: resume.targetRole,
      algorithmVersion: det.algorithmVersion,
      resumeVersion: det.resumeVersion,
      jobVersion: det.jobVersion,
      compatibilityScore: det.overallScore,
      compatibilityBand: det.compatibilityBand,
      evidenceCoverage: det.evidenceCoverage,
      meetsMandatoryRequirements: det.meetsMandatoryRequirements,
      scoreBreakdown: {
        overallScore: det.overallScore,
        compatibilityBand: det.compatibilityBand,
        evidenceCoverage: det.evidenceCoverage,
        meetsMandatoryRequirements: det.meetsMandatoryRequirements,
        eligibilityConcerns: det.eligibilityConcerns,
        matchedRequiredSkills: det.matchedRequiredSkills,
        missingRequiredSkills: det.missingRequiredSkills,
        matchedPreferredSkills: det.matchedPreferredSkills,
        missingPreferredSkills: det.missingPreferredSkills,
        matchedSoftSkills: det.matchedSoftSkills,
        missingSoftSkills: det.missingSoftSkills,
        criteria: det.criteria,
      },
      aiExplanation: {
        overallSummary: 'Strong match with clear React and SQL evidence.',
        advisoryDisclaimer: MATCH_ADVISORY_DISCLAIMER,
        recommendationReasons: ['Matched all required skills.'],
        evidencedMatchingSkills: det.matchedRequiredSkills,
        missingOrUnverifiedSkills: det.missingPreferredSkills,
        eligibilityConcerns: [],
        relevantProjectExperience: resume.results.projectExperience,
        suggestedResumeImprovements: ['Add metrics'],
        recommendedLearningPriorities: ['Kubernetes'],
        practicalPreparationActivities: ['Practice Kubernetes manifests'],
      },
      createdAt: Timestamp.now(),
    };

    expect(
      findReusableSavedMatch([savedRecord], {
        jobId: job.jobId,
        sourceResumeAnalysisId: resume.analysisId,
        jobVersion: det.jobVersion,
        resumeVersion: det.resumeVersion,
        algorithmVersion: det.algorithmVersion,
      })?.analysisId,
    ).toBe('match_001');

    expect(computeMatchRecordStatus(savedRecord, [job], [resume])).toBe('current');

    const updatedJob = makeJob({ requiredSkills: ['React', 'TypeScript', 'Go'] });
    expect(computeMatchRecordStatus(savedRecord, [updatedJob], [resume])).toBe('outdated');

    const closedJob = makeJob({ status: 'closed', effectiveStatus: 'closed' });
    expect(computeMatchRecordStatus(savedRecord, [closedJob], [resume])).toBe(
      'job_closed_or_expired',
    );

    expect(computeMatchRecordStatus(savedRecord, [job], [])).toBe('resume_deleted');
  });
});
