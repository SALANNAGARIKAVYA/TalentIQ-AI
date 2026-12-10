import { expect, test } from '@playwright/test';

test.describe('TalentIQ AI End-to-End Smoke & Auth Navigation', () => {
  test('renders landing page and navigates cleanly to Sign In and Register pages', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/TalentIQ AI/i);
    await expect(page.getByRole('link', { name: /Sign In/i }).first()).toBeVisible();

    await page.getByRole('link', { name: /Sign In/i }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /Sign in to TalentIQ AI/i })).toBeVisible();
  });

  test('redirects unauthenticated browser access on protected student and recruiter routes to /login', async ({
    page,
  }) => {
    await page.goto('/student/resume-analyzer');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/student/skill-gap');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/student/job-matching');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/student/job-matching/synthetic-job-1');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/recruiter/dashboard');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/recruiter/jobs');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/recruiter/jobs/create');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/recruiter/jobs/synthetic-job-1');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/recruiter/jobs/synthetic-job-1/edit');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('validates RegisterPage student/recruiter toggle, email, and weak password feedback', async ({
    page,
  }) => {
    await page.goto('/register');
    await expect(
      page.getByRole('heading', { name: /Create your TalentIQ AI account/i }),
    ).toBeVisible();

    await page.getByRole('button', { name: /Recruiter \/ Team/i }).click();
    await expect(page.getByLabel(/Company Name/i)).toBeVisible();

    await page.getByRole('button', { name: /Student \/ Candidate/i }).click();
    await expect(page.getByLabel(/University or Institution/i)).toBeVisible();

    await page.getByLabel(/Full Name/i).fill('Jordan E2E');
    await page.getByLabel(/Email Address/i).fill('invalid-email');
    await page.getByLabel(/University or Institution/i).fill('Synthetic University');
    await page.getByLabel(/^Password$/i).fill('weak');
    await page.getByLabel(/Confirm Password/i).fill('mismatch');
    await page.getByRole('button', { name: /Create Account/i }).click();

    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Password must be at least 8 characters.')).toBeVisible();
    await expect(page.getByText('Passwords do not match.')).toBeVisible();
  });

  test('toggles Forgot Password form on LoginPage cleanly', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Forgot password\?/i }).click();
    await expect(page.getByLabel(/Registered Email Address/i)).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Send Password Reset Email/i }),
    ).toBeVisible();
  });

  test('preselects Recruiter role via /register?role=recruiter and reflects Available Now status on Module 03', async ({
    page,
  }) => {
    await page.goto('/register?role=recruiter');
    await expect(page.getByLabel(/Company Name/i)).toBeVisible();
    await expect(page.getByLabel(/Work Email Address/i)).toBeVisible();

    await page.getByLabel(/Full Name/i).fill('Taylor Recruiter');
    await page.getByLabel(/Work Email Address/i).fill('taylor@northstar.example.com');
    await page.getByLabel(/^Password$/i).fill('Password123');
    await page.getByLabel(/Confirm Password/i).fill('Password123');
    await page.getByRole('button', { name: /Create Account/i }).click();

    await expect(
      page.getByText(/Company name is required\./i),
    ).toBeVisible();

    await page.goto('/modules/job-matching');
    await expect(page.getByText(/Module Status: Available Now/i)).toBeVisible();
  });
});
