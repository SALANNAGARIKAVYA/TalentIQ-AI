import { describe, expect, it } from 'vitest';
import {
  validateCompanyName,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateInstitution,
  validatePassword,
} from '../../src/utils/validation';

describe('Authentication & Registration Input Validation', () => {
  it('accepts valid academic and corporate email formats', () => {
    expect(validateEmail('student.name@university.edu')).toBeNull();
    expect(validateEmail('recruiter+hiring@example-corp.co.uk')).toBeNull();
  });

  it('rejects empty, malformed, and overly long emails', () => {
    expect(validateEmail('')).toBe('Email address is required.');
    expect(validateEmail('not-an-email')).toBe('Enter a valid email address.');
    expect(validateEmail('user@domain')).toBe('Enter a valid email address.');
    expect(validateEmail(`${'a'.repeat(245)}@example.com`)).toBe(
      'Email address must be 254 characters or fewer.',
    );
  });

  it('enforces strong registration password rules (min 8 chars, letters + numbers)', () => {
    expect(validatePassword('short1', true)).toBe('Password must be at least 8 characters.');
    expect(validatePassword('onlyletters', true)).toBe(
      'Password must include at least one letter and one number.',
    );
    expect(validatePassword('12345678', true)).toBe(
      'Password must include at least one letter and one number.',
    );
    expect(validatePassword('a'.repeat(129) + '1', true)).toBe(
      'Password must be 128 characters or fewer.',
    );
    expect(validatePassword('TalentIQ2026', true)).toBeNull();
  });

  it('requires non-empty password on login without applying registration complexity error', () => {
    expect(validatePassword('', false)).toBe('Password is required.');
    expect(validatePassword('legacyPass', false)).toBeNull();
  });

  it('validates student and recruiter profile fields accurately', () => {
    expect(validateFullName('A')).toBe('Enter at least 2 characters for your name.');
    expect(validateFullName('Jordan Student')).toBeNull();

    expect(validateInstitution('')).toBe('University or institution name is required.');
    expect(validateInstitution('MIT')).toBeNull();

    expect(validateCompanyName('X')).toBe('Enter at least 2 characters for your company name.');
    expect(validateCompanyName('Northstar Systems')).toBeNull();

    expect(validateConfirmPassword('Secret123', 'Mismatch1')).toBe('Passwords do not match.');
    expect(validateConfirmPassword('Secret123', 'Secret123')).toBeNull();
  });
});
