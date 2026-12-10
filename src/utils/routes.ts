import { DashboardNavItem, NavItem } from '../types';

export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  MODULE_DETAIL: '/modules/:slug',
  modulePath: (slug: string) => `/modules/${slug}`,

  STUDENT_DASHBOARD: '/student/dashboard',
  STUDENT_RESUME_ANALYZER: '/student/resume-analyzer',
  STUDENT_SKILL_GAP: '/student/skill-gap',
  STUDENT_LEARNING_ROADMAP: '/student/learning-roadmap',
  STUDENT_REPORTS: '/student/reports',
  STUDENT_JOB_MATCHING: '/student/job-matching',
  STUDENT_JOB_DETAIL: '/student/job-matching/:jobId',
  studentJobDetailPath: (jobId: string) => `/student/job-matching/${jobId}`,
  STUDENT_EXTERNAL_JOB_DETAIL: '/student/external-jobs/:jobId',
  studentExternalJobDetailPath: (jobId: string) => `/student/external-jobs/${jobId}`,
  STUDENT_AI_JOB_MATCHING: '/student/ai-job-matching',
  STUDENT_MY_APPLICATIONS: '/student/my-applications',
  STUDENT_MOCK_INTERVIEW: '/student/mock-interview',
  STUDENT_CODING_PRACTICE: '/student/coding-practice',
  STUDENT_ASSESSMENTS: '/student/assessments',
  STUDENT_PLACEMENT_READINESS: '/student/placement-readiness',
  STUDENT_CAREER_ASSISTANT: '/student/career-assistant',
  STUDENT_PROFILE: '/student/profile',

  RECRUITER_DASHBOARD: '/recruiter/dashboard',
  RECRUITER_PROFILE: '/recruiter/profile',
  RECRUITER_JOBS: '/recruiter/jobs',
  RECRUITER_JOBS_CREATE: '/recruiter/jobs/create',
  RECRUITER_JOB_DETAIL: '/recruiter/jobs/:jobId',
  RECRUITER_JOB_EDIT: '/recruiter/jobs/:jobId/edit',
  recruiterJobDetailPath: (jobId: string) => `/recruiter/jobs/${jobId}`,
  recruiterJobEditPath: (jobId: string) => `/recruiter/jobs/${jobId}/edit`,
  RECRUITER_APPLICATIONS: '/recruiter/applications',
  RECRUITER_CANDIDATES: '/recruiter/candidates',
  RECRUITER_ANALYTICS: '/recruiter/analytics',
  RECRUITER_SETTINGS: '/recruiter/settings',
  RECRUITER_POST_JOB: '/recruiter/post-job',
  RECRUITER_MANAGE_JOBS: '/recruiter/manage-jobs',

  CAMPUS_PLACEMENTS: '/campus/placements',
  ADMIN_JOB_SOURCES: '/admin/job-sources',
  ADMIN_CODING_PROBLEMS: '/admin/coding-problems',
} as const;

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { label: 'Features', href: '/#features', sectionId: 'features' },
  { label: 'How It Works', href: '/#how-it-works', sectionId: 'how-it-works' },
  { label: 'Students', href: '/#students', sectionId: 'students' },
  { label: 'Recruiters', href: '/#recruiters', sectionId: 'recruiters' },
  { label: 'Sign In', href: ROUTES.LOGIN },
];

export const STUDENT_NAV_ITEMS: DashboardNavItem[] = [
  { label: 'Overview', path: ROUTES.STUDENT_DASHBOARD, iconName: 'layout-dashboard' },
  { label: 'Resume Analyzer', path: ROUTES.STUDENT_RESUME_ANALYZER, iconName: 'file-search' },
  { label: 'Skill Gap Analysis', path: ROUTES.STUDENT_SKILL_GAP, iconName: 'target' },
  { label: 'Learning Roadmap', path: ROUTES.STUDENT_LEARNING_ROADMAP, iconName: 'book-open' },
  { label: 'Reports', path: ROUTES.STUDENT_REPORTS, iconName: 'file-text' },
  { label: 'Job Matching', path: ROUTES.STUDENT_JOB_MATCHING, iconName: 'briefcase' },
  { label: 'AI Job Matching', path: ROUTES.STUDENT_AI_JOB_MATCHING, iconName: 'sparkles' },
  { label: 'My Applications', path: ROUTES.STUDENT_MY_APPLICATIONS, iconName: 'clipboard-list' },
  { label: 'Mock Interview', path: ROUTES.STUDENT_MOCK_INTERVIEW, iconName: 'mic' },
  { label: 'Coding Practice', path: ROUTES.STUDENT_CODING_PRACTICE, iconName: 'code-2' },
  { label: 'Placement Assessments', path: ROUTES.STUDENT_ASSESSMENTS, iconName: 'clipboard-check' },
  { label: 'Placement Readiness', path: ROUTES.STUDENT_PLACEMENT_READINESS, iconName: 'bar-chart-3' },
  { label: 'Career Assistant', path: ROUTES.STUDENT_CAREER_ASSISTANT, iconName: 'sparkles' },
  { label: 'My Profile', path: ROUTES.STUDENT_PROFILE, iconName: 'user' },
];

export const RECRUITER_NAV_ITEMS: DashboardNavItem[] = [
  { label: 'Overview', path: ROUTES.RECRUITER_DASHBOARD, iconName: 'layout-dashboard' },
  { label: 'Company Profile', path: ROUTES.RECRUITER_PROFILE, iconName: 'building' },
  { label: 'Jobs', path: ROUTES.RECRUITER_JOBS, iconName: 'briefcase' },
  { label: 'Create Job', path: ROUTES.RECRUITER_JOBS_CREATE, iconName: 'plus-circle' },
  { label: 'Applications', path: ROUTES.RECRUITER_APPLICATIONS, iconName: 'clipboard-list' },
  { label: 'Candidates', path: ROUTES.RECRUITER_CANDIDATES, iconName: 'users' },
  { label: 'Analytics', path: ROUTES.RECRUITER_ANALYTICS, iconName: 'bar-chart-3' },
  { label: 'Settings', path: ROUTES.RECRUITER_SETTINGS, iconName: 'settings' },
];
