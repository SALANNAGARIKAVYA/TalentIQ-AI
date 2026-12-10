import { reload } from 'firebase/auth';
import { auth } from '../firebase';
import type {
  AiApplicationAssistantRequest,
  AiApplicationAssistantResponse,
  UniversalStudentProfileRecord,
} from '../types';

export interface DeterministicReadinessPreview {
  matchedSkills: string[];
  missingSkills: string[];
  readinessPercentage: number | null;
  eligibilityNotes: string[];
}

export function computeLocalDeterministicReadiness(input: {
  requiredSkills: readonly string[];
  graduationYears?: readonly number[];
  universalProfile?: UniversalStudentProfileRecord | null;
  resumeSkills?: readonly string[];
}): DeterministicReadinessPreview {
  const known = new Set<string>();
  for (const s of input.universalProfile?.technicalSkills ?? []) {
    known.add(s.trim().toLowerCase());
  }
  for (const s of input.resumeSkills ?? []) {
    known.add(s.trim().toLowerCase());
  }

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  for (const req of input.requiredSkills) {
    if (known.has(req.trim().toLowerCase())) {
      matchedSkills.push(req);
    } else {
      missingSkills.push(req);
    }
  }

  const readinessPercentage =
    input.requiredSkills.length > 0
      ? Math.round((matchedSkills.length / input.requiredSkills.length) * 100)
      : known.size > 0
        ? 70
        : null;

  const eligibilityNotes: string[] = [];
  if (
    input.graduationYears &&
    input.graduationYears.length > 0 &&
    input.universalProfile?.graduationYear &&
    !input.graduationYears.includes(input.universalProfile.graduationYear)
  ) {
    eligibilityNotes.push(
      `Your profile graduation year (${input.universalProfile.graduationYear}) differs from target batches (${input.graduationYears.join(', ')}).`,
    );
  }

  return {
    matchedSkills,
    missingSkills,
    readinessPercentage,
    eligibilityNotes,
  };
}

export const applicationAssistantService = {
  async generatePreparation(
    payload: AiApplicationAssistantRequest,
  ): Promise<AiApplicationAssistantResponse> {
    const currentUser = auth?.currentUser;
    if (!currentUser) {
      throw new Error('Sign in with a verified student account to use AI Application Assistant.');
    }

    if (typeof reload === 'function') {
      try {
        await reload(currentUser);
      } catch {
        // Fallback for unit/test environments
      }
    }

    const token = await currentUser.getIdToken(true);
    const res = await fetch('/api/ai/application-assistant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const raw = await res.text();
    let parsed: unknown = null;
    if (raw.trim()) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const errObj =
        parsed && typeof parsed === 'object'
          ? (parsed as Record<string, unknown>)
          : null;
      throw new Error(
        typeof errObj?.error === 'string'
          ? errObj.error
          : `AI Application Assistant failed (HTTP ${res.status}).`,
      );
    }

    return parsed as AiApplicationAssistantResponse;
  },
};
