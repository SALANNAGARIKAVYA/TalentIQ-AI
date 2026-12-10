import {
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  ResumeAnalysisRecord,
  SkillGapAnalysisRecord,
} from '../types';

export interface CareerReportChainValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates that a Resume Analysis -> Skill Gap Analysis -> Learning Roadmap (+ optional Progress)
 * chain belongs to the same student UID and shares consistent source document IDs.
 */
export function validateCareerReportChain(params: {
  uid: string;
  resume: ResumeAnalysisRecord | null;
  skillGap: SkillGapAnalysisRecord | null;
  roadmap: LearningRoadmapRecord | null;
  progress?: LearningRoadmapProgressRecord | null;
}): CareerReportChainValidationResult {
  const errors: string[] = [];
  const trimmedUid = params.uid.trim();

  if (!trimmedUid) {
    errors.push('Authenticated student UID is required to generate a combined report.');
  }

  if (!params.resume) {
    errors.push('Select a saved AI Resume Analysis report.');
  }
  if (!params.skillGap) {
    errors.push('Select a saved Skill Gap Analysis report.');
  }
  if (!params.roadmap) {
    errors.push('Select a saved Personalized Learning Roadmap.');
  }

  if (params.resume && trimmedUid && params.resume.uid !== trimmedUid) {
    errors.push('Selected resume analysis does not belong to the signed-in student.');
  }

  if (params.skillGap && trimmedUid && params.skillGap.uid !== trimmedUid) {
    errors.push('Selected skill gap analysis does not belong to the signed-in student.');
  }

  if (params.roadmap && trimmedUid && params.roadmap.uid !== trimmedUid) {
    errors.push('Selected learning roadmap does not belong to the signed-in student.');
  }

  if (
    params.progress &&
    trimmedUid &&
    params.progress.uid &&
    params.progress.uid !== trimmedUid
  ) {
    errors.push('Learning progress record does not belong to the signed-in student.');
  }

  if (
    params.resume &&
    params.skillGap &&
    (!params.resume.analysisId ||
      params.skillGap.sourceResumeAnalysisId !== params.resume.analysisId)
  ) {
    errors.push(
      `Skill gap analysis ("${params.skillGap.targetRole}") was generated from a different resume report than "${params.resume.targetRole}" (${params.resume.fileName}). Select the matching skill gap report.`,
    );
  }

  if (
    params.skillGap &&
    params.roadmap &&
    (!params.skillGap.analysisId ||
      params.roadmap.sourceSkillGapAnalysisId !== params.skillGap.analysisId)
  ) {
    errors.push(
      `Learning roadmap ("${params.roadmap.targetRole} - ${params.roadmap.preferences.durationDays} Days") was generated from a different skill gap report. Select the matching roadmap.`,
    );
  }

  if (
    params.progress &&
    params.roadmap &&
    params.progress.roadmapId !== params.roadmap.roadmapId
  ) {
    errors.push('Learning progress record ID does not match the selected roadmap.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function validateProgressRecordLinkage(params: {
  uid?: string;
  roadmapId?: string;
  progress:
    | {
        uid?: string;
        roadmapId?: string;
      }
    | null
    | undefined;
}): CareerReportChainValidationResult {
  const errors: string[] = [];
  const trimmedUid = params.uid?.trim() ?? '';
  const trimmedRoadmapId = params.roadmapId?.trim() ?? '';

  if (params.progress) {
    if (trimmedUid && params.progress.uid && params.progress.uid !== trimmedUid) {
      errors.push('Learning progress record does not belong to the authenticated student.');
    }
    if (
      trimmedRoadmapId &&
      params.progress.roadmapId &&
      params.progress.roadmapId !== trimmedRoadmapId
    ) {
      errors.push(
        `Learning progress record ("${params.progress.roadmapId}") does not match selected roadmap ("${trimmedRoadmapId}").`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function findLatestValidCareerChain(params: {
  uid: string;
  resumes: ResumeAnalysisRecord[];
  skillGaps: SkillGapAnalysisRecord[];
  roadmaps: LearningRoadmapRecord[];
}): {
  resume: ResumeAnalysisRecord | null;
  skillGap: SkillGapAnalysisRecord | null;
  roadmap: LearningRoadmapRecord | null;
} {
  const { uid, resumes, skillGaps, roadmaps } = params;

  for (const roadmap of roadmaps) {
    if (roadmap.uid !== uid) continue;
    const matchedGap = skillGaps.find(
      (g) => g.uid === uid && g.analysisId === roadmap.sourceSkillGapAnalysisId,
    );
    if (!matchedGap) continue;
    const matchedResume = resumes.find(
      (r) => r.uid === uid && r.analysisId === matchedGap.sourceResumeAnalysisId,
    );
    if (matchedResume) {
      return {
        resume: matchedResume,
        skillGap: matchedGap,
        roadmap,
      };
    }
  }

  // Fallback to newest partial chain so the UI guides the student cleanly.
  const latestResume = resumes.find((r) => r.uid === uid) ?? null;
  if (!latestResume) {
    return { resume: null, skillGap: null, roadmap: null };
  }
  const latestGap =
    skillGaps.find(
      (g) => g.uid === uid && g.sourceResumeAnalysisId === latestResume.analysisId,
    ) ?? null;
  const latestRoadmap = latestGap
    ? roadmaps.find(
        (rm) => rm.uid === uid && rm.sourceSkillGapAnalysisId === latestGap.analysisId,
      ) ?? null
    : null;

  return {
    resume: latestResume,
    skillGap: latestGap,
    roadmap: latestRoadmap,
  };
}
