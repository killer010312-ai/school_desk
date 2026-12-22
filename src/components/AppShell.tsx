import {
  BarChart3,
  BedDouble,
  Bell,
  BookOpen,
  Building2,
  Bus,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  CreditCard,
  DoorOpen,
  FileText,
  FileWarning,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Library,
  LogOut,
  Megaphone,
  Menu,
  MonitorCheck,
  Moon,
  NotebookPen,
  PhoneIncoming,
  Search,
  Settings,
  Sun,
  UserCheck,
  UserCircle2,
  Users,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { apiRequest } from '../lib/api.ts';
import { useTheme } from '../lib/theme.tsx';
import { hasPermission, PORTAL_LABELS } from '../shared/rbac.ts';
import type { ModuleKey, NotificationItem, UserSession } from '../shared/types.ts';
import { Logo } from './ui/Logo.tsx';

interface AppShellProps {
  user: UserSession;
  schoolName: string;
  logoUrl?: string | null;
  activeModule: ModuleKey;
  onSelectModule: (mod: ModuleKey) => void;
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: typeof LayoutDashboard;
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
  { key: 'students', label: 'Students', icon: GraduationCap, group: 'People' },
  { key: 'teachers', label: 'Teachers', icon: BookOpen, group: 'People' },
  { key: 'staff', label: 'Staff Directory', icon: Users, group: 'People' },
  { key: 'academics', label: 'Classes & Subjects', icon: Layers, group: 'Academics' },
  { key: 'timetable', label: 'Timetable', icon: CalendarClock, group: 'Academics' },
  { key: 'attendance', label: 'Attendance', icon: CheckSquare, group: 'Academics' },
  { key: 'notebooks', label: 'My Notebooks', icon: NotebookPen, group: 'Learning' },
  { key: 'learning', label: 'Classwork & Homework', icon: BookOpen, group: 'Learning' },
  { key: 'exams', label: 'Examinations & Results', icon: ClipboardCheck, group: 'Academics' },
  { key: 'fees', label: 'Fees & Finance', icon: CreditCard, group: 'Operations' },
  { key: 'library', label: 'Library', icon: Library, group: 'Operations' },
  { key: 'transport', label: 'Transport', icon: Bus, group: 'Operations' },
  { key: 'frontdesk', label: 'Reception & Visitors', icon: PhoneIncoming, group: 'Operations' },
  { key: 'it_support', label: 'IT Assets & Tickets', icon: MonitorCheck, group: 'Operations' },
  { key: 'hostel', label: 'Hostels & Rooms', icon: Building2, group: 'Hostel & Warden' },
  { key: 'hostel_attendance', label: 'Hostel Attendance', icon: BedDouble, group: 'Hostel & Warden' },
  { key: 'hostel_leave', label: 'Leave & Outpass', icon: DoorOpen, group: 'Hostel & Warden' },
  { key: 'hostel_visitors', label: 'Hostel Visitors', icon: UserCheck, group: 'Hostel & Warden' },
  { key: 'hostel_complaints', label: 'Complaints & Discipline', icon: FileWarning, group: 'Hostel & Warden' },
  { key: 'hostel_maintenance', label: 'Maintenance & Cleanliness', icon: Wrench, group: 'Hostel & Warden' },
  { key: 'hostel_mess', label: 'Food & Mess', icon: Utensils, group: 'Hostel & Warden' },
  { key: 'hostel_reports', label: 'Daily Reports & Comms', icon: FileText, group: 'Hostel & Warden' },
  { key: 'announcements', label: 'Announcements', icon: Megaphone, group: 'Communication' },
  { key: 'tasks', label: 'Tasks', icon: CheckSquare, group: 'Operations' },
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3, group: 'Administration' },
  { key: 'settings', label: 'School Settings', icon: Settings, group: 'Administration' },
  { key: 'profile', label: 'My Profile', icon: UserCircle2, group: 'Account' },
];

export function AppShell({
  user,
  schoolName,
  logoUrl,
  activeModule,
  onSelectModule,
  onLogout,
  children,
}: AppShellProps) {
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ type: string; id: number; title: string; subtitle: string; module: ModuleKey }>>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.key === 'dashboard' || item.key === 'profile') return true;
    return hasPermission(user.permissions, item.key, 'read');
  });

  async function loadNotifications() {
    try {
      const res = await apiRequest<{ unreadCount: number; items: NotificationItem[] }>('/api/notifications');
      setUnreadCount(res.unreadCount);
      setNotifications(res.items);
    } catch {
      // Ignore silently on transient error
    }
  }

  useEffect(() => {
    loadNotifications();
  }, [activeModule]);

  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ results: Array<{ type: string; id: number; title: string; subtitle: string; module: ModuleKey }> }>(
          `/api/search?q=${encodeURIComponent(searchQuery.trim())}`,
        );
        setSearchResults(res.results);
      } catch {
        setSearchResults([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  async function markAllRead() {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  const activeLabel = visibleNav.find((n) => n.key === activeModule)?.label || 'Dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0b1933] text-slate-200 flex flex-col transform transition-transform duration-200 lg:translate-x-0 lg:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
          <Logo dark logoUrl={logoUrl} />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-800/60">
          <p className="text-xs font-semibold text-blue-300 truncate">{PORTAL_LABELS[user.portal]}</p>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">{schoolName}</p>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {visibleNav.map((item) => {
            const active = activeModule === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectModule(item.key);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/80 shrink-0 space-y-2">
          <div className="px-3 py-2 rounded-lg bg-slate-900/70">
            <p className="text-sm font-medium text-white truncate">{user.fullName}</p>
            <p className="text-xs text-slate-400 truncate">{user.roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-red-900/40 hover:text-red-200 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block truncate">{PORTAL_LABELS[user.portal]}</p>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {activeLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Global Search */}
            <div className="relative hidden md:block w-64 lg:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search students, classes, tasks..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-1.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
              />
              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute right-0 mt-1.5 w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 max-h-80 overflow-y-auto z-50">
                  {searchResults.length === 0 ? (
                    <p className="px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400">No matching records found.</p>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={`${res.type}-${res.id}`}
                        type="button"
                        onMouseDown={() => {
                          onSelectModule(res.module);
                          setSearchQuery('');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{res.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {res.type} · {res.subtitle}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="h-4.5 w-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden z-50">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 text-xs ${n.isRead ? 'opacity-70' : 'bg-blue-50/50 dark:bg-blue-950/30'}`}
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{n.message}</p>
                          <p className="mt-1 text-[11px] text-slate-400">{new Date(n.createdAt).toLocaleString()}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
