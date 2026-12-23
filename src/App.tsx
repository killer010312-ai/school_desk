import { useCallback, useEffect, useState } from 'react';
import { AppShell, type SidebarBadges } from './components/AppShell.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { HomePage } from './components/HomePage.tsx';
import { LoginPages } from './components/LoginPages.tsx';
import { AcademicsModule } from './components/modules/AcademicsModule.tsx';
import { AttendanceModule } from './components/modules/AttendanceModule.tsx';
import { CommunicationModule } from './components/modules/CommunicationModule.tsx';
import { DashboardView } from './components/modules/DashboardView.tsx';
import { ExamsModule } from './components/modules/ExamsModule.tsx';
import { FeesModule } from './components/modules/FeesModule.tsx';
import { FrontDeskModule } from './components/modules/FrontDeskModule.tsx';
import { ITSupportModule } from './components/modules/ITSupportModule.tsx';
import { LearningModule } from './components/modules/LearningModule.tsx';
import { LibraryModule } from './components/modules/LibraryModule.tsx';
import { NotebookModule } from './components/modules/NotebookModule.tsx';
import { ProfileModule } from './components/modules/ProfileModule.tsx';
import { ReportsModule } from './components/modules/ReportsModule.tsx';
import { SettingsModule } from './components/modules/SettingsModule.tsx';
import { StaffModule } from './components/modules/StaffModule.tsx';
import { StudentsModule } from './components/modules/StudentsModule.tsx';
import { TasksModule } from './components/modules/TasksModule.tsx';
import { TeachersModule } from './components/modules/TeachersModule.tsx';
import { TimetableModule } from './components/modules/TimetableModule.tsx';
import { TransportModule } from './components/modules/TransportModule.tsx';
import { HostelAttendanceModule } from './components/modules/warden/HostelAttendanceModule.tsx';
import { HostelComplaintsModule } from './components/modules/warden/HostelComplaintsModule.tsx';
import { HostelLeaveModule } from './components/modules/warden/HostelLeaveModule.tsx';
import { HostelMaintenanceModule } from './components/modules/warden/HostelMaintenanceModule.tsx';
import { HostelMessModule } from './components/modules/warden/HostelMessModule.tsx';
import { HostelRoomsModule } from './components/modules/warden/HostelRoomsModule.tsx';
import { HostelVisitorsModule } from './components/modules/warden/HostelVisitorsModule.tsx';
import { WardenReportsModule } from './components/modules/warden/WardenReportsModule.tsx';
import { apiRequest, setAuthToken, setReauthToken } from './lib/api.ts';
import {
  checkPublicSchoolStatus,
  logoutFirebase,
  resolveUserSession,
  subscribeToAuth,
} from './lib/firebaseAuth.ts';
import { ThemeProvider } from './lib/theme.tsx';
import { hasPermission } from './shared/rbac.ts';
import type { ModuleKey, SchoolSettings, UserSession } from './shared/types.ts';

function normalizePath(p: string): string {
  const clean = p.replace(/\/+$/, '');
  return clean || '/';
}

