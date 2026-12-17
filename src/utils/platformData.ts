import { AudienceTrack, PlatformModule, WorkflowStep } from '../types';
import { ROUTES } from './routes';

export const PLATFORM_MODULES: PlatformModule[] = [
  {
    id: 'module-01',
    number: '01',
    slug: 'user-management',
    title: 'User Management & Dashboard',
    shortTitle: 'User Management & Dashboard',
    summary:
      'Role-aware workspaces for candidates and hiring teams, unifying Firebase authentication, email verification, Cloud Firestore profiles, and protected dashboards.',
    availability: 'active',
    availabilityLabel: 'Available Now',
    targetAudience: 'Students & Recruiters',
    iconName: 'layout-dashboard',
    capabilities: [
      'Separate Student and Recruiter registration with email verification',
      'Cloud Firestore profile management for students and recruiting teams',
      'Protected role-based dashboards with persistent sessions and password reset',
    ],
    architectureNotes: [
      'Firebase Authentication with email verification and password reset',
      'Cloud Firestore users collection keyed by Firebase Auth UID',
      'Role-enforced protected routing preventing cross-role access',
    ],
  },
  {
    id: 'module-02',
    number: '02',
    slug: 'resume-analyzer',
    title: 'AI Resume Analyzer & Skill Gap Analysis',
    shortTitle: 'Resume & Skill Gap Analysis',
    summary:
      'Structured resume parsing against target role requirements to surface verified competencies, missing qualifications, and actionable upskilling paths.',
    availability: 'active',
    availabilityLabel: 'Available Now',
    targetAudience: 'Students & Candidates',
    iconName: 'file-search',
    capabilities: [
      'Structured document parsing for academic and industry resumes',
      'Skill inventory comparison against target job specifications',
      'Prioritized skill-gap breakdown and learning focus recommendations',
    ],
    architectureNotes: [
      'Server-side AI inference boundary planned via backend proxy routes',
      'No client-side API keys or unverified scoring heuristics',
      'Typed document submission and structured analysis response contracts',
    ],
  },
  {
    id: 'module-03',
    number: '03',
    slug: 'job-matching',
    title: 'Intelligent Job Matching & Recruitment',
    shortTitle: 'Job Matching & Recruitment',
    summary:
      'Recruiter job posting, company management, and the live Student Job Portal for discovering, filtering, saving, AI-scoring, and applying to internal and external opportunities.',
    availability: 'active',
    availabilityLabel: 'Available Now',
    targetAudience: 'Recruiters & Candidates',
    iconName: 'briefcase',
    capabilities: [
      'Recruiter workspace, company profile, job lifecycle, candidate alignment, and funnel analytics',
      'Live Student Job Portal with search, skill/location/experience/salary filters, and external job aggregation',
      'Explainable AI job compatibility scoring, Easy Apply submissions, and live application stage tracking',
    ],
    architectureNotes: [
      'Firestore-backed jobs, externalJobs, applications, and savedJobs collections with strict role rules',
      'Public job listings isolated from private recruiter profiles and undisclosed compensation',
      'Authenticated server APIs for Easy Apply submissions, resume downloads, and notification delivery',
    ],
  },
  {
    id: 'module-04',
    number: '04',
    slug: 'mock-interview',
    title: 'AI Mock Interview & Career Intelligence',
    shortTitle: 'Mock Interview & Readiness',
    summary:
      'Live Stage 4.1 AI Mock Interview Studio, Stage 4.4 Aptitude & Placement Assessment Platform, and Stage 4.5 Placement Readiness & Career Intelligence Dashboard unifying cross-module diagnostics.',
    availability: 'active',
    availabilityLabel: 'Available Now (Stages 4.1, 4.4 & 4.5)',
    targetAudience: 'Students & Candidates',
    iconName: 'mic',
    capabilities: [
      'Role-tailored Technical, HR, Aptitude, Coding, Resume-Based, and Company-Oriented interviews',
      'Practice & timed Examination assessments with Data Interpretation charts, deterministic scoring, and step-by-step solutions',
      'Unified 7-dimension Placement Readiness scoring, Gemini Career Intelligence briefs, snapshots, and PDF exports',
    ],
    architectureNotes: [
      'Firestore persistence under users/{uid}/mockInterviews, assessmentSessions, assessmentReports, and placementReadinessSnapshots',
      'AES-256-GCM sealed answer keys for examination integrity and deterministic cross-module analytics',
      'Strict privacy and user-controlled session history design',
    ],
  },
];

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    number: '01',
    title: 'Establish Your Role Profile',
    description:
      'Students outline target roles, academic background, and skills; recruiters define team openings and technical expectations.',
    moduleReference: 'Module 01 · User Management',
  },
  {
    number: '02',
    title: 'Map Competencies & Gaps',
    description:
      'Structured resume analysis identifies demonstrated strengths and highlights specific skills needed for target roles.',
    moduleReference: 'Module 02 · Resume Analyzer',
  },
  {
    number: '03',
    title: 'Align Talent with Opportunities',
    description:
      'Intelligent matching connects prepared candidates with relevant roles and equips recruiters with clear fit context.',
    moduleReference: 'Module 03 · Job Matching',
  },
  {
    number: '04',
    title: 'Practice & Refine Readiness',
    description:
      'Interactive mock interviews and career guidance help candidates communicate experience effectively before live interviews.',
    moduleReference: 'Module 04 · Mock Interview',
  },
];

export const AUDIENCE_TRACKS: AudienceTrack[] = [
  {
    id: 'student',
    title: 'Built for Students & Job Seekers',
    kicker: 'Students & Candidates',
    description:
      'Move from uncertain job applications to focused preparation. TalentIQ AI organizes resume feedback, skill development priorities, and interview readiness in a single career workspace.',
    imageSrc: '/src/assets/images/student_career_studio_1796136071613.jpg',
    imageAlt: 'University graduate reviewing technical notes and career portfolio at a clean desk',
    ctaLabel: 'Create Student Account',
    ctaRoute: `${ROUTES.REGISTER}?role=student`,
    benefits: [
      {
        heading: 'Clear Skill Gap Visibility',
        detail: 'See exactly which technical and domain competencies target roles expect before submitting applications.',
      },
      {
        heading: 'Relevant Role Discovery',
        detail: 'Focus effort on positions aligned with your verified background and career trajectory.',
      },
      {
        heading: 'Structured Interview Preparation',
        detail: 'Rehearse role-specific questions with organized feedback on depth and communication clarity.',
      },
    ],
  },
  {
    id: 'recruiter',
    title: 'Designed for Recruiters & Talent Teams',
    kicker: 'Recruiters & Employers',
    description:
      'Evaluate applicants with consistent, structured signals rather than keyword guesswork. TalentIQ AI helps hiring teams define clear role criteria and review qualified candidates faster.',
    imageSrc: '/src/assets/images/recruiter_team_briefing_1796136071468.jpg',
    imageAlt: 'Hiring managers reviewing candidate criteria in a bright conference room',
    ctaLabel: 'Create Recruiter Account',
    ctaRoute: `${ROUTES.REGISTER}?role=recruiter`,
    benefits: [
      {
        heading: 'Structured Role Calibration',
        detail: 'Define must-have competencies and domain context cleanly across engineering and business roles.',
      },
      {
        heading: 'Explainable Candidate Shortlists',
        detail: 'Review transparent alignment breakdowns instead of sifting through unformatted resume stacks.',
      },
      {
        heading: 'Unified Hiring Pipeline',
        detail: 'Coordinate candidate evaluations and role status within a clean, auditable workspace.',
      },
    ],
  },
];
