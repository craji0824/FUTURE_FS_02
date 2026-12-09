import React, { useMemo, useState } from 'react';
import { Edit2, Eye, Kanban, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import {
  createDealDoc,
  type DealInput,
  deleteDealDoc,
  updateDealDoc,
} from '../services/crmService';
import { DEAL_STAGES, type Deal, type DealStage } from '../types/crm';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatRelativeTime,
  toInputDate,
} from '../utils/formatters';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';

const STAGE_PROBABILITY: Record<DealStage, number> = {
  'New Opportunity': 20,
  Qualification: 40,
  Proposal: 65,
  Negotiation: 80,
  Won: 100,
  Lost: 0,
};

const STAGE_COLOR: Record<DealStage, string> = {
  'New Opportunity': 'text-slate-700 dark:text-slate-300',
  Qualification: 'text-blue-700 dark:text-blue-400',
  Proposal: 'text-indigo-700 dark:text-indigo-400',
  Negotiation: 'text-amber-700 dark:text-amber-400',
  Won: 'text-emerald-700 dark:text-emerald-400',
  Lost: 'text-red-700 dark:text-red-400',
};

const emptyDealForm = (uid: string, name: string): DealInput => ({
  title: '',
  contactId: '',
  contactName: '',
  companyId: '',
  companyName: '',
  value: 0,
  stage: 'New Opportunity',
  expectedCloseDate: toInputDate(new Date(Date.now() + 30 * 86400000)),
  assignedTo: uid,
  assignedToName: name,
  probability: 20,
  description: '',
});

