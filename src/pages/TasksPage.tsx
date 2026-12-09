import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Circle,
  Edit2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import {
  createTaskDoc,
  deleteTaskDoc,
  type TaskInput,
  updateTaskDoc,
} from '../services/crmService';
import { PRIORITIES, TASK_STATUSES, type Priority, type TaskItem, type TaskStatus } from '../types/crm';
import { formatDate, isOverdueDate, toInputDate } from '../utils/formatters';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';

const emptyTaskForm = (uid: string, name: string): TaskInput => ({
  title: '',
  description: '',
  relatedLeadId: '',
  relatedLeadName: '',
  relatedContactId: '',
  relatedContactName: '',
  assignedTo: uid,
  assignedToName: name,
  dueDate: toInputDate(new Date(Date.now() + 86400000)),
  priority: 'Medium',
  status: 'Pending',
});

export function TasksPage() {
  const { profile, isManagerOrAdmin } = useAuth();
  const { tasks, leads, contacts, teamDirectory } = useCrmData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [form, setForm] = useState<TaskInput>(() =>
    emptyTaskForm(profile?.uid || '', profile?.displayName || '')
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<TaskItem | null>(null);

  const enrichedTasks = useMemo(
    () =>
      tasks.map((t) => ({
        ...t,
        effectiveStatus:
          t.status !== 'Completed' && isOverdueDate(t.dueDate) ? ('Overdue' as TaskStatus) : t.status,
      })),
    [tasks]
  );

  const overdueCount = useMemo(
    () => enrichedTasks.filter((t) => t.effectiveStatus === 'Overdue').length,
    [enrichedTasks]
  );
  const upcomingCount = useMemo(
    () => enrichedTasks.filter((t) => t.effectiveStatus === 'Pending' || t.effectiveStatus === 'In Progress').length,
    [enrichedTasks]
  );
  const completedCount = useMemo(
    () => enrichedTasks.filter((t) => t.effectiveStatus === 'Completed').length,
    [enrichedTasks]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedTasks.filter((t) => {
      if (statusFilter !== 'ALL' && t.effectiveStatus !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.description} ${t.relatedLeadName} ${t.relatedContactName} ${t.assignedToName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedTasks, search, statusFilter, priorityFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyTaskForm(profile?.uid || '', profile?.displayName || ''));
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (t: TaskItem) => {
    setEditing(t);
    setForm({
      title: t.title,
      description: t.description,
      relatedLeadId: t.relatedLeadId,
      relatedLeadName: t.relatedLeadName,
      relatedContactId: t.relatedContactId,
      relatedContactName: t.relatedContactName,
      assignedTo: t.assignedTo,
      assignedToName: t.assignedToName,
      dueDate: t.dueDate,
      priority: t.priority,
      status: t.status,
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.title.trim() || !form.dueDate) {
      setFormError('Task Title and Due Date are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateTaskDoc(editing, form, profile, isManagerOrAdmin);
        showToast(`Updated task "${form.title}".`);
      } else {
        await createTaskDoc(form, profile);
        showToast(`Created task "${form.title}".`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save task.');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (task: TaskItem) => {
    if (!profile || task.status === 'Completed') return;
    try {
      await updateTaskDoc(task, { status: 'Completed' }, profile, isManagerOrAdmin);
      showToast(`Completed "${task.title}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update task.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleting || !profile) return;
    setSaving(true);
    try {
      await deleteTaskDoc(deleting, profile);
      showToast(`Deleted task "${deleting.title}".`);
      setDeleting(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Tasks &amp; Follow-ups</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track follow-up reminders, deadlines, and team deliverables.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Overdue Tasks</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {overdueCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Upcoming Follow-ups</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {upcomingCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Completed</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {completedCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks by title, lead, contact, assignee..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="ALL">All Statuses</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="ALL">All Priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {/* Tasks List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks match your filters"
          description="Create follow-up tasks linked to leads and contacts so nothing falls through the cracks."
          actionLabel="Create Task"
          onAction={openCreate}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((task) => {
            const isDone = task.status === 'Completed';
            const isOverdue = task.effectiveStatus === 'Overdue';
            return (
              <div
                key={task.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    disabled={isDone}
                    onClick={() => void handleComplete(task)}
                    title={isDone ? 'Completed' : 'Mark as completed'}
                    className={`mt-0.5 shrink-0 ${
                      isDone
                        ? 'text-emerald-600'
                        : 'text-slate-400 hover:text-emerald-600 transition-colors'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-semibold ${
                        isDone
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {task.description}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>Assigned: {task.assignedToName}</span>
                      {task.relatedLeadName && (
                        <>
                          <span>·</span>
                          <span>Lead: {task.relatedLeadName}</span>
                        </>
                      )}
                      {task.relatedContactName && (
                        <>
                          <span>·</span>
                          <span>Contact: {task.relatedContactName}</span>
                        </>
                      )}
                      <span>·</span>
                      <span
                        className={
                          task.priority === 'High'
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : task.priority === 'Medium'
                              ? 'text-amber-700 dark:text-amber-400'
                              : ''
                        }
                      >
                        {task.priority} priority
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-8 sm:pl-0">
                  <div className="text-right">
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-mono tabular-nums ${
                        isOverdue
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : isDone
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isOverdue && <AlertCircle className="h-3.5 w-3.5" />}
                      {formatDate(task.dueDate)}
                    </div>
                    <p className="text-[11px] text-slate-400">{task.effectiveStatus}</p>
                  </div>

                  <div className="flex items-center gap-1">
                    {(!isDone || isManagerOrAdmin) && (
                      <button
                        type="button"
                        onClick={() => openEdit(task)}
                        title="Edit task"
                        className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    )}
                    {(isManagerOrAdmin || task.ownerId === profile?.uid) && (
                      <button
                        type="button"
                        onClick={() => setDeleting(task)}
                        title="Delete task"
                        className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create/Edit Task Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Task' : 'Create Follow-up Task'}
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {formError}
          </div>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Task Title *
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Due Date *
              </label>
              <input
                type="date"
                required
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Priority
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
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {isManagerOrAdmin && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Assigned User
                </label>
                <select
                  value={form.assignedTo}
                  onChange={(e) => {
                    const m = teamDirectory.find((u) => u.uid === e.target.value);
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
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Related Lead
              </label>
              <select
                value={form.relatedLeadId}
                onChange={(e) => {
                  const l = leads.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    relatedLeadId: e.target.value,
                    relatedLeadName: l ? l.fullName : '',
                  });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.fullName} ({l.companyName || l.leadCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Related Contact
              </label>
              <select
                value={form.relatedContactId}
                onChange={(e) => {
                  const c = contacts.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    relatedContactId: e.target.value,
                    relatedContactName: c ? c.fullName : '',
                  });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              maxLength={1500}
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete Task"
        description={`Delete task "${deleting?.title}" from Firestore?`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
