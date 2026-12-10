import { describe, expect, it } from 'vitest';
import { sanitizeResumeTextForAnalysis } from '../../src/utils/resumePrivacy';
import { PII_HEAVY_RESUME_TEXT } from '../fixtures/syntheticResumeFixtures';

describe('Resume PII Redaction Utility', () => {
  it('redacts email addresses, phone numbers, and personal contact header lines', () => {
    const result = sanitizeResumeTextForAnalysis(PII_HEAVY_RESUME_TEXT);

    expect(result.redactedEmails).toBe(2);
    expect(result.redactedContactLines).toBeGreaterThanOrEqual(3);
    expect(result.redactedPhones).toBeGreaterThanOrEqual(1);
    expect(result.sanitizedText).not.toContain('alex.candidate@example.com');
    expect(result.sanitizedText).not.toContain('backup.alex@mail.test');
    expect(result.sanitizedText).not.toContain('555) 234-5678');
    expect(result.sanitizedText).not.toContain('742 Evergreen Terrace');
    expect(result.sanitizedText).toContain('[EMAIL_REDACTED]');
    expect(result.sanitizedText).toContain('[CONTACT_REDACTED]');
  });

  it('preserves academic and employment year ranges without false-positive phone redaction', () => {
    const result = sanitizeResumeTextForAnalysis(PII_HEAVY_RESUME_TEXT);

    expect(result.sanitizedText).toContain('2021 - 2025');
    expect(result.sanitizedText).toContain('2022-2026');
    expect(result.sanitizedText).toContain('2021 - 2024');
  });
});
