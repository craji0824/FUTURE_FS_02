import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import {
  apiRequest,
  saveWorkspaceSettings,
  updateOwnProfile,
} from '../services/crmService';
import { CURRENCIES, LEAD_SOURCES, type CurrencyCode } from '../types/crm';

export function SettingsPage() {
  const { profile, isAdmin, theme, setThemeMode, refreshAuthAndProfile } = useAuth();
  const { workspaceSettings, workspaceSettingsExists, userSettings } = useCrmData();
  const { showToast } = useToast();

  // Personal Profile State
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [department, setDepartment] = useState(profile?.department || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // User Preferences State
  const [notifEnabled, setNotifEnabled] = useState(userSettings?.notificationsEnabled ?? true);
  const [digestEnabled, setDigestEnabled] = useState(userSettings?.emailDigestEnabled ?? true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Admin Workspace Settings State
  const [orgName, setOrgName] = useState(workspaceSettings.organizationName);
  const [currency, setCurrency] = useState<CurrencyCode>(workspaceSettings.currency);
  const [fiscalStart, setFiscalStart] = useState(workspaceSettings.fiscalYearStart);
  const [defaultSource, setDefaultSource] = useState(workspaceSettings.defaultLeadSource);
  const [monthlyTarget, setMonthlyTarget] = useState(workspaceSettings.monthlyRevenueTarget);
  const [savingWorkspace, setSavingWorkspace] = useState(false);

  // Live Backend API Verification
  const [apiAuthInfo, setApiAuthInfo] = useState<{ role: string; uid: string } | null>(null);
  const [checkingApi, setCheckingApi] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setDepartment(profile.department);
      setPhone(profile.phone);
    }
  }, [profile]);

  useEffect(() => {
    setOrgName(workspaceSettings.organizationName);
    setCurrency(workspaceSettings.currency);
    setFiscalStart(workspaceSettings.fiscalYearStart);
    setDefaultSource(workspaceSettings.defaultLeadSource);
    setMonthlyTarget(workspaceSettings.monthlyRevenueTarget);
  }, [workspaceSettings]);

  useEffect(() => {
    if (userSettings) {
      setNotifEnabled(userSettings.notificationsEnabled);
      setDigestEnabled(userSettings.emailDigestEnabled);
    }
  }, [userSettings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !displayName.trim()) return;
    setSavingProfile(true);
    try {
      await updateOwnProfile(profile.uid, { displayName, department, phone });
      await refreshAuthAndProfile();
      showToast('Your profile has been updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveUserPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSavingPrefs(true);
    try {
      await saveWorkspaceSettings(
        profile.uid,
        'user',
        {
          organizationName: workspaceSettings.organizationName,
          currency: workspaceSettings.currency,
          fiscalYearStart: workspaceSettings.fiscalYearStart,
          defaultLeadSource: workspaceSettings.defaultLeadSource,
          monthlyRevenueTarget: workspaceSettings.monthlyRevenueTarget,
          notificationsEnabled: notifEnabled,
          emailDigestEnabled: digestEnabled,
          themePreference: theme,
        },
        profile.uid,
        Boolean(userSettings)
      );
      showToast('Preferences saved to Firestore.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isAdmin) return;
    setSavingWorkspace(true);
    try {
      await saveWorkspaceSettings(
        'workspace',
        'workspace',
        {
          organizationName: orgName,
          currency,
          fiscalYearStart: fiscalStart,
          defaultLeadSource: defaultSource,
          monthlyRevenueTarget: monthlyTarget,
          notificationsEnabled: true,
          emailDigestEnabled: true,
          themePreference: theme,
        },
        profile.uid,
        workspaceSettingsExists
      );
      showToast('Organization workspace settings updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update workspace settings.', 'error');
    } finally {
      setSavingWorkspace(false);
    }
  };

  const verifyBackendApi = async () => {
    setCheckingApi(true);
    try {
      const res = await apiRequest<{ uid: string; role: string }>('/api/auth/authorization');
      setApiAuthInfo({ uid: res.uid, role: res.role });
      showToast(`Express API verified your Firebase token as ${res.role}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'API check failed.', 'error');
    } finally {
      setCheckingApi(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Settings</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage your account profile, appearance, notifications, and organization configuration.
        </p>
      </div>

      {/* Personal Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Personal Profile</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Signed in as {profile?.email} · Role: {profile?.role}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Display Name *
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Department
            </label>
            <input
              type="text"
              maxLength={80}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Phone
            </label>
            <input
              type="text"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Appearance & Notification Preferences */}
      <form
        onSubmit={handleSaveUserPrefs}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Appearance &amp; Notifications
        </h3>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Color Theme</p>
            <p className="text-xs text-slate-500">Switch between Light and Dark interface modes.</p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
            <button
              type="button"
              onClick={() => setThemeMode('light')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                theme === 'light'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Light
            </button>
            <button
              type="button"
              onClick={() => setThemeMode('dark')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                theme === 'dark'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Dark
            </button>
          </div>
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                In-App Real-Time Alerts
              </p>
              <p className="text-xs text-slate-500">
                Receive alerts when leads are assigned or deals change stage.
              </p>
            </div>
            <input
              type="checkbox"
              checked={notifEnabled}
              onChange={(e) => setNotifEnabled(e.target.checked)}
              className="h-4 w-4 rounded"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Daily Follow-up Summary
              </p>
              <p className="text-xs text-slate-500">
                Include overdue tasks and upcoming follow-up reminders.
              </p>
            </div>
            <input
              type="checkbox"
              checked={digestEnabled}
              onChange={(e) => setDigestEnabled(e.target.checked)}
              className="h-4 w-4 rounded"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPrefs}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {savingPrefs ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Admin Organization Configuration */}
      {isAdmin && (
        <form
          onSubmit={handleSaveWorkspace}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Organization Workspace Configuration (Admin)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes apply to all team members in LeadFlow CRM.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Organization Name
              </label>
              <input
                type="text"
                maxLength={120}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Lead Source
              </label>
              <select
                value={defaultSource}
                onChange={(e) => setDefaultSource(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Monthly Revenue Target ({currency})
              </label>
              <input
                type="number"
                min={0}
                value={monthlyTarget}
                onChange={(e) => setMonthlyTarget(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingWorkspace}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingWorkspace ? 'Saving...' : 'Save Organization Settings'}
            </button>
          </div>
        </form>
      )}

      {/* Backend REST API Authorization Check */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Express REST API &amp; Token Verification
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verify end-to-end Firebase ID token validation against the Node.js/Express backend.
            </p>
            {apiAuthInfo && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Verified on server as {apiAuthInfo.role}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          disabled={checkingApi}
          onClick={() => void verifyBackendApi()}
          className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          {checkingApi ? 'Verifying...' : 'Verify Backend Session'}
        </button>
      </div>
    </div>
  );
}
