import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CrmDataProvider } from './context/CrmDataContext';
import { AppLayout } from './layouts/AppLayout';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LeadsPage } from './pages/LeadsPage';
import { ContactsPage } from './pages/ContactsPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { DealsPage } from './pages/DealsPage';
import { TasksPage } from './pages/TasksPage';
import { CalendarPage } from './pages/CalendarPage';
import { ReportsPage } from './pages/ReportsPage';
import { TeamPage } from './pages/TeamPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedApp() {
  const { user, profile, authReady, isManagerOrAdmin, logout } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center space-y-3">
          <div className="h-9 w-9 mx-auto rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-bold text-sm flex items-center justify-center">
            LF
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Loading LeadFlow CRM...
          </p>
        </div>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return <AuthPage />;
  }

  if (profile && profile.status === 'Inactive') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Account Deactivated</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Your LeadFlow CRM account has been deactivated by an administrator. Contact your team admin to restore access.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-sm font-medium text-white"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <CrmDataProvider>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="/leads" element={<LeadsPage />} />
          <Route path="/contacts" element={<ContactsPage />} />
          <Route path="/companies" element={<CompaniesPage />} />
          <Route path="/deals" element={<DealsPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route
            path="/team"
            element={isManagerOrAdmin ? <TeamPage /> : <Navigate to="/" replace />}
          />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </CrmDataProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <ProtectedApp />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
