import {
  BarChart3,
  BedDouble,
  Bell,
  BookOpen,
  Building2,
  Bus,
  CalendarClock,
  CheckSquare,
  ChevronDown,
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
  PanelLeftClose,
  PanelLeftOpen,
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
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from '../lib/api.ts';
import { useTheme } from '../lib/theme.tsx';
import { hasPermission, PORTAL_LABELS } from '../shared/rbac.ts';
import type { ModuleKey, NotificationItem, UserSession } from '../shared/types.ts';
import { Logo } from './ui/Logo.tsx';

export type SidebarBadges = Partial<Record<ModuleKey | 'notifications', number>>;

interface AppShellProps {
  user: UserSession;
  schoolName: string;
  logoUrl?: string | null;
  activeModule: ModuleKey;
  sidebarBadges?: SidebarBadges;
  onSelectModule: (mod: ModuleKey) => void;
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: typeof LayoutDashboard;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'office',
    label: 'School Office',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { key: 'frontdesk', label: 'Reception & Admissions', icon: PhoneIncoming },
      { key: 'tasks', label: 'Administrative Tasks', icon: CheckSquare },
      { key: 'it_support', label: 'IT Assets & Tickets', icon: MonitorCheck },
    ],
  },
  {
    id: 'academics',
    label: 'Academics',
    items: [
      { key: 'students', label: 'Students', icon: GraduationCap },
      { key: 'teachers', label: 'Teachers', icon: BookOpen },
      { key: 'staff', label: 'Staff Directory', icon: Users },
      { key: 'academics', label: 'Classes & Subjects', icon: Layers },
      { key: 'timetable', label: 'Timetable', icon: CalendarClock },
      { key: 'attendance', label: 'Attendance', icon: CheckSquare },
      { key: 'exams', label: 'Examinations & Results', icon: ClipboardCheck },
      { key: 'learning', label: 'Classwork & Homework', icon: BookOpen },
      { key: 'notebooks', label: 'My Notebooks', icon: NotebookPen },
    ],
  },
  {
    id: 'residential',
    label: 'Residential Management',
    items: [
      { key: 'hostel', label: 'Hostels & Rooms', icon: Building2 },
      { key: 'hostel_attendance', label: 'Hostel Attendance', icon: BedDouble },
      { key: 'hostel_leave', label: 'Leave & Outpass', icon: DoorOpen },
      { key: 'hostel_visitors', label: 'Visitor Register', icon: UserCheck },
      { key: 'hostel_complaints', label: 'Complaints & Discipline', icon: FileWarning },
      { key: 'hostel_maintenance', label: 'Maintenance & Sanitation', icon: Wrench },
      { key: 'hostel_mess', label: 'Mess & Food Management', icon: Utensils },
      { key: 'hostel_reports', label: 'Warden Reports & Comms', icon: FileText },
    ],
  },
  {
    id: 'operations',
    label: 'Campus Services',
    items: [
      { key: 'library', label: 'Library', icon: Library },
      { key: 'transport', label: 'Transport', icon: Bus },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    items: [
      { key: 'fees', label: 'Fees & Payments', icon: CreditCard },
    ],
  },
  {
    id: 'communication',
    label: 'Communication',
    items: [
      { key: 'announcements', label: 'Announcements & Events', icon: Megaphone },
    ],
  },
  {
    id: 'admin',
    label: 'Reports & Administration',
    items: [
      { key: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
      { key: 'settings', label: 'System Settings', icon: Settings },
      { key: 'profile', label: 'My Profile', icon: UserCircle2 },
    ],
  },
];

const COLLAPSE_STORAGE_KEY = 'schooldesk_sidebar_collapsed';

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'SD'
  );
}

