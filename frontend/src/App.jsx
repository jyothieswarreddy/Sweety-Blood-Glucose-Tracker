import { useCallback, useEffect, useState } from 'react';
import AuthPage from './components/AuthPage';
import DashboardView from './components/DashboardView';
import ForgotPasswordPage from './components/ForgotPasswordPage';
import HistoryView from './components/HistoryView';
import {
  CloseIcon,
  DashboardIcon,
  DropletIcon,
  HistoryIcon,
  LogOutIcon,
  MenuIcon,
  PlusCircleIcon,
  ReportsIcon,
} from './components/Icons';
import ReadingForm from './components/ReadingForm';
import ProfileView from './components/ProfileView';
import ReportsView from './components/ReportsView';
import ResetPasswordPage from './components/ResetPasswordPage';
import {
  clearAuthSession,
  getStoredToken,
  getStoredUser,
  readingsApi,
  setUnauthorizedHandler,
} from './services/api';
import { getUserInitials } from './utils/dateAndSlots';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: DashboardIcon },
  { id: 'add', label: 'Add Reading', icon: PlusCircleIcon },
  { id: 'history', label: 'Reading History', icon: HistoryIcon },
  { id: 'reports', label: 'Reports', icon: ReportsIcon },
];

function readInitialResetRoute() {
  const isResetPath = window.location.pathname === '/reset-password';
  const params = new URLSearchParams(window.location.search);
  return {
    isResetPath,
    token: isResetPath ? params.get('token') || '' : '',
  };
}

export default function App() {
  const initialReset = readInitialResetRoute();
  const [user, setUser] = useState(() => {
    const token = getStoredToken();
    const storedUser = getStoredUser();
    return token && storedUser ? storedUser : null;
  });
  const [authView, setAuthView] = useState(
    initialReset.isResetPath ? 'reset' : 'auth'
  );
  const [resetToken, setResetToken] = useState(initialReset.token);
  const [sessionNotice, setSessionNotice] = useState('');
  const [activePage, setActivePage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  function clearResetUrl() {
    if (window.location.pathname !== '/' || window.location.search) {
      window.history.replaceState({}, '', '/');
    }
  }

  const triggerDataRefresh = useCallback(() => {
    setDataVersion((version) => version + 1);
  }, []);

  const handleLogout = useCallback((notice = '') => {
    clearAuthSession();
    setUser(null);
    setAuthView('auth');
    setResetToken('');
    clearResetUrl();
    setActivePage('dashboard');
    setSidebarOpen(false);
    setSessionNotice(notice);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((message) => {
      handleLogout(message);
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [handleLogout]);

  function handleLoginSuccess(loggedInUser) {
    setSessionNotice('');
    setAuthView('auth');
    setResetToken('');
    clearResetUrl();
    setUser(loggedInUser);
    setActivePage('dashboard');
    triggerDataRefresh();
  }

  function handleReturnToLogin() {
    setResetToken('');
    clearResetUrl();
    setAuthView('auth');
    setSessionNotice('');
    if (user) {
      clearAuthSession();
      setUser(null);
    }
  }

  function handleOpenForgotPassword() {
    setResetToken('');
    clearResetUrl();
    setSessionNotice('');
    setAuthView('forgot');
    if (user) {
      clearAuthSession();
      setUser(null);
    }
  }

  function handleNavigate(pageId) {
    setActivePage(pageId);
    setSidebarOpen(false);
  }

  async function handleAddReading(payload) {
    await readingsApi.create(payload);
    triggerDataRefresh();
  }

  // Always honor an incoming /reset-password link, even if an older session exists in localStorage.
  if (authView === 'reset') {
    return (
      <ResetPasswordPage
        token={resetToken}
        onReturnToLogin={handleReturnToLogin}
        onRequestNewLink={handleOpenForgotPassword}
      />
    );
  }

  if (!user) {
    if (authView === 'forgot') {
      return <ForgotPasswordPage onBackToLogin={handleReturnToLogin} />;
    }

    return (
      <AuthPage
        onLoginSuccess={handleLoginSuccess}
        onForgotPassword={handleOpenForgotPassword}
        initialNotice={sessionNotice}
      />
    );
  }

  return (
    <div className="app-layout">
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`sidebar ${sidebarOpen ? 'open' : ''}`}
        aria-label="Sidebar navigation"
      >
        <div className="sidebar-header">
          <div className="brand-mark">
            <span className="brand-icon">
              <DropletIcon size={21} />
            </span>
            <div className="sidebar-brand-text">
              <span className="sidebar-brand-title">Sweety</span>
              <span className="sidebar-brand-sub">Glucose Tracker</span>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-close"
            aria-label="Close navigation menu"
            onClick={() => setSidebarOpen(false)}
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                onClick={() => handleNavigate(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className={`user-chip ${activePage === 'profile' ? 'active' : ''}`}
            aria-label="View profile"
            aria-current={activePage === 'profile' ? 'page' : undefined}
            onClick={() => handleNavigate('profile')}
          >
            <span className="user-avatar">{getUserInitials(user.name)}</span>
            <div className="user-info">
              <div className="user-name">{user.name}</div>
              <div className="user-email">{user.email}</div>
            </div>
          </button>

          <button
            type="button"
            className="nav-item"
            onClick={() => handleLogout('')}
          >
            <LogOutIcon size={18} />
            <span>Log Out</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="mobile-topbar">
          <div className="brand-mark">
            <span className="brand-icon" style={{ width: 34, height: 34 }}>
              <DropletIcon size={18} />
            </span>
            <span className="sidebar-brand-title">Sweety</span>
          </div>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Open navigation menu"
            onClick={() => setSidebarOpen(true)}
          >
            <MenuIcon size={20} />
          </button>
        </header>

        <main className="content-container">
          {activePage === 'dashboard' && (
            <DashboardView
              user={user}
              dataVersion={dataVersion}
              onNavigate={handleNavigate}
            />
          )}

          {activePage === 'add' && (
            <>
              <header className="page-header">
                <div>
                  <h1 className="page-title">Add Reading</h1>
                  <p className="page-subtitle">
                    Log a new blood glucose reading in mg/dL
                  </p>
                </div>
              </header>

              <section className="card form-card">
                <ReadingForm
                  submitLabel="Add Reading"
                  onSubmit={handleAddReading}
                  resetOnSuccess
                />
              </section>
            </>
          )}

          {activePage === 'history' && (
            <HistoryView
              dataVersion={dataVersion}
              onDataChange={triggerDataRefresh}
              onNavigate={handleNavigate}
            />
          )}

          {activePage === 'reports' && (
            <ReportsView dataVersion={dataVersion} />
          )}

          {activePage === 'profile' && (
            <ProfileView
              user={user}
              onNavigate={handleNavigate}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>
    </div>
  );
}