export function DealsPage() {
  const { profile, isManagerOrAdmin } = useAuth();
  const { deals, contacts, companies, teamDirectory, activities, workspaceSettings } = useCrmData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('ALL');
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Deal | null>(null);
  const [form, setForm] = useState<DealInput>(() =>
    emptyDealForm(profile?.uid || '', profile?.displayName || '')
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewing, setViewing] = useState<Deal | null>(null);
  const [deleting, setDeleting] = useState<Deal | null>(null);

  const currency = workspaceSettings.currency;

  const filteredDeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deals.filter((d) => {
      if (repFilter !== 'ALL' && d.assignedTo !== repFilter) return false;
      if (q) {
        const hay = `${d.title} ${d.contactName} ${d.companyName} ${d.assignedToName} ${d.stage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [deals, search, repFilter]);

  const metrics = useMemo(() => {
    const open = filteredDeals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
    const won = filteredDeals.filter((d) => d.stage === 'Won');
    const lost = filteredDeals.filter((d) => d.stage === 'Lost');
    const openVal = open.reduce((s, d) => s + d.value, 0);
    const weightedVal = open.reduce((s, d) => s + d.value * (d.probability / 100), 0);
    const wonVal = won.reduce((s, d) => s + d.value, 0);
    const closedTotal = won.length + lost.length;
    const winRate = closedTotal > 0 ? (won.length / closedTotal) * 100 : 0;
    return { openVal, weightedVal, wonVal, wonCount: won.length, lostCount: lost.length, winRate };
  }, [filteredDeals]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyDealForm(profile?.uid || '', profile?.displayName || ''));
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (d: Deal) => {
    setEditing(d);
    setForm({
      title: d.title,
      contactId: d.contactId,
      contactName: d.contactName,
      companyId: d.companyId,
      companyName: d.companyName,
      value: d.value,
      stage: d.stage,
      expectedCloseDate: d.expectedCloseDate,
      assignedTo: d.assignedTo,
      assignedToName: d.assignedToName,
      probability: d.probability,
      description: d.description,
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.title.trim()) {
      setFormError('Deal Name is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateDealDoc(editing, form, profile, isManagerOrAdmin);
        showToast(`Updated deal "${form.title}".`);
      } else {
        await createDealDoc(form, profile);
        showToast(`Created deal "${form.title}".`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save deal.');
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (deal: Deal, stage: DealStage) => {
    if (!profile || deal.stage === stage) return;
    if (!isManagerOrAdmin && (deal.stage === 'Won' || deal.stage === 'Lost')) {
      showToast('Closed Won or Lost deals can only be changed by a Manager or Admin.', 'error');
      return;
    }
    try {
      await updateDealDoc(
        deal,
        { stage, probability: STAGE_PROBABILITY[stage] },
        profile,
        isManagerOrAdmin
      );
      showToast(`"${deal.title}" moved to ${stage}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stage update failed.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleting || !profile) return;
    setSaving(true);
    try {
      await deleteDealDoc(deleting, profile);
      showToast(`Deleted deal "${deleting.title}".`);
      setDeleting(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const dealHistory = useMemo(
    () => (viewing ? activities.filter((a) => a.entityType === 'deal' && a.entityId === viewing.id) : []),
    [activities, viewing]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Deals &amp; Sales Pipeline</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Drag deals across stages to update forecast revenue and analytics in real time.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          New Deal
        </button>
      </div>

      {/* Pipeline Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Open Pipeline</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(metrics.openVal, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Weighted Forecast</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {formatCurrency(metrics.weightedVal, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Closed Won ({metrics.wonCount})</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(metrics.wonVal, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Win Rate ({metrics.wonCount}W / {metrics.lostCount}L)
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {metrics.winRate.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search deals by name, contact, company..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        {isManagerOrAdmin && (
          <select
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="ALL">All Representatives</option>
            {teamDirectory.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.displayName}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Interactive Kanban Pipeline */}
      {filteredDeals.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title="No deals in pipeline"
          description="Create your first sales opportunity to track stage progression, probability, and forecasted revenue."
          actionLabel="Create First Deal"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-4">
          {DEAL_STAGES.map((stage) => {
            const stageDeals = filteredDeals.filter((d) => d.stage === stage);
            const stageTotal = stageDeals.reduce((s, d) => s + d.value, 0);
            return (
              <div
                key={stage}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!draggingId) return;
                  const target = deals.find((d) => d.id === draggingId);
                  setDraggingId(null);
                  if (target) void handleStageChange(target, stage);
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/50 p-3 flex flex-col min-h-[380px]"
              >
                <div className="pb-2.5 mb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold truncate ${STAGE_COLOR[stage]}`}>
                      {stage}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {stageDeals.length}
                    </span>
                  </div>
                  <p className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                    {formatCompactCurrency(stageTotal, currency)}
                  </p>
                </div>

                <div className="space-y-2.5 flex-1">
                  {stageDeals.map((deal) => (
                    <div
                      key={deal.id}
                      draggable
                      onDragStart={() => setDraggingId(deal.id)}
                      onDragEnd={() => setDraggingId(null)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 cursor-grab active:cursor-grabbing hover:border-blue-500 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setViewing(deal)}
                          className="text-left text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 leading-snug"
                        >
                          {deal.title}
                        </button>
                        <div className="flex items-center shrink-0">
                          <button
                            type="button"
                            onClick={() => openEdit(deal)}
                            title="Edit deal"
                            className="p-1 text-slate-400 hover:text-blue-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          {isManagerOrAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeleting(deal)}
                              title="Delete deal"
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">
                        {deal.companyName || deal.contactName || 'Unlinked account'}
                      </p>

                      <div className="mt-2.5 flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatCurrency(deal.value, currency)}
                        </span>
                        <span className="text-slate-500">{deal.probability}%</span>
                      </div>

                      <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">{deal.assignedToName}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatDate(deal.expectedCloseDate)}
                        </span>
                      </div>

                      {/* Accessible non-drag stage mover */}
                      <div className="mt-2">
                        <select
                          aria-label={`Move ${deal.title} stage`}
                          value={deal.stage}
                          onChange={(e) => void handleStageChange(deal, e.target.value as DealStage)}
                          className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300"
                        >
                          {DEAL_STAGES.map((st) => (
                            <option key={st} value={st}>
                              Stage: {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create/Edit Deal Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Deal' : 'Create New Deal'}
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {formError}
          </div>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Deal Name *
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Associated Contact
              </label>
              <select
                value={form.contactId}
                onChange={(e) => {
                  const c = contacts.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    contactId: e.target.value,
                    contactName: c ? c.fullName : '',
                  });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Select contact (optional)</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Associated Company
              </label>
              <select
                value={form.companyId}
                onChange={(e) => {
                  const comp = companies.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    companyId: e.target.value,
                    companyName: comp ? comp.name : '',
                  });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Select company (optional)</option>
                {companies.map((comp) => (
                  <option key={comp.id} value={comp.id}>
                    {comp.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Deal Value ({currency}) *
              </label>
              <input
                type="number"
                required
                min={0}
                value={form.value}
                onChange={(e) => setForm({ ...form, value: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Deal Stage
              </label>
              <select
                value={form.stage}
                onChange={(e) => {
                  const st = e.target.value as DealStage;
                  setForm({ ...form, stage: st, probability: STAGE_PROBABILITY[st] });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {DEAL_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Probability (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.probability}
                onChange={(e) => setForm({ ...form, probability: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Expected Closing Date
              </label>
              <input
                type="date"
                value={form.expectedCloseDate}
                onChange={(e) => setForm({ ...form, expectedCloseDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            {isManagerOrAdmin && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Assigned Representative
                </label>
                <select
                  value={form.assignedTo}
                  onChange={(e) => {
                    const m = teamDirectory.find((t) => t.uid === e.target.value);
                    setForm({
                      ...form,
                      assignedTo: e.target.value,
                      assignedToName: m?.displayName || profile?.displayName || '',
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
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Deal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Deal Detail & History Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.title || 'Deal Details'}
        subtitle={viewing ? `${viewing.stage} · ${formatCurrency(viewing.value, currency)} (${viewing.probability}%)` : ''}
      >
        {viewing && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Company</p>
                <p className="font-medium mt-0.5">{viewing.companyName || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Contact</p>
                <p className="font-medium mt-0.5">{viewing.contactName || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Assigned Rep</p>
                <p className="font-medium mt-0.5">{viewing.assignedToName}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Expected Close</p>
                <p className="font-mono tabular-nums mt-0.5">{formatDate(viewing.expectedCloseDate)}</p>
              </div>
            </div>
            {viewing.description && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <p className="text-xs text-slate-500 mb-1">Description</p>
                <p className="text-sm text-slate-700 dark:text-slate-300">{viewing.description}</p>
              </div>
            )}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2.5 flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5" />
                Deal Activity History
              </h4>
              {dealHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No history events recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {dealHistory.map((a) => (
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
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete Deal"
        description={`Permanently delete deal "${deleting?.title}" from Firestore?`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