function SchoolDeskRouter() {
  const [path, setPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [booting, setBooting] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [schoolName, setSchoolName] = useState('SCHOOLDESK');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [user, setUser] = useState<UserSession | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [sidebarBadges, setSidebarBadges] = useState<SidebarBadges>({});

  const navigate = useCallback((nextPath: string) => {
    const clean = normalizePath(nextPath);
    if (window.location.pathname !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPath(clean);
  }, []);

  useEffect(() => {
    const onPop = () => setPath(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const me = await apiRequest<{ user: UserSession }>('/api/auth/me');
      setUser(me.user);
      const settings = await apiRequest<SchoolSettings>('/api/settings').catch(() => null);
      if (settings) {
        setSchoolName(settings.schoolName);
        setLogoUrl(settings.logoUrl);
        setCurrency(settings.currency);
      }
    } catch {
      setUser(null);
    }
  }, []);

  // Auth Readiness Gate subscribing to Firebase onAuthStateChanged
  useEffect(() => {
    let active = true;
    const unsub = subscribeToAuth(async (fbUser) => {
      try {
        const status = await checkPublicSchoolStatus();
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        setSchoolName(status.schoolName || 'SCHOOLDESK');
        setLogoUrl(status.logoUrl ?? null);

        if (fbUser && fbUser.emailVerified) {
          const session = await resolveUserSession(fbUser);
          if (!active) return;
          if (session) {
            setUser(session);
            setNeedsSetup(false);
            const settings = await apiRequest<SchoolSettings>('/api/settings').catch(() => null);
            if (active && settings) {
              setSchoolName(settings.schoolName);
              setLogoUrl(settings.logoUrl);
              setCurrency(settings.currency);
            }
          } else {
            setUser(null);
          }
        } else {
          setUser(null);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setBooting(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  function handleAuthenticated(sessionUser: UserSession) {
    setAuthToken('firebase');
    setUser(sessionUser);
    setNeedsSetup(false);
    setActiveModule('dashboard');
    navigate('/app');
    apiRequest<SchoolSettings>('/api/settings')
      .then((s) => {
        setSchoolName(s.schoolName);
        setLogoUrl(s.logoUrl);
        setCurrency(s.currency);
      })
      .catch(() => undefined);
  }

  async function handleLogout() {
    const portal = user?.portal;
    try {
      await logoutFirebase();
    } catch {
      // proceed clearing client state
    }
    setAuthToken(null);
    setReauthToken(null);
    setUser(null);
    if (portal === 'student') navigate('/student/login');
    else if (portal === 'teacher') navigate('/teacher/login');
    else if (portal === 'warden') navigate('/warden/login');
    else if (portal === 'staff') navigate('/staff/login');
    else navigate('/');
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 text-sm">
        Loading SCHOOLDESK...
      </div>
    );
  }

  if (path === '/student/login') {
    return <LoginPages variant="student" schoolName={schoolName} logoUrl={logoUrl} needsSetup={needsSetup} onNavigate={navigate} onAuthenticated={handleAuthenticated} />;
  }
  if (path === '/teacher/login') {
    return <LoginPages variant="teacher" schoolName={schoolName} logoUrl={logoUrl} needsSetup={needsSetup} onNavigate={navigate} onAuthenticated={handleAuthenticated} />;
  }
  if (path === '/staff/login') {
    return <LoginPages variant="staff" schoolName={schoolName} logoUrl={logoUrl} needsSetup={needsSetup} onNavigate={navigate} onAuthenticated={handleAuthenticated} />;
  }
  if (path === '/warden/login') {
    return <LoginPages variant="warden" schoolName={schoolName} logoUrl={logoUrl} needsSetup={needsSetup} onNavigate={navigate} onAuthenticated={handleAuthenticated} />;
  }
  if (path === '/office/login' || path === '/setup') {
    return <LoginPages variant="office" schoolName={schoolName} logoUrl={logoUrl} needsSetup={needsSetup} onNavigate={navigate} onAuthenticated={handleAuthenticated} />;
  }

  if (user && path.startsWith('/app')) {
    const allowed = (mod: ModuleKey) => mod === 'dashboard' || mod === 'profile' || hasPermission(user.permissions, mod, 'read');
    const mod: ModuleKey = allowed(activeModule) ? activeModule : 'dashboard';

    let view: React.ReactNode = null;
    if (mod === 'dashboard') view = <DashboardView user={user} onNavigateModule={setActiveModule} onBadgesUpdated={setSidebarBadges} />;
    else if (mod === 'students') view = <StudentsModule user={user} schoolName={schoolName} />;
    else if (mod === 'teachers') view = <TeachersModule user={user} schoolName={schoolName} />;
    else if (mod === 'staff') view = <StaffModule user={user} schoolName={schoolName} />;
    else if (mod === 'academics') view = <AcademicsModule user={user} />;
    else if (mod === 'timetable') view = <TimetableModule user={user} schoolName={schoolName} />;
    else if (mod === 'attendance') view = <AttendanceModule user={user} />;
    else if (mod === 'notebooks') view = <NotebookModule schoolName={schoolName} />;
    else if (mod === 'learning') view = <LearningModule user={user} />;
    else if (mod === 'exams') view = <ExamsModule user={user} schoolName={schoolName} />;
    else if (mod === 'fees') view = <FeesModule user={user} schoolName={schoolName} currency={currency} />;
    else if (mod === 'library') view = <LibraryModule user={user} />;
    else if (mod === 'transport') view = <TransportModule user={user} />;
    else if (mod === 'frontdesk') view = <FrontDeskModule user={user} />;
    else if (mod === 'it_support') view = <ITSupportModule user={user} />;
    else if (mod === 'hostel') view = <HostelRoomsModule user={user} />;
    else if (mod === 'hostel_attendance') view = <HostelAttendanceModule schoolName={schoolName} />;
    else if (mod === 'hostel_leave') view = <HostelLeaveModule user={user} />;
    else if (mod === 'hostel_visitors') view = <HostelVisitorsModule />;
    else if (mod === 'hostel_complaints') view = <HostelComplaintsModule user={user} />;
    else if (mod === 'hostel_maintenance') view = <HostelMaintenanceModule />;
    else if (mod === 'hostel_mess') view = <HostelMessModule user={user} />;
    else if (mod === 'hostel_reports') view = <WardenReportsModule user={user} schoolName={schoolName} />;
    else if (mod === 'announcements') view = <CommunicationModule user={user} />;
    else if (mod === 'tasks') view = <TasksModule user={user} />;
    else if (mod === 'reports') view = <ReportsModule schoolName={schoolName} />;
    else if (mod === 'settings') {
      view = (
        <SettingsModule
          onSettingsUpdated={(s) => {
            setSchoolName(s.schoolName);
            setLogoUrl(s.logoUrl);
            setCurrency(s.currency);
          }}
        />
      );
    } else if (mod === 'profile') view = <ProfileModule user={user} onUpdated={refreshSession} />;

    return (
      <AppShell
        user={user}
        schoolName={schoolName}
        logoUrl={logoUrl}
        activeModule={mod}
        sidebarBadges={sidebarBadges}
        onSelectModule={setActiveModule}
        onLogout={handleLogout}
      >
        {view}
      </AppShell>
    );
  }

  if (!user && path.startsWith('/app')) {
    return <LoginPages variant="office" schoolName={schoolName} logoUrl={logoUrl} needsSetup={needsSetup} onNavigate={navigate} onAuthenticated={handleAuthenticated} />;
  }

  return <HomePage schoolName={schoolName} logoUrl={logoUrl} needsSetup={needsSetup} onNavigate={navigate} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <SchoolDeskRouter />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
