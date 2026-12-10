export interface RedactedResumeResult {
  sanitizedText: string;
  redactedEmails: number;
  redactedPhones: number;
  redactedContactLines: number;
}

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Matches international and domestic phone formats (at least 10 digits total) while avoiding 4-digit year ranges like 2022 - 2026.
const PHONE_REGEX =
  /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{3,4}\b/g;

const CONTACT_LINE_REGEX =
  /^(\s*(?:address|home address|mailing address|street|city\/state|phone|mobile|cell|telephone|tel|whatsapp|skype|dob|date of birth|gender|marital status|nationality)\s*[:|-]\s*)(.+)$/gim;

function isLikelyPhoneNumber(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return false;
  }
  // Avoid matching year ranges like 2021-2025 (8 digits) or date sequences like 20240101 unless formatted as phone
  if (/^(19|20)\d{2}[\s.-]*(19|20)\d{2}$/.test(candidate.trim())) {
    return false;
  }
  return true;
}

export function sanitizeResumeTextForAnalysis(rawText: string): RedactedResumeResult {
  let redactedEmails = 0;
  let redactedPhones = 0;
  let redactedContactLines = 0;

  let text = rawText.replace(EMAIL_REGEX, () => {
    redactedEmails += 1;
    return '[EMAIL_REDACTED]';
  });

  text = text.replace(CONTACT_LINE_REGEX, (_match, prefix: string) => {
    redactedContactLines += 1;
    return `${prefix}[CONTACT_REDACTED]`;
  });

  text = text.replace(PHONE_REGEX, (match) => {
    if (!isLikelyPhoneNumber(match)) {
      return match;
    }
    redactedPhones += 1;
    return '[PHONE_REDACTED]';
  });

  return {
    sanitizedText: text.trim(),
    redactedEmails,
    redactedPhones,
    redactedContactLines,
  };
}
