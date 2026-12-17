import { Link } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { PLATFORM_MODULES } from '../utils/platformData';
import { ROUTES } from '../utils/routes';
import { useScrollToSection } from '../hooks/useScrollToSection';

export function Footer() {
  const { scrollToSection } = useScrollToSection();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-slate-950 text-slate-300 border-t border-slate-800">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-4 space-y-4">
            <BrandLogo variant="light" />
            <p className="text-sm font-medium text-indigo-300">
              Empowering Careers. Transforming Recruitment.
            </p>
            <p className="text-sm leading-relaxed text-slate-400 max-w-xs">
              AI-powered recruitment and career intelligence platform designed for structured talent readiness and transparent hiring alignment.
            </p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">
              Platform Modules
            </h2>
            <ul className="space-y-2.5 text-sm">
              {PLATFORM_MODULES.map((module) => (
                <li key={module.id}>
                  <Link
                    to={ROUTES.modulePath(module.slug)}
                    className="text-slate-400 hover:text-white transition-colors duration-150"
                  >
                    {module.shortTitle}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">
              Explore
            </h2>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('features')}
                  className="text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  Core Features
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('how-it-works')}
                  className="text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  How It Works
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('students')}
                  className="text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  For Students
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('recruiters')}
                  className="text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  For Recruiters
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('faq')}
                  className="text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  FAQ
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('contact')}
                  className="text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
                >
                  Contact
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">
              Account Access
            </h2>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  to={ROUTES.LOGIN}
                  className="text-slate-400 hover:text-white transition-colors duration-150"
                >
                  Sign In
                </Link>
              </li>
              <li>
                <Link
                  to={ROUTES.REGISTER}
                  className="text-slate-400 hover:text-white transition-colors duration-150"
                >
                  Create Account
                </Link>
              </li>
              <li>
                <Link
                  to={`${ROUTES.REGISTER}?role=student`}
                  className="text-slate-400 hover:text-white transition-colors duration-150"
                >
                  Student Registration
                </Link>
              </li>
              <li>
                <Link
                  to={`${ROUTES.REGISTER}?role=recruiter`}
                  className="text-slate-400 hover:text-white transition-colors duration-150"
                >
                  Recruiter Registration
                </Link>
              </li>
              <li>
                <Link
                  to={ROUTES.PRIVACY}
                  className="text-slate-400 hover:text-white transition-colors duration-150"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link
                  to={ROUTES.TERMS}
                  className="text-slate-400 hover:text-white transition-colors duration-150"
                >
                  Terms of Use
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <p>&copy; {currentYear} TalentIQ AI. All rights reserved.</p>
          <p>
            Student Career Suite, Coding Workspace, Mock Interviews, Assessments &amp; Recruitment Marketplace Active
          </p>
        </div>
      </div>
    </footer>
  );
}
