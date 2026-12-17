import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { Button } from './Button';
import { ThemeToggleButton } from './ThemeToggleButton';
import { PRIMARY_NAV_ITEMS, ROUTES } from '../utils/routes';
import { useScrollToSection } from '../hooks/useScrollToSection';
import { useAuth } from '../hooks/useAuth';

export function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { scrollToSection } = useScrollToSection();
  const { firebaseUser, userProfile, emailVerified, logout } = useAuth();

  const isAuthenticatedDashboardReady = Boolean(firebaseUser && emailVerified && userProfile);
  const dashboardRoute =
    userProfile?.role === 'recruiter'
      ? ROUTES.RECRUITER_DASHBOARD
      : ROUTES.STUDENT_DASHBOARD;

  const handleNavClick = (sectionId?: string) => {
    setMobileMenuOpen(false);
    if (sectionId) {
      scrollToSection(sectionId);
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <BrandLogo variant="dark" />

        <nav className="hidden md:flex items-center gap-7" aria-label="Primary Navigation">
          {PRIMARY_NAV_ITEMS.map((item) => {
            if (item.href === ROUTES.LOGIN && isAuthenticatedDashboardReady) {
              return (
                <button
                  key="Sign Out"
                  type="button"
                  onClick={() => void logout()}
                  className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent hover:border-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-xs"
                >
                  Sign Out
                </button>
              );
            }

            return item.sectionId ? (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNavClick(item.sectionId)}
                className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent hover:border-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-xs"
              >
                {item.label}
              </button>
            ) : (
              <Link
                key={item.label}
                to={item.href}
                className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors duration-150 whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-xs"
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3 shrink-0">
          <ThemeToggleButton />
          {isAuthenticatedDashboardReady ? (
            <Button to={dashboardRoute} size="sm" variant="primary">
              Dashboard
            </Button>
          ) : (
            <Button to={ROUTES.REGISTER} size="sm" variant="primary">
              Get Started
            </Button>
          )}
        </div>

        <div className="flex md:hidden items-center gap-2">
          <ThemeToggleButton />
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          id="mobile-navigation"
          className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 sm:px-6"
        >
          <nav className="flex flex-col gap-1" aria-label="Mobile Navigation">
            {PRIMARY_NAV_ITEMS.map((item) => {
              if (item.href === ROUTES.LOGIN && isAuthenticatedDashboardReady) {
                return (
                  <button
                    key="Sign Out"
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logout();
                    }}
                    className="flex min-h-11 items-center rounded-lg px-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-indigo-700"
                  >
                    Sign Out
                  </button>
                );
              }

              return item.sectionId ? (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleNavClick(item.sectionId)}
                  className="flex min-h-11 items-center rounded-lg px-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-indigo-700"
                >
                  {item.label}
                </button>
              ) : (
                <Link
                  key={item.label}
                  to={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-indigo-700"
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="pt-3 mt-2 border-t border-slate-200">
              {isAuthenticatedDashboardReady ? (
                <Button
                  to={dashboardRoute}
                  size="md"
                  variant="primary"
                  className="w-full"
                >
                  Dashboard
                </Button>
              ) : (
                <Button
                  to={ROUTES.REGISTER}
                  size="md"
                  variant="primary"
                  className="w-full"
                >
                  Get Started
                </Button>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
