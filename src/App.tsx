import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AdminRoute, CoordinatorRoute, ProtectedRoute } from './components/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ModulePreviewPage } from './pages/ModulePreviewPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { StudentOverviewPage } from './pages/dashboard/StudentOverviewPage';
import { RecruiterOverviewPage } from './pages/dashboard/RecruiterOverviewPage';
import { ProfilePage } from './pages/dashboard/ProfilePage';
import { ModulePlaceholderPage } from './pages/dashboard/ModulePlaceholderPage';
import { ResumeAnalyzerPage } from './pages/student/ResumeAnalyzerPage';
import { SkillGapPage } from './pages/student/SkillGapPage';
import { LearningRoadmapPage } from './pages/student/LearningRoadmapPage';
import { ReportsPage } from './pages/student/ReportsPage';
import { StudentJobMatchingPage } from './pages/student/StudentJobMatchingPage';
import { StudentJobDetailPage } from './pages/student/StudentJobDetailPage';
import { StudentExternalJobDetailPage } from './pages/student/StudentExternalJobDetailPage';
import { StudentAiJobMatchingPage } from './pages/student/StudentAiJobMatchingPage';
import { StudentMyApplicationsPage } from './pages/student/StudentMyApplicationsPage';
import { MockInterviewPage } from './pages/student/MockInterviewPage';
import { AssessmentsPage } from './pages/student/AssessmentsPage';
import { CodingPracticePage } from './pages/student/CodingPracticePage';
import { PlacementReadinessPage } from './pages/student/PlacementReadinessPage';
import { CareerAssistantPage } from './pages/student/CareerAssistantPage';
import { RecruiterCompanyProfilePage } from './pages/recruiter/RecruiterCompanyProfilePage';
import { RecruiterJobsPage } from './pages/recruiter/RecruiterJobsPage';
import { RecruiterJobFormPage } from './pages/recruiter/RecruiterJobFormPage';
import { RecruiterJobDetailPage } from './pages/recruiter/RecruiterJobDetailPage';
import { RecruiterApplicationsPage } from './pages/recruiter/RecruiterApplicationsPage';
import { CampusPlacementsPage } from './pages/campus/CampusPlacementsPage';
import { AdminJobSourcesPage } from './pages/admin/AdminJobSourcesPage';
import { AdminCodingManagementPage } from './pages/admin/AdminCodingManagementPage';
import { ROUTES } from './utils/routes';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Marketing & Module Routes */}
          <Route path={ROUTES.HOME} element={<LandingPage />} />
          <Route path={ROUTES.LOGIN} element={<LoginPage />} />
          <Route path={ROUTES.REGISTER} element={<RegisterPage />} />
          <Route path={ROUTES.MODULE_DETAIL} element={<ModulePreviewPage />} />

          {/* Protected Student Routes */}
          <Route element={<ProtectedRoute allowedRole="student" />}>
            <Route path={ROUTES.STUDENT_DASHBOARD} element={<StudentOverviewPage />} />
            <Route
              path={ROUTES.STUDENT_RESUME_ANALYZER}
              element={<ResumeAnalyzerPage />}
            />
            <Route path={ROUTES.STUDENT_SKILL_GAP} element={<SkillGapPage />} />
            <Route
              path={ROUTES.STUDENT_LEARNING_ROADMAP}
              element={<LearningRoadmapPage />}
            />
            <Route path={ROUTES.STUDENT_REPORTS} element={<ReportsPage />} />
            <Route
              path={ROUTES.STUDENT_JOB_MATCHING}
              element={<StudentJobMatchingPage />}
            />
            <Route
              path={ROUTES.STUDENT_JOB_DETAIL}
              element={<StudentJobDetailPage />}
            />
            <Route
              path={ROUTES.STUDENT_EXTERNAL_JOB_DETAIL}
              element={<StudentExternalJobDetailPage />}
            />
            <Route
              path={ROUTES.STUDENT_AI_JOB_MATCHING}
              element={<StudentAiJobMatchingPage />}
            />
            <Route
              path={ROUTES.STUDENT_MY_APPLICATIONS}
              element={<StudentMyApplicationsPage />}
            />
            <Route
              path={ROUTES.STUDENT_MOCK_INTERVIEW}
              element={<MockInterviewPage />}
            />
            <Route
              path={ROUTES.STUDENT_ASSESSMENTS}
              element={<AssessmentsPage />}
            />
            <Route
              path={ROUTES.STUDENT_CODING_PRACTICE}
              element={<CodingPracticePage />}
            />
            <Route
              path={ROUTES.STUDENT_PLACEMENT_READINESS}
              element={<PlacementReadinessPage />}
            />
            <Route
              path={ROUTES.STUDENT_CAREER_ASSISTANT}
              element={<CareerAssistantPage />}
            />
            <Route path={ROUTES.STUDENT_PROFILE} element={<ProfilePage />} />
          </Route>

          {/* Protected Recruiter Routes */}
          <Route element={<ProtectedRoute allowedRole="recruiter" />}>
            <Route path={ROUTES.RECRUITER_DASHBOARD} element={<RecruiterOverviewPage />} />
            <Route
              path={ROUTES.RECRUITER_PROFILE}
              element={<RecruiterCompanyProfilePage />}
            />
            <Route path={ROUTES.RECRUITER_JOBS} element={<RecruiterJobsPage />} />
            <Route
              path={ROUTES.RECRUITER_JOBS_CREATE}
              element={<RecruiterJobFormPage />}
            />
            <Route
              path={ROUTES.RECRUITER_JOB_DETAIL}
              element={<RecruiterJobDetailPage />}
            />
            <Route
              path={ROUTES.RECRUITER_JOB_EDIT}
              element={<RecruiterJobFormPage />}
            />
            <Route
              path={ROUTES.RECRUITER_APPLICATIONS}
              element={<RecruiterApplicationsPage />}
            />
            <Route
              path={ROUTES.RECRUITER_CANDIDATES}
              element={
                <ModulePlaceholderPage
                  title="Candidates"
                  moduleNumber="03 · Stage 3.4"
                  description="Review candidate alignment summaries scoped strictly to applicants for your organization's open roles."
                  stageNotice="AI Job Matching and candidate alignment review is scheduled for Stage 3.4 following Stage 3.3 (Student Job Portal & Saved Jobs). Student private records remain isolated."
                  plannedCapabilities={[
                    'Explainable competency fit summaries for applicants',
                    'Skill-by-skill alignment comparison against job requirements',
                    'Strict privacy and role-verified access controls',
                  ]}
                />
              }
            />
            <Route
              path={ROUTES.RECRUITER_ANALYTICS}
              element={
                <ModulePlaceholderPage
                  title="Analytics"
                  moduleNumber="03 · Stage 3.5+"
                  description="Examine hiring conversion rates, application volume per requisition, and candidate skill coverage metrics."
                  stageNotice="Hiring funnel analytics unlocks with Stage 3.5+ once live jobs and applications exist. No synthetic metrics are displayed here."
                  plannedCapabilities={[
                    'Stage-by-stage hiring funnel conversion metrics',
                    'Time-to-shortlist and requisition pipeline velocity tracking',
                    'Role-level skill coverage distribution summaries',
                  ]}
                />
              }
            />
            <Route
              path={ROUTES.RECRUITER_SETTINGS}
              element={
                <ModulePlaceholderPage
                  title="Workspace Settings"
                  moduleNumber="03 · Stage 3.5+"
                  description="Configure recruiter workspace notification preferences, hiring team policies, and audit export controls."
                  stageNotice="Extended workspace settings unlock in Stage 3.5+. Manage your company profile and password reset options from Company Profile today."
                  plannedCapabilities={[
                    'Recruiter notification and digest preferences',
                    'Organization hiring policy defaults for future requisitions',
                    'Security and session controls linked to Company Profile',
                  ]}
                />
              }
            />
            {/* Legacy placeholder route redirects */}
            <Route
              path={ROUTES.RECRUITER_POST_JOB}
              element={<Navigate to={ROUTES.RECRUITER_JOBS_CREATE} replace />}
            />
            <Route
              path={ROUTES.RECRUITER_MANAGE_JOBS}
              element={<Navigate to={ROUTES.RECRUITER_JOBS} replace />}
            />
          </Route>

          {/* Verified Placement Coordinator Routes */}
          <Route element={<CoordinatorRoute />}>
            <Route
              path={ROUTES.CAMPUS_PLACEMENTS}
              element={<CampusPlacementsPage />}
            />
          </Route>

          {/* Verified Admin Routes */}
          <Route element={<AdminRoute />}>
            <Route
              path={ROUTES.ADMIN_JOB_SOURCES}
              element={<AdminJobSourcesPage />}
            />
            <Route
              path={ROUTES.ADMIN_CODING_PROBLEMS}
              element={<AdminCodingManagementPage />}
            />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
