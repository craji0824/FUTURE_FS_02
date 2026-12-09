import React, { useMemo, useState } from 'react';
import { Contact as ContactIcon, Edit2, Eye, Plus, Search, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import {
  type ContactInput,
  createContactDoc,
  deleteContactDoc,
  logActivity,
  updateContactDoc,
} from '../services/crmService';
import type { Contact } from '../types/crm';
import { formatCurrency, formatDate, formatRelativeTime } from '../utils/formatters';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';

const PAGE_SIZE = 10;

const emptyContactForm: ContactInput = {
  fullName: '',
  email: '',
  phone: '',
  companyId: '',
  companyName: '',
  jobTitle: '',
  address: '',
  associatedLeadId: '',
  notes: '',
};

export function ContactsPage() {
  const { profile, isManagerOrAdmin } = useAuth();
  const { contacts, companies, leads, deals, activities, workspaceSettings } = useCrmData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [form, setForm] = useState<ContactInput>(emptyContactForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewing, setViewing] = useState<Contact | null>(null);
  const [commNote, setCommNote] = useState('');
  const [loggingComm, setLoggingComm] = useState(false);
  const [deleting, setDeleting] = useState<Contact | null>(null);

  const currency = workspaceSettings.currency;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (companyFilter !== 'ALL' && c.companyName !== companyFilter) return false;
      if (q) {
        const hay = `${c.fullName} ${c.email} ${c.phone} ${c.companyName} ${c.jobTitle} ${c.ownerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contacts, search, companyFilter]);

  const uniqueCompanies = useMemo(
    () => Array.from(new Set(contacts.map((c) => c.companyName).filter(Boolean))).sort(),
    [contacts]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyContactForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (c: Contact) => {
    setEditing(c);
    setForm({
      fullName: c.fullName,
      email: c.email,
      phone: c.phone,
      companyId: c.companyId,
      companyName: c.companyName,
      jobTitle: c.jobTitle,
      address: c.address,
      associatedLeadId: c.associatedLeadId,
      notes: c.notes,
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.fullName.trim()) {
      setFormError('Contact Name is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateContactDoc(editing, form, profile);
        showToast(`Updated contact "${form.fullName}".`);
      } else {
        await createContactDoc(form, profile);
        showToast(`Added contact "${form.fullName}".`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting || !profile) return;
    setSaving(true);
    try {
      await deleteContactDoc(deleting, profile);
      showToast(`Deleted contact "${deleting.fullName}".`);
      setDeleting(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogComm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewing || !profile || !commNote.trim()) return;
    setLoggingComm(true);
    try {
      await logActivity({
        entityType: 'contact',
        entityId: viewing.id,
        entityName: viewing.fullName,
        action: 'Communication Logged',
        details: commNote.trim(),
        actorId: profile.uid,
        actorName: profile.displayName,
      });
      setCommNote('');
      showToast('Communication logged to contact history.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log note.', 'error');
    } finally {
      setLoggingComm(false);
    }
  };

  const contactDeals = useMemo(
    () => (viewing ? deals.filter((d) => d.contactId === viewing.id || d.contactName === viewing.fullName) : []),
    [deals, viewing]
  );

  const contactHistory = useMemo(
    () => (viewing ? activities.filter((a) => a.entityType === 'contact' && a.entityId === viewing.id) : []),
    [activities, viewing]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Contacts</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {filtered.length} contact{filtered.length === 1 ? '' : 's'}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          Add Contact
        </button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search contacts by name, email, phone, company..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={companyFilter}
          onChange={(e) => {
            setCompanyFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="ALL">All Companies</option>
          {uniqueCompanies.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ContactIcon}
          title="No contacts yet"
          description="Create contacts linked to companies and leads to centralize communication history and deals."
          actionLabel="Add First Contact"
          onAction={openCreate}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">Contact</th>
                  <th className="py-3 px-4 font-medium">Company &amp; Title</th>
                  <th className="py-3 px-4 font-medium">Phone</th>
                  <th className="py-3 px-4 font-medium">Owner</th>
                  <th className="py-3 px-4 font-medium">Created</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.fullName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{c.email || '—'}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-900 dark:text-slate-100">{c.companyName || '—'}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{c.jobTitle || '—'}</p>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {c.phone || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {c.ownerName}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500">
                      {formatDate(c.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewing(c)}
                          title="View profile"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          title="Edit contact"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        {(isManagerOrAdmin || c.ownerId === profile?.uid) && (
                          <button
                            type="button"
                            onClick={() => setDeleting(c)}
                            title="Delete contact"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {safePage} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Contact Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Contact' : 'Add New Contact'}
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
                Contact Name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email
              </label>
              <input
                type="email"
                maxLength={160}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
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
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Job Title
              </label>
              <input
                type="text"
                maxLength={100}
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Company
              </label>
              <select
                value={form.companyId}
                onChange={(e) => {
                  const comp = companies.find((c) => c.id === e.target.value);
                  setForm({
                    ...form,
                    companyId: e.target.value,
                    companyName: comp ? comp.name : form.companyName,
                  });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Select existing company (optional)</option>
                {companies.map((comp) => (
                  <option key={comp.id} value={comp.id}>
                    {comp.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Company Name (Text)
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Associated Lead
              </label>
              <select
                value={form.associatedLeadId}
                onChange={(e) => setForm({ ...form, associatedLeadId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.fullName} ({l.leadCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Address
              </label>
              <input
                type="text"
                maxLength={240}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Notes
            </label>
            <textarea
              rows={3}
              maxLength={2000}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Contact'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Contact Profile, Associated Deals & Communication History Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.fullName || 'Contact Profile'}
        subtitle={viewing ? `${viewing.jobTitle || 'Contact'} · ${viewing.companyName || 'Independent'}` : ''}
      >
        {viewing && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Email</p>
                <p className="font-medium mt-0.5 break-all">{viewing.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Phone</p>
                <p className="font-medium mt-0.5">{viewing.phone || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Address</p>
                <p className="font-medium mt-0.5">{viewing.address || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Contact Owner</p>
                <p className="font-medium mt-0.5">{viewing.ownerName}</p>
              </div>
            </div>

            {viewing.notes && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <p className="text-xs text-slate-500 mb-1">Notes</p>
                <p className="text-sm text-slate-700 dark:text-slate-300">{viewing.notes}</p>
              </div>
            )}

            {/* Associated Deals */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2.5">
                Associated Deals ({contactDeals.length})
              </h4>
              {contactDeals.length === 0 ? (
                <p className="text-xs text-slate-500">No deals linked to this contact.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {contactDeals.map((d) => (
                    <div key={d.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">{d.title}</p>
                        <p className="text-slate-500">{d.stage} · Close {formatDate(d.expectedCloseDate)}</p>
                      </div>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatCurrency(d.value, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Communication History */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2.5">
                Communication History
              </h4>
              <form onSubmit={handleLogComm} className="flex gap-2 mb-4">
                <input
                  type="text"
                  maxLength={500}
                  value={commNote}
                  onChange={(e) => setCommNote(e.target.value)}
                  placeholder="Log a call summary, email update, or meeting note..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={loggingComm || !commNote.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  Log
                </button>
              </form>
              {contactHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No logged communications yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {contactHistory.map((h) => (
                    <div key={h.id} className="flex items-start justify-between gap-3 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{h.action}</span>
                        <span className="text-slate-600 dark:text-slate-300"> — {h.details}</span>
                        <p className="text-slate-400 mt-0.5">{h.actorName}</p>
                      </div>
                      <span className="text-slate-400 whitespace-nowrap tabular-nums">
                        {formatRelativeTime(h.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete Contact"
        description={`Delete contact "${deleting?.fullName}" from Firestore?`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
