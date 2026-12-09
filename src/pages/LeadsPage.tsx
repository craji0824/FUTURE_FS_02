import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit2,
  Eye,
  Kanban,
  Plus,
  Search,
  Table as TableIcon,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import {
  bulkAssignLeads,
  createLeadDoc,
  deleteLeadDoc,
  type LeadInput,
  updateLeadDoc,
} from '../services/crmService';
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  PRIORITIES,
  type Lead,
  type LeadSource,
  type LeadStatus,
  type Priority,
} from '../types/crm';
import {
  exportToCsv,
  formatCurrency,
  formatDate,
  formatRelativeTime,
  parseCsvText,
  toInputDate,
} from '../utils/formatters';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';

const PAGE_SIZE = 10;

const emptyLeadForm = (uid: string, name: string): LeadInput => ({
  fullName: '',
  email: '',
  phone: '',
  companyName: '',
  jobTitle: '',
  source: 'Website',
  industry: '',
  location: '',
  status: 'New',
  priority: 'Medium',
  assignedTo: uid,
  assignedToName: name,
  estimatedValue: 0,
  lastContactedAt: '',
  nextFollowUpAt: toInputDate(new Date(Date.now() + 2 * 86400000)),
  notes: '',
});

const STATUS_TEXT_COLOR: Record<LeadStatus, string> = {
  New: 'text-blue-700 dark:text-blue-400',
  Contacted: 'text-indigo-700 dark:text-indigo-400',
  Qualified: 'text-teal-700 dark:text-teal-400',
  'Proposal Sent': 'text-amber-700 dark:text-amber-400',
  Negotiation: 'text-orange-700 dark:text-orange-400',
  Converted: 'text-emerald-700 dark:text-emerald-400',
  Lost: 'text-red-700 dark:text-red-400',
};

const PRIORITY_TEXT_COLOR: Record<Priority, string> = {
  High: 'text-red-600 dark:text-red-400 font-semibold',
  Medium: 'text-amber-700 dark:text-amber-400 font-medium',
  Low: 'text-slate-500 dark:text-slate-400',
};

