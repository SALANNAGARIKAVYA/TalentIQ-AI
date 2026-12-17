import { ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building,
  ClipboardCheck,
  ClipboardList,
  Code2,
  FileSearch,
  FileText,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PlusCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useAuth } from '../hooks/useAuth';
import { notificationService } from '../services/notificationService';
import { AppNotificationRecord, DashboardNavItem } from '../types';
import { cn } from '../utils/cn';
import { RECRUITER_NAV_ITEMS, ROUTES, STUDENT_NAV_ITEMS } from '../utils/routes';

interface DashboardLayoutProps {
  pageTitle: string;
  breadcrumb: string;
  children: ReactNode;
}

function renderNavIcon(iconName: DashboardNavItem['iconName']) {
  switch (iconName) {
    case 'layout-dashboard':
      return <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'file-search':
      return <FileSearch className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'target':
      return <Target className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'book-open':
      return <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'file-text':
      return <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'briefcase':
      return <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'mic':
      return <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'user':
      return <User className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'plus-circle':
      return <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'folder-kanban':
      return <FolderKanban className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'users':
      return <Users className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'clipboard-list':
      return <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'clipboard-check':
      return <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'building':
      return <Building className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'bar-chart-3':
      return <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'settings':
      return <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'globe':
      return <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'shield-check':
      return <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'bell':
      return <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'code-2':
      return <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export function DashboardLayout({
  pageTitle,
  breadcrumb,
  children,
}: DashboardLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile, firebaseUser, emailVerified, logout } = useAuth();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isPlacementCoordinator, setIsPlacementCoordinator] = useState(false);
  const [notifications, setNotifications] = useState<AppNotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const currentUid = firebaseUser?.uid ?? null;

  useEffect(() => {
    let active = true;
    if (!firebaseUser || !currentUid || !emailVerified) {
      setIsAdminUser(false);
      setIsPlacementCoordinator(false);
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    setIsAdminUser(false);
    setIsPlacementCoordinator(false);

    (async () => {
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/jobs/sources', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          if (active) {
            setIsAdminUser(false);
            setIsPlacementCoordinator(false);
          }
          return;
        }
        const data = (await res.json()) as {
          isAdmin?: boolean;
          isPlacementCoordinator?: boolean;
        };
        if (active) {
          setIsAdminUser(data.isAdmin === true);
          setIsPlacementCoordinator(data.isPlacementCoordinator === true);
        }
      } catch {
        if (active) {
          setIsAdminUser(false);
          setIsPlacementCoordinator(false);
        }
      }
    })();

    notificationService
      .getNotifications()
      .then((res) => {
        if (!active) return;
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);
      })
      .catch(() => {
        // Non-blocking fallback when backend notification API is unavailable
      });

    return () => {
      active = false;
    };
    // Key on currentUid & emailVerified so re-renders returning a new user wrapper do not clear/refetch role nav
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUid, emailVerified]);

  const handleMarkNotificationRead = async (item: AppNotificationRecord) => {
    if (!item.read) {
      setNotifications((prev) =>
        prev.map((n) =>
          n.notificationId === item.notificationId
            ? { ...n, read: true, readAtMs: Date.now() }
            : n,
        ),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      notificationService.markNotificationRead(item.notificationId).catch(() => {});
    }
    setNotificationsOpen(false);
    if (item.actionPath) {
      navigate(item.actionPath);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, read: true, readAtMs: n.readAtMs ?? Date.now() })),
    );
    setUnreadCount(0);
    await notificationService.markAllNotificationsRead().catch(() => {});
  };

  const isRecruiter = userProfile?.role === 'recruiter';
  const baseNavItems = isRecruiter ? RECRUITER_NAV_ITEMS : STUDENT_NAV_ITEMS;
  const navItems: DashboardNavItem[] = [
    ...baseNavItems,
    ...(isPlacementCoordinator || isAdminUser
      ? [
          {
            label: 'Campus Drives',
            path: ROUTES.CAMPUS_PLACEMENTS,
            iconName: 'building' as const,
          },
        ]
      : []),
    ...(isAdminUser
      ? [
          {
            label: 'Job Sources (Admin)',
            path: ROUTES.ADMIN_JOB_SOURCES,
            iconName: 'shield-check' as const,
          },
          {
            label: 'Coding Library (Admin)',
            path: ROUTES.ADMIN_CODING_PROBLEMS,
            iconName: 'code-2' as const,
          },
        ]
      : []),
  ];
  const workspaceLabel = isRecruiter ? 'Recruiter Workspace' : 'Student Workspace';
  const displayName =
    userProfile?.fullName || firebaseUser?.displayName || 'TalentIQ User';
  const displayEmail = userProfile?.email || firebaseUser?.email || '';

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate(ROUTES.LOGIN, { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  const renderNavigationLinks = (onSelect?: () => void) => (
    <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Dashboard Navigation">
      {navItems.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          end={item.path === ROUTES.RECRUITER_JOBS_CREATE}
          onClick={onSelect}
          className={({ isActive }) => {
            const effectiveActive =
              item.path === ROUTES.RECRUITER_JOBS
                ? location.pathname === ROUTES.RECRUITER_JOBS ||
                  (location.pathname.startsWith(`${ROUTES.RECRUITER_JOBS}/`) &&
                    location.pathname !== ROUTES.RECRUITER_JOBS_CREATE)
                : isActive;

            return cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap',
              effectiveActive
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border border-indigo-100 dark:border-indigo-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white border border-transparent',
            );
          }}
        >
          {renderNavIcon(item.iconName)}
          <span className="truncate">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="flex h-16 items-center px-5 border-b border-slate-200 dark:border-slate-800">
          <BrandLogo variant="dark" />
        </div>

        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400">{workspaceLabel}</p>
          <p className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {displayName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{displayEmail}</p>
        </div>

        {renderNavigationLinks()}

        <div className="p-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            disabled={isLoggingOut}
            onClick={() => void handleLogout()}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 dark:hover:text-red-300 transition-colors duration-150 cursor-pointer disabled:opacity-50"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isLoggingOut ? 'Signing Out...' : 'Logout'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-xl">
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
              <BrandLogo variant="dark" />
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close dashboard navigation"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400">{workspaceLabel}</p>
              <p className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {displayName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{displayEmail}</p>
            </div>

            {renderNavigationLinks(() => setMobileDrawerOpen(false))}

            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 dark:hover:text-red-300 transition-colors duration-150 cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isLoggingOut ? 'Signing Out...' : 'Logout'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Open dashboard navigation"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{breadcrumb}</p>
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
            <ThemeToggleButton />
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                aria-label={
                  unreadCount > 0
                    ? `Notifications (${unreadCount} unread)`
                    : 'Notifications'
                }
                aria-expanded={notificationsOpen}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-md bg-indigo-700 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div
                  role="region"
                  aria-label="Notifications panel"
                  className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl z-50 overflow-hidden"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-2.5">
                    <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Notifications ({notifications.length})
                    </span>
                    <div className="flex items-center gap-3">
                      <Link
                        to={isRecruiter ? ROUTES.RECRUITER_SETTINGS : ROUTES.STUDENT_PROFILE}
                        onClick={() => setNotificationsOpen(false)}
                        className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 hover:underline"
                      >
                        Preferences
                      </Link>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleMarkAllRead()}
                          className="text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No application or job alerts yet.
                    </div>
                  ) : (
                    <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {notifications.slice(0, 15).map((item) => (
                        <li key={item.notificationId}>
                          <button
                            type="button"
                            onClick={() => void handleMarkNotificationRead(item)}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer space-y-1 ${
                              item.read
                                ? 'bg-white dark:bg-slate-900'
                                : 'bg-indigo-50/40 dark:bg-indigo-950/30'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {item.title}
                              </span>
                              {!item.read && (
                                <span className="rounded bg-indigo-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                  New
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {item.message}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="hidden sm:block text-right">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                {displayName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                {displayEmail}
              </p>
            </div>
            <button
              type="button"
              disabled={isLoggingOut}
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