export function AppShell({
  user,
  schoolName,
  logoUrl,
  activeModule,
  sidebarBadges = {},
  onSelectModule,
  onLogout,
  children,
}: AppShellProps) {
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    office: true,
    academics: true,
    residential: true,
    operations: true,
    finance: true,
    communication: true,
    admin: true,
  });

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ type: string; id: number; title: string; subtitle: string; module: ModuleKey }>>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.key === 'dashboard' || item.key === 'profile') return true;
        return hasPermission(user.permissions, item.key, 'read');
      }),
    })).filter((g) => g.items.length > 0);
  }, [user.permissions]);

  const activeMeta = useMemo(() => {
    for (const g of visibleGroups) {
      const found = g.items.find((i) => i.key === activeModule);
      if (found) return { groupLabel: g.label, groupId: g.id, itemLabel: found.label };
    }
    return { groupLabel: 'School Office', groupId: 'office', itemLabel: 'Dashboard' };
  }, [visibleGroups, activeModule]);

  // Keep active group expanded when navigating via dashboard cards or search
  useEffect(() => {
    setOpenGroups((prev) => (prev[activeMeta.groupId] ? prev : { ...prev, [activeMeta.groupId]: true }));
  }, [activeMeta.groupId]);

  // Persist sidebar collapsed state
  function toggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }

  // Keyboard shortcuts: Escape closes mobile drawer & popovers; Ctrl/Cmd+K focuses search
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setSearchOpen(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close header dropdowns on outside click
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Lock body scroll only when mobile drawer is open
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  async function loadNotifications() {
    try {
      const res = await apiRequest<{ unreadCount: number; items: NotificationItem[] }>('/api/notifications');
      if (res && Array.isArray(res.items)) {
        setUnreadCount(Number(res.unreadCount || 0));
        setNotifications(res.items);
      }
    } catch {
      // Ignore transient errors silently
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
        setSearchResults(Array.isArray(res?.results) ? res.results : []);
      } catch {
        setSearchResults([]);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  async function markAllRead() {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  }

  async function markOneRead(id: number) {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  }

  const effectiveUnread = Math.max(unreadCount, Number(sidebarBadges.notifications ?? 0));

  function handleSelect(mod: ModuleKey) {
    onSelectModule(mod);
    setMobileOpen(false);
    setSearchOpen(false);
  }

  function toggleGroup(groupId: string) {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }

  function renderSidebarContent(isMobileDrawer: boolean) {
    const isNarrow = !isMobileDrawer && collapsed;

    return (
      <div className="flex flex-col h-full bg-gradient-to-b from-[#071226] via-[#0b1933] to-[#08152c] text-slate-200 select-none">
        {/* Fixed Header: Logo + Collapse/Close Toggle */}
        <div className={`h-16 flex items-center shrink-0 border-b border-white/10 ${isNarrow ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            title="SCHOOLDESK Home"
            aria-label="Go to Dashboard"
            className="flex items-center min-w-0 focus-visible:outline-[#c9a24b]"
          >
            <Logo dark showWordmark={!isNarrow} logoUrl={logoUrl} />
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            !isNarrow && (
              <button
                type="button"
                onClick={toggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition-colors shrink-0"
              >
                <PanelLeftClose className="h-4.5 w-4.5" />
              </button>
            )
          )}
        </div>

        {/* Portal context / Expand button when collapsed */}
        {isNarrow ? (
          <div className="py-2.5 flex justify-center border-b border-white/10 shrink-0">
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-[#e0c37a] transition-colors"
            >
              <PanelLeftOpen className="h-4.5 w-4.5" />
            </button>
          </div>
        ) : (
          <div className="px-4 py-3 border-b border-white/10 shrink-0">
            <p className="text-xs font-semibold text-[#e0c37a] truncate">{PORTAL_LABELS[user.portal]}</p>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">{schoolName}</p>
          </div>
        )}

        {/* Independently Scrollable Navigation Area */}
        <nav
          aria-label="Sidebar navigation"
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden sidebar-scroll px-2.5 py-3 space-y-2.5"
        >
          {visibleGroups.map((group) => {
            const isOpen = isNarrow || Boolean(openGroups[group.id]);
            const groupBadgeTotal = group.items.reduce((sum, it) => sum + Number(sidebarBadges[it.key] ?? 0), 0);

            return (
              <div key={group.id} className="space-y-0.5">
                {!isNarrow && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[11px] font-semibold tracking-wider text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    <span className="truncate">{group.label}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {!isOpen && groupBadgeTotal > 0 && (
                        <span className="font-mono text-[10px] font-semibold text-[#e0c37a] tabular-nums">
                          {groupBadgeTotal}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${isOpen ? 'rotate-0' : '-rotate-90'}`}
                      />
                    </span>
                  </button>
                )}

                {isNarrow && <div className="mx-2 my-1.5 border-t border-white/10 first:hidden" />}

                {isOpen && (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const active = activeModule === item.key;
                      const badge = Number(sidebarBadges[item.key] ?? 0);
                      const Icon = item.icon;

                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => handleSelect(item.key)}
                          title={isNarrow ? `${item.label}${badge > 0 ? ` (${badge})` : ''}` : undefined}
                          aria-label={isNarrow ? item.label : undefined}
                          aria-current={active ? 'page' : undefined}
                          className={`group relative w-full flex items-center rounded-lg text-[13px] font-medium transition-all duration-150 ${
                            isNarrow ? 'justify-center p-2.5' : 'justify-between gap-2.5 px-2.5 py-2'
                          } ${
                            active
                              ? 'bg-[#1d4ed8] text-white shadow-sm shadow-blue-950/50'
                              : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                                active ? 'text-[#e0c37a]' : 'text-slate-400 group-hover:text-slate-100'
                              }`}
                            />
                            {!isNarrow && <span className="truncate">{item.label}</span>}
                          </span>
                          {!isNarrow && badge > 0 && (
                            <span
                              className={`font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                                active ? 'bg-white/20 text-white' : 'bg-[#c9a24b]/20 text-[#e0c37a]'
                              }`}
                            >
                              {badge > 99 ? '99+' : badge}
                            </span>
                          )}
                          {isNarrow && badge > 0 && (
                            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#e0c37a]" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Fixed Footer: User Profile & Logout */}
        <div className={`shrink-0 border-t border-white/10 p-2.5 space-y-1.5 ${isNarrow ? 'flex flex-col items-center' : ''}`}>
          {!isNarrow ? (
            <button
              type="button"
              onClick={() => handleSelect('profile')}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] transition-colors text-left"
            >
              {user.photoUrl ? (
                <img
                  src={user.photoUrl}
                  alt={user.fullName}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="h-8 w-8 rounded-full bg-[#1d4ed8] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {getInitials(user.fullName)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
                <p className="text-[11px] text-slate-400 truncate">{user.roleLabel}</p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSelect('profile')}
              title={`${user.fullName} (${user.roleLabel})`}
              aria-label="My Profile"
              className="h-9 w-9 rounded-full bg-[#1d4ed8] text-white text-xs font-bold flex items-center justify-center hover:ring-2 hover:ring-[#e0c37a] transition-all"
            >
              {user.photoUrl ? (
                <img src={user.photoUrl} alt={user.fullName} referrerPolicy="no-referrer" className="h-9 w-9 rounded-full object-cover" />
              ) : (
                getInitials(user.fullName)
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            title={isNarrow ? 'Sign Out' : undefined}
            aria-label="Sign Out"
            className={`flex items-center justify-center gap-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-red-900/40 hover:text-red-200 transition-colors ${
              isNarrow ? 'p-2.5 w-10' : 'w-full px-3 py-2'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!isNarrow && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-clip">
      {/* Mobile Slide-In Drawer Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[1px] lg:hidden transition-opacity"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer */}
      <aside
        aria-label="Mobile navigation drawer"
        className={`fixed inset-y-0 left-0 z-50 w-[272px] max-w-[85vw] lg:hidden transform transition-transform duration-200 ease-out shadow-2xl ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        {renderSidebarContent(true)}
      </aside>

      {/* Desktop Collapsible Sticky Sidebar */}
      <aside
        aria-label="Desktop navigation sidebar"
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 transition-[width] duration-200 ease-out border-r border-slate-800/40 ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-[264px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                <span>{PORTAL_LABELS[user.portal]}</span>
                <span aria-hidden="true">/</span>
                <span className="truncate">{activeMeta.groupLabel}</span>
              </div>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate leading-tight">
                {activeMeta.itemLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Global Search with Keyboard Shortcut */}
            <div className="relative hidden md:block w-56 lg:w-72 xl:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search records..."
                aria-label="Global search"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-14 py-1.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#1d4ed8] focus:bg-white dark:focus:bg-slate-900 transition-colors"
              />
              {!searchQuery && (
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-400 border border-slate-200 dark:border-slate-700 rounded">
                  Ctrl K
                </kbd>
              )}
              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute right-0 mt-1.5 w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 max-h-80 overflow-y-auto z-50">
                  {searchResults.length === 0 ? (
                    <p className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400 text-center">No matching records found.</p>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={`${res.type}-${res.id}`}
                        type="button"
                        onMouseDown={() => {
                          handleSelect(res.module);
                          setSearchQuery('');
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
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="h-4.5 w-4.5" />
                {effectiveUnread > 0 && (
                  <span className="absolute top-0.5 right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-[#1d4ed8] text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center">
                    {effectiveUnread > 9 ? '9+' : effectiveUnread}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden z-50">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">Notifications</span>
                    {effectiveUnread > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        You are all caught up. No notifications yet.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => !n.isRead && markOneRead(n.id)}
                          className={`w-full text-left px-4 py-3 text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 ${
                            n.isRead ? 'opacity-70' : 'bg-blue-50/50 dark:bg-blue-950/30'
                          }`}
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{n.message}</p>
                          <p className="mt-1 text-[11px] font-mono text-slate-400">{new Date(n.createdAt).toLocaleString()}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Account Menu */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                aria-label="Account menu"
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {user.photoUrl ? (
                  <img
                    src={user.photoUrl}
                    alt={user.fullName}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="h-8 w-8 rounded-full bg-[#0b1933] dark:bg-[#1d4ed8] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(user.fullName)}
                  </span>
                )}
                <div className="hidden sm:block text-left max-w-[130px]">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.fullName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.roleLabel}</p>
                </div>
                <ChevronDown className="hidden sm:block h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50">
                  <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{user.fullName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email || user.roleLabel}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelect('profile');
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <UserCircle2 className="h-4 w-4 text-slate-400" />
                    Profile Settings
                  </button>
                  {hasPermission(user.permissions, 'settings', 'read') && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSelect('settings');
                        setProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Settings className="h-4 w-4 text-slate-400" />
                      System Settings
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={onLogout}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
