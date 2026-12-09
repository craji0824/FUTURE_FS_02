import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Shield, UserCheck, Users, UserX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import {
  addTeamMemberRecord,
  type TeamMemberInput,
  updateTeamMemberRecord,
} from '../services/crmService';
import type { AccountStatus, UserProfile, UserRole } from '../types/crm';
import { formatCurrency } from '../utils/formatters';
import { Modal } from '../components/ui/Modal';

const ROLES: UserRole[] = ['Admin', 'Sales Manager', 'Sales Representative'];

const emptyMemberForm: TeamMemberInput = {
  displayName: '',
  email: '',
  role: 'Sales Representative',
  department: 'Sales',
  phone: '',
  status: 'Active',
};

export function TeamPage() {
  const { profile, isAdmin } = useAuth();
  const { teamUsers, leads, deals, tasks, workspaceSettings } = useCrmData();
  const { showToast } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<TeamMemberInput>(emptyMemberForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const currency = workspaceSettings.currency;

  const memberStats = useMemo(() => {
    const map = new Map<string, { leads: number; openDeals: number; wonRevenue: number; openTasks: number }>();
    leads.forEach((l) => {
      const cur = map.get(l.assignedTo) || { leads: 0, openDeals: 0, wonRevenue: 0, openTasks: 0 };
      cur.leads += 1;
      map.set(l.assignedTo, cur);
    });
    deals.forEach((d) => {
      const cur = map.get(d.assignedTo) || { leads: 0, openDeals: 0, wonRevenue: 0, openTasks: 0 };
      if (d.stage === 'Won') cur.wonRevenue += d.value;
      else if (d.stage !== 'Lost') cur.openDeals += 1;
      map.set(d.assignedTo, cur);
    });
    tasks.forEach((t) => {
      if (t.status === 'Completed') return;
      const cur = map.get(t.assignedTo) || { leads: 0, openDeals: 0, wonRevenue: 0, openTasks: 0 };
      cur.openTasks += 1;
      map.set(t.assignedTo, cur);
    });
    return map;
  }, [leads, deals, tasks]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyMemberForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (m: UserProfile) => {
    setEditing(m);
    setForm({
      displayName: m.displayName,
      email: m.email,
      role: m.role,
      department: m.department,
      phone: m.phone,
      status: m.status,
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isAdmin) return;
    if (!form.displayName.trim() || !form.email.trim()) {
      setFormError('Full Name and Email are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateTeamMemberRecord(editing, form, profile);
        showToast(`Updated team member "${form.displayName}".`);
      } else {
        await addTeamMemberRecord(form, profile);
        showToast(`Added "${form.displayName}" to team directory.`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save team member.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (member: UserProfile) => {
    if (!profile || !isAdmin) return;
    if (member.uid === profile.uid) {
      showToast('You cannot deactivate your own active Admin session.', 'error');
      return;
    }
    const nextStatus: AccountStatus = member.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await updateTeamMemberRecord(member, { status: nextStatus }, profile);
      showToast(`${member.displayName} is now ${nextStatus}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Team Management</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? 'Manage user roles, account status, and team sales performance.'
              : 'Monitor team members, assigned leads, and pipeline performance.'}
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Add Team Member
          </button>
        )}
      </div>

      {/* Role Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Total Team Members</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {teamUsers.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Active Accounts</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {teamUsers.filter((u) => u.status === 'Active').length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Managers &amp; Admins</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {teamUsers.filter((u) => u.role === 'Admin' || u.role === 'Sales Manager').length}
          </p>
        </div>
      </div>

      {/* Team Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500">
                <th className="py-3 px-4 font-medium">Member</th>
                <th className="py-3 px-4 font-medium">Role &amp; Department</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Leads</th>
                <th className="py-3 px-4 font-medium text-right">Open Deals</th>
                <th className="py-3 px-4 font-medium text-right">Open Tasks</th>
                <th className="py-3 px-4 font-medium text-right">Won Revenue</th>
                {isAdmin && <th className="py-3 px-4 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {teamUsers.map((m) => {
                const stats = memberStats.get(m.uid) || {
                  leads: 0,
                  openDeals: 0,
                  wonRevenue: 0,
                  openTasks: 0,
                };
                return (
                  <tr key={m.uid} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                          {m.avatarInitials}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {m.displayName}
                            {m.uid === profile?.uid && (
                              <span className="ml-1.5 text-xs text-slate-400">(You)</span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500 truncate">{m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                        {m.role === 'Admin' && <Shield className="h-3.5 w-3.5 text-blue-700" />}
                        {m.role}
                      </p>
                      <p className="text-xs text-slate-500">{m.department || 'Sales'}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          m.status === 'Active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{stats.leads}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{stats.openDeals}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{stats.openTasks}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(stats.wonRevenue, currency)}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            title="Edit member & role"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          {m.uid !== profile?.uid && (
                            <button
                              type="button"
                              onClick={() => void handleToggleStatus(m)}
                              title={m.status === 'Active' ? 'Deactivate account' : 'Activate account'}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {m.status === 'Active' ? (
                                <UserX className="h-4 w-4 text-red-600" />
                              ) : (
                                <UserCheck className="h-4 w-4 text-emerald-600" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {teamUsers.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="py-10 text-center text-xs text-slate-400">
                    <Users className="h-6 w-6 mx-auto mb-2 text-slate-300" />
                    No team members found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Team Member Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Team Member' : 'Add Team Member'}
        subtitle="Role permissions are enforced directly by Firestore Security Rules and backend APIs."
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {formError}
          </div>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                maxLength={160}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Role
              </label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Account Status
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as AccountStatus })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Department
              </label>
              <input
                type="text"
                maxLength={80}
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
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
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
