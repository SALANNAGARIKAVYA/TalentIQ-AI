const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  if (trimmed.length > 254) {
    return 'Email address must be 254 characters or fewer.';
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validatePassword(password: string, isRegistration = false): string | null {
  if (!password) {
    return 'Password is required.';
  }
  if (isRegistration) {
    if (password.length < 8) {
      return 'Password must be at least 8 characters.';
    }
    if (password.length > 128) {
      return 'Password must be 128 characters or fewer.';
    }
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must include at least one letter and one number.';
    }
  }
  return null;
}

export function validateFullName(fullName: string): string | null {
  const trimmed = fullName.trim();
  if (!trimmed) {
    return 'Full name is required.';
  }
  if (trimmed.length < 2) {
    return 'Enter at least 2 characters for your name.';
  }
  if (trimmed.length > 100) {
    return 'Full name must be 100 characters or fewer.';
  }
  return null;
}

export function validateInstitution(institution: string): string | null {
  const trimmed = institution.trim();
  if (!trimmed) {
    return 'University or institution name is required.';
  }
  if (trimmed.length < 2) {
    return 'Enter at least 2 characters for your university or institution.';
  }
  if (trimmed.length > 140) {
    return 'Institution name must be 140 characters or fewer.';
  }
  return null;
}

export function validateCompanyName(companyName: string): string | null {
  const trimmed = companyName.trim();
  if (!trimmed) {
    return 'Company name is required.';
  }
  if (trimmed.length < 2) {
    return 'Enter at least 2 characters for your company name.';
  }
  if (trimmed.length > 140) {
    return 'Company name must be 140 characters or fewer.';
  }
  return null;
}

export function validateConfirmPassword(password: string, confirmPassword: string): string | null {
  if (!confirmPassword) {
    return 'Confirm your password.';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}