export function LeadsPage() {
  const { profile, isManagerOrAdmin } = useAuth();
  const { leads, activities, teamDirectory, workspaceSettings } = useCrmData();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'value_desc' | 'name_asc' | 'followup'>('newest');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAssigneeId, setBulkAssigneeId] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [form, setForm] = useState<LeadInput>(() =>
    emptyLeadForm(profile?.uid || '', profile?.displayName || '')
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewingLead, setViewingLead] = useState<Lead | null>(null);
  const [deletingLead, setDeletingLead] = useState<Lead | null>(null);
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);

  const currency = workspaceSettings.currency;

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = leads.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (sourceFilter !== 'ALL' && l.source !== sourceFilter) return false;
      if (priorityFilter !== 'ALL' && l.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${l.leadCode} ${l.fullName} ${l.email} ${l.companyName} ${l.phone} ${l.location} ${l.assignedToName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'value_desc') sorted.sort((a, b) => b.estimatedValue - a.estimatedValue);
    else if (sortBy === 'name_asc') sorted.sort((a, b) => a.fullName.localeCompare(b.fullName));
    else if (sortBy === 'followup')
      sorted.sort((a, b) => (a.nextFollowUpAt || '9999').localeCompare(b.nextFollowUpAt || '9999'));
    else sorted.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
    return sorted;
  }, [leads, search, statusFilter, sourceFilter, priorityFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedLeads = filteredLeads.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreateModal = () => {
    setEditingLead(null);
    setForm(emptyLeadForm(profile?.uid || '', profile?.displayName || ''));
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (lead: Lead) => {
    setEditingLead(lead);
    setForm({
      fullName: lead.fullName,
      email: lead.email,
      phone: lead.phone,
      companyName: lead.companyName,
      jobTitle: lead.jobTitle,
      source: lead.source,
      industry: lead.industry,
      location: lead.location,
      status: lead.status,
      priority: lead.priority,
      assignedTo: lead.assignedTo,
      assignedToName: lead.assignedToName,
      estimatedValue: lead.estimatedValue,
      lastContactedAt: lead.lastContactedAt,
      nextFollowUpAt: lead.nextFollowUpAt,
      notes: lead.notes,
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.fullName.trim()) {
      setFormError('Full Name is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editingLead) {
        await updateLeadDoc(editingLead, form, profile, isManagerOrAdmin);
        showToast(`Updated lead "${form.fullName}".`);
      } else {
        await createLeadDoc(form, profile);
        showToast(`Created lead "${form.fullName}".`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save lead.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingLead || !profile) return;
    setSaving(true);
    try {
      await deleteLeadDoc(deletingLead, profile);
      showToast(`Deleted lead "${deletingLead.fullName}".`);
      setDeletingLead(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusMove = async (lead: Lead, newStatus: LeadStatus) => {
    if (!profile || lead.status === newStatus) return;
    if (!isManagerOrAdmin && (lead.status === 'Converted' || lead.status === 'Lost')) {
      showToast('Converted or Lost leads can only be reopened by a Manager or Admin.', 'error');
      return;
    }
    try {
      await updateLeadDoc(lead, { status: newStatus }, profile, isManagerOrAdmin);
      showToast(`${lead.fullName} moved to ${newStatus}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to move lead.', 'error');
    }
  };

  const handleBulkAssign = async () => {
    if (!profile || !bulkAssigneeId || selectedIds.length === 0) return;
    const member = teamDirectory.find((m) => m.uid === bulkAssigneeId);
    if (!member) return;
    const targets = leads.filter((l) => selectedIds.includes(l.id));
    try {
      await bulkAssignLeads(targets, member.uid, member.displayName, profile);
      showToast(`Assigned ${targets.length} lead(s) to ${member.displayName}.`);
      setSelectedIds([]);
      setBulkAssigneeId('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bulk assignment failed.', 'error');
    }
  };

  const handleExportCsv = () => {
    if (filteredLeads.length === 0) {
      showToast('No leads to export.', 'info');
      return;
    }
    exportToCsv(
      `leadflow-leads-${toInputDate()}.csv`,
      filteredLeads.map((l) => ({
        LeadID: l.leadCode,
        FullName: l.fullName,
        Email: l.email,
        Phone: l.phone,
        Company: l.companyName,
        JobTitle: l.jobTitle,
        Source: l.source,
        Industry: l.industry,
        Location: l.location,
        Status: l.status,
        Priority: l.priority,
        AssignedTo: l.assignedToName,
        EstimatedValue: l.estimatedValue,
        LastContacted: l.lastContactedAt,
        NextFollowUp: l.nextFollowUpAt,
        Notes: l.notes,
      }))
    );
    showToast(`Exported ${filteredLeads.length} leads to CSV.`);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !profile) return;
    try {
      const text = await file.text();
      const rows = parseCsvText(text);
      if (rows.length === 0) {
        showToast('CSV file contains no valid data rows. Include a header row.', 'error');
        return;
      }
      let imported = 0;
      let skipped = 0;
      for (const r of rows.slice(0, 50)) {
        const fullName = r.fullname || r.name || r.leadname || '';
        if (!fullName.trim()) {
          skipped++;
          continue;
        }
        const sourceRaw = r.source || r.leadsource || 'Website';
        const source = (LEAD_SOURCES.includes(sourceRaw as LeadSource)
          ? sourceRaw
          : 'Other') as LeadSource;
        const statusRaw = r.status || r.leadstatus || 'New';
        const status = (LEAD_STATUSES.includes(statusRaw as LeadStatus)
          ? statusRaw
          : 'New') as LeadStatus;
        const prioRaw = r.priority || r.leadpriority || 'Medium';
        const priority = (PRIORITIES.includes(prioRaw as Priority)
          ? prioRaw
          : 'Medium') as Priority;

        await createLeadDoc(
          {
            fullName,
            email: r.email || '',
            phone: r.phone || r.phonenumber || '',
            companyName: r.company || r.companyname || '',
            jobTitle: r.jobtitle || r.title || '',
            source,
            industry: r.industry || '',
            location: r.location || '',
            status,
            priority,
            assignedTo: profile.uid,
            assignedToName: profile.displayName,
            estimatedValue: Number(r.estimatedvalue || r.value || 0) || 0,
            lastContactedAt: r.lastcontacted || '',
            nextFollowUpAt: r.nextfollowup || '',
            notes: r.notes || '',
          },
          profile
        );
        imported++;
      }
      showToast(
        `Imported ${imported} lead(s) into Firestore${skipped ? ` (${skipped} skipped without Full Name)` : ''}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'CSV import failed.', 'error');
    }
  };

  const leadActivities = useMemo(() => {
    if (!viewingLead) return [];
    return activities.filter((a) => a.entityType === 'lead' && a.entityId === viewingLead.id);
  }, [activities, viewingLead]);

  const toggleSelectAll = () => {
    if (selectedIds.length === pagedLeads.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pagedLeads.map((l) => l.id));
    }
  };

  return (
    <div className="space-y-5">
      {/* Action Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Lead Management</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredLeads.length} lead{filteredLeads.length === 1 ? '' : 's'} matching current filters
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Board
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleImportCsv(e)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add Lead
          </button>
        </div>
      </div>

      {/* Filters & Search Bar */}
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
            placeholder="Search leads by name, ID, email, company, rep..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
        >
          <option value="ALL">All Statuses</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => {
            setSourceFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
        >
          <option value="ALL">All Sources</option>
          {LEAD_SOURCES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
        >
          <option value="ALL">All Priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
        >
          <option value="newest">Sort: Newest</option>
          <option value="value_desc">Sort: Highest Value</option>
          <option value="name_asc">Sort: Name (A–Z)</option>
          <option value="followup">Sort: Next Follow-up</option>
        </select>
      </div>

      {/* Bulk Assignment Bar (Manager/Admin) */}
      {isManagerOrAdmin && selectedIds.length > 0 && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-blue-900 dark:text-blue-200 tabular-nums">
            {selectedIds.length} lead(s) selected
          </span>
          <div className="flex items-center gap-2">
            <select
              value={bulkAssigneeId}
              onChange={(e) => setBulkAssigneeId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            >
              <option value="">Assign selected to...</option>
              {teamDirectory
                .filter((m) => m.status === 'Active')
                .map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} ({m.role})
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!bulkAssigneeId}
              onClick={() => void handleBulkAssign()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Assign
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs text-slate-600 dark:text-slate-300 hover:underline px-2"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Main Content: Table or Kanban */}
      {filteredLeads.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title="No leads found"
          description="Add a new lead or import a CSV spreadsheet to begin tracking prospects through your sales funnel."
          actionLabel="Add First Lead"
          onAction={openCreateModal}
        />
      ) : viewMode === 'table' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400">
                  {isManagerOrAdmin && (
                    <th className="py-3 pl-4 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={pagedLeads.length > 0 && selectedIds.length === pagedLeads.length}
                        onChange={toggleSelectAll}
                        aria-label="Select all leads"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4 font-medium">Lead</th>
                  <th className="py-3 px-4 font-medium">Company &amp; Source</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Priority</th>
                  <th className="py-3 px-4 font-medium">Assigned Rep</th>
                  <th className="py-3 px-4 font-medium text-right">Est. Value</th>
                  <th className="py-3 px-4 font-medium">Next Follow-up</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedLeads.map((lead) => (
                  <tr
                    key={lead.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {isManagerOrAdmin && (
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(lead.id)}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedIds((p) => [...p, lead.id]);
                            else setSelectedIds((p) => p.filter((x) => x !== lead.id));
                          }}
                          aria-label={`Select ${lead.fullName}`}
                        />
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{lead.fullName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {lead.leadCode} · {lead.email || lead.phone || 'No contact'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-900 dark:text-slate-100">{lead.companyName || '—'}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lead.source}
                        {lead.industry ? ` · ${lead.industry}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`text-xs font-semibold ${STATUS_TEXT_COLOR[lead.status]}`}>
                        {lead.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`text-xs ${PRIORITY_TEXT_COLOR[lead.priority]}`}>
                        {lead.priority}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {lead.assignedToName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatCurrency(lead.estimatedValue, currency)}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatDate(lead.nextFollowUpAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingLead(lead)}
                          title="View details"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(lead)}
                          title="Edit lead"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700 dark:hover:text-blue-400"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        {isManagerOrAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeletingLead(lead)}
                            title="Delete lead"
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

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">
                Page {safePage} of {totalPages} ({filteredLeads.length} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Kanban Board View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 overflow-x-auto pb-2">
          {LEAD_STATUSES.map((status) => {
            const colLeads = filteredLeads.filter((l) => l.status === status);
            const colValue = colLeads.reduce((s, l) => s + l.estimatedValue, 0);
            return (
              <div
                key={status}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!draggingLeadId) return;
                  const target = leads.find((l) => l.id === draggingLeadId);
                  setDraggingLeadId(null);
                  if (target) void handleStatusMove(target, status);
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/50 p-3 flex flex-col min-h-[320px]"
              >
                <div className="flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-slate-200 dark:border-slate-800">
                  <span className={`text-xs font-semibold ${STATUS_TEXT_COLOR[status]}`}>
                    {status} ({colLeads.length})
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {formatCurrency(colValue, currency)}
                  </span>
                </div>
                <div className="space-y-2.5 flex-1">
                  {colLeads.map((lead) => (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={() => setDraggingLeadId(lead.id)}
                      onDragEnd={() => setDraggingLeadId(null)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 cursor-grab active:cursor-grabbing hover:border-blue-400 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingLead(lead)}
                          className="text-left text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 truncate"
                        >
                          {lead.fullName}
                        </button>
                        <span className={`text-[11px] shrink-0 ${PRIORITY_TEXT_COLOR[lead.priority]}`}>
                          {lead.priority}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {lead.companyName || lead.email || 'Prospect'}
                      </p>
                      <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                        <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCurrency(lead.estimatedValue, currency)}
                        </span>
                        <span className="text-slate-500 truncate max-w-[110px]">
                          {lead.assignedToName}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Lead Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingLead ? `Edit Lead · ${editingLead.leadCode}` : 'Add New Lead'}
        subtitle="All fields are validated and saved directly to Firebase Firestore."
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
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
                Phone Number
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
                Company Name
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
                Lead Source
              </label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value as LeadSource })}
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
                Industry
              </label>
              <input
                type="text"
                maxLength={80}
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Location
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Lead Status
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as LeadStatus })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Lead Priority
              </label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Estimated Deal Value ({currency})
              </label>
              <input
                type="number"
                min={0}
                max={1000000000}
                value={form.estimatedValue}
                onChange={(e) => setForm({ ...form, estimatedValue: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            {isManagerOrAdmin && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Assigned Representative
                </label>
                <select
                  value={form.assignedTo}
                  onChange={(e) => {
                    const member = teamDirectory.find((m) => m.uid === e.target.value);
                    setForm({
                      ...form,
                      assignedTo: e.target.value,
                      assignedToName: member?.displayName || profile?.displayName || '',
                    });
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {teamDirectory.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Last Contacted Date
              </label>
              <input
                type="date"
                value={form.lastContactedAt}
                onChange={(e) => setForm({ ...form, lastContactedAt: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Next Follow-up Date
              </label>
              <input
                type="date"
                value={form.nextFollowUpAt}
                onChange={(e) => setForm({ ...form, nextFollowUpAt: e.target.value })}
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

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingLead ? 'Save Changes' : 'Create Lead'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Lead Details + Activity History Modal */}
      <Modal
        open={Boolean(viewingLead)}
        onClose={() => setViewingLead(null)}
        title={viewingLead?.fullName || 'Lead Details'}
        subtitle={
          viewingLead
            ? `${viewingLead.leadCode} · ${viewingLead.companyName || 'Individual'} · ${viewingLead.status}`
            : ''
        }
      >
        {viewingLead && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Email</p>
                <p className="font-medium mt-0.5 break-all">{viewingLead.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Phone</p>
                <p className="font-medium mt-0.5">{viewingLead.phone || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Job Title</p>
                <p className="font-medium mt-0.5">{viewingLead.jobTitle || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Source</p>
                <p className="font-medium mt-0.5">{viewingLead.source}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Priority</p>
                <p className={`mt-0.5 ${PRIORITY_TEXT_COLOR[viewingLead.priority]}`}>
                  {viewingLead.priority}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Estimated Value</p>
                <p className="font-mono font-semibold tabular-nums mt-0.5">
                  {formatCurrency(viewingLead.estimatedValue, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Assigned To</p>
                <p className="font-medium mt-0.5">{viewingLead.assignedToName}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Last Contacted</p>
                <p className="font-mono tabular-nums mt-0.5">{formatDate(viewingLead.lastContactedAt)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Next Follow-up</p>
                <p className="font-mono tabular-nums mt-0.5">{formatDate(viewingLead.nextFollowUpAt)}</p>
              </div>
            </div>

            {viewingLead.notes && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <p className="text-xs font-medium text-slate-500 mb-1">Notes</p>
                <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                  {viewingLead.notes}
                </p>
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Activity History
              </p>
              {leadActivities.length === 0 ? (
                <p className="text-xs text-slate-500">No recorded activity for this lead yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {leadActivities.map((a) => (
                    <div key={a.id} className="flex items-start justify-between gap-3 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{a.action}</span>
                        <span className="text-slate-500"> · {a.details}</span>
                        <p className="text-slate-400 mt-0.5">by {a.actorName}</p>
                      </div>
                      <span className="text-slate-400 whitespace-nowrap tabular-nums">
                        {formatRelativeTime(a.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const target = viewingLead;
                  setViewingLead(null);
                  openEditModal(target);
                }}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                Edit Lead
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingLead)}
        title="Delete Lead"
        description={`Are you sure you want to permanently delete "${deletingLead?.fullName}" (${deletingLead?.leadCode}) from Firestore? This cannot be undone.`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingLead(null)}
      />
    </div>
  );
}
