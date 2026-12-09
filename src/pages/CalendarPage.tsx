import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit2, MapPin, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import {
  type CalendarEventInput,
  createCalendarEventDoc,
  deleteCalendarEventDoc,
  updateCalendarEventDoc,
} from '../services/crmService';
import { EVENT_TYPES, type CalendarEvent, type EventType } from '../types/crm';
import { formatDateTime, toInputDate } from '../utils/formatters';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

type CalendarView = 'month' | 'week' | 'day';

interface UnifiedCalendarItem {
  id: string;
  kind: 'event' | 'task';
  dateKey: string;
  timeLabel: string;
  title: string;
  type: string;
  relatedName: string;
  rawEvent?: CalendarEvent;
}

const emptyEventForm = (uid: string, name: string, dateKey: string): CalendarEventInput => ({
  title: '',
  type: 'Meeting',
  startTime: `${dateKey}T10:00`,
  endTime: `${dateKey}T11:00`,
  relatedEntityType: 'lead',
  relatedEntityId: '',
  relatedEntityName: '',
  assignedTo: uid,
  assignedToName: name,
  location: '',
  notes: '',
});

export function CalendarPage() {
  const { profile, isManagerOrAdmin } = useAuth();
  const { calendarEvents, tasks, leads, contacts, deals, teamDirectory } = useCrmData();
  const { showToast } = useToast();

  const [view, setView] = useState<CalendarView>('month');
  const [cursor, setCursor] = useState(() => new Date());

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [form, setForm] = useState<CalendarEventInput>(() =>
    emptyEventForm(profile?.uid || '', profile?.displayName || '', toInputDate())
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewing, setViewing] = useState<CalendarEvent | null>(null);
  const [deleting, setDeleting] = useState<CalendarEvent | null>(null);

  const unifiedItems = useMemo<UnifiedCalendarItem[]>(() => {
    const evts: UnifiedCalendarItem[] = calendarEvents.map((e) => ({
      id: e.id,
      kind: 'event',
      dateKey: e.startTime.slice(0, 10),
      timeLabel: e.startTime.length >= 16 ? e.startTime.slice(11, 16) : 'All day',
      title: e.title,
      type: e.type,
      relatedName: e.relatedEntityName,
      rawEvent: e,
    }));
    const tsks: UnifiedCalendarItem[] = tasks
      .filter((t) => t.status !== 'Completed' && t.dueDate)
      .map((t) => ({
        id: `task_${t.id}`,
        kind: 'task',
        dateKey: t.dueDate.slice(0, 10),
        timeLabel: 'Task',
        title: t.title,
        type: 'Task Reminder',
        relatedName: t.relatedLeadName || t.relatedContactName,
      }));
    return [...evts, ...tsks].sort((a, b) => a.timeLabel.localeCompare(b.timeLabel));
  }, [calendarEvents, tasks]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, UnifiedCalendarItem[]>();
    unifiedItems.forEach((item) => {
      const list = map.get(item.dateKey) || [];
      list.push(item);
      map.set(item.dateKey, list);
    });
    return map;
  }, [unifiedItems]);

  const navigateCursor = (dir: -1 | 1) => {
    const next = new Date(cursor);
    if (view === 'month') next.setMonth(next.getMonth() + dir);
    else if (view === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setDate(next.getDate() + dir);
    setCursor(next);
  };

  const monthDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const startDate = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + idx);
      return d;
    });
  }, [cursor]);

  const weekDays = useMemo(() => {
    const start = new Date(cursor);
    start.setDate(cursor.getDate() - cursor.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  const headerTitle = useMemo(() => {
    if (view === 'month') {
      return cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    if (view === 'week') {
      const s = weekDays[0];
      const e = weekDays[6];
      return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    return cursor.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }, [cursor, view, weekDays]);

  const openCreate = (dateKey = toInputDate(cursor)) => {
    setEditing(null);
    setForm(emptyEventForm(profile?.uid || '', profile?.displayName || '', dateKey));
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (evt: CalendarEvent) => {
    setViewing(null);
    setEditing(evt);
    setForm({
      title: evt.title,
      type: evt.type,
      startTime: evt.startTime,
      endTime: evt.endTime,
      relatedEntityType: evt.relatedEntityType || 'lead',
      relatedEntityId: evt.relatedEntityId,
      relatedEntityName: evt.relatedEntityName,
      assignedTo: evt.assignedTo,
      assignedToName: evt.assignedToName,
      location: evt.location,
      notes: evt.notes,
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.title.trim() || !form.startTime || !form.endTime) {
      setFormError('Title, Start Time, and End Time are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateCalendarEventDoc(editing, form, isManagerOrAdmin);
        showToast(`Updated event "${form.title}".`);
      } else {
        await createCalendarEventDoc(form, profile);
        showToast(`Scheduled "${form.title}".`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save event.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await deleteCalendarEventDoc(deleting.id);
      showToast(`Deleted event "${deleting.title}".`);
      setDeleting(null);
      setViewing(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const todayKey = toInputDate(new Date());
  const selectedDayKey = toInputDate(cursor);
  const selectedDayItems = itemsByDate.get(selectedDayKey) || [];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => navigateCursor(-1)}
              aria-label="Previous"
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-l-lg"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursor(new Date())}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border-x border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => navigateCursor(1)}
              aria-label="Next"
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-r-lg"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{headerTitle}</h2>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            {(['month', 'week', 'day'] as CalendarView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                  view === v
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Schedule Event
          </button>
        </div>
      </div>

      {/* Month View */}
      {view === 'month' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-xs font-medium text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-2.5 px-3 text-center">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
            {monthDays.map((day) => {
              const key = toInputDate(day);
              const isCurrentMonth = day.getMonth() === cursor.getMonth();
              const isToday = key === todayKey;
              const dayItems = itemsByDate.get(key) || [];
              return (
                <div
                  key={key}
                  onDoubleClick={() => openCreate(key)}
                  className={`min-h-[110px] p-2 ${
                    !isCurrentMonth ? 'bg-slate-50/50 dark:bg-slate-950/40 text-slate-400' : ''
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        isToday
                          ? 'inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-700 text-white font-semibold'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {day.getDate()}
                    </span>
                    <button
                      type="button"
                      onClick={() => openCreate(key)}
                      title={`Add event on ${key}`}
                      className="text-slate-300 hover:text-blue-600 text-xs px-1"
                    >
                      +
                    </button>
                  </div>
                  <div className="space-y-1">
                    {dayItems.slice(0, 3).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.rawEvent) setViewing(item.rawEvent);
                        }}
                        className={`w-full text-left truncate rounded px-1.5 py-1 text-[11px] font-medium ${
                          item.kind === 'task'
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            : 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                        }`}
                      >
                        <span className="font-mono mr-1">{item.timeLabel}</span>
                        {item.title}
                      </button>
                    ))}
                    {dayItems.length > 3 && (
                      <p className="text-[10px] text-slate-400 pl-1">
                        +{dayItems.length - 3} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Week View */}
      {view === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const key = toInputDate(day);
            const isToday = key === todayKey;
            const dayItems = itemsByDate.get(key) || [];
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 min-h-[260px]"
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-xs text-slate-500">
                      {day.toLocaleDateString('en-US', { weekday: 'short' })}
                    </p>
                    <p
                      className={`text-sm font-bold font-mono tabular-nums ${
                        isToday ? 'text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {day.getDate()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreate(key)}
                    className="text-xs text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    + Add
                  </button>
                </div>
                <div className="space-y-2">
                  {dayItems.length === 0 ? (
                    <p className="text-xs text-slate-400">No events</p>
                  ) : (
                    dayItems.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => item.rawEvent && setViewing(item.rawEvent)}
                        className={`rounded-lg border p-2 text-xs ${
                          item.kind === 'task'
                            ? 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 cursor-pointer hover:border-blue-500'
                        }`}
                      >
                        <p className="font-mono text-[11px] text-slate-500">{item.timeLabel} · {item.type}</p>
                        <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{item.title}</p>
                        {item.relatedName && (
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">{item.relatedName}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Day View */}
      {view === 'day' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          {selectedDayItems.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No meetings, calls, or tasks scheduled for this day.
              </p>
              <button
                type="button"
                onClick={() => openCreate(selectedDayKey)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                <Plus className="h-4 w-4" />
                Schedule Follow-up or Meeting
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {selectedDayItems.map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-xs font-mono text-blue-700 dark:text-blue-400">
                      {item.timeLabel} · {item.type}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                      {item.title}
                    </p>
                    {item.relatedName && (
                      <p className="text-xs text-slate-500 mt-0.5">Related: {item.relatedName}</p>
                    )}
                  </div>
                  {item.rawEvent && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(item.rawEvent!)}
                        className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(item.rawEvent!)}
                        className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create/Edit Event Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Calendar Event' : 'Schedule Calendar Event'}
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
                Event Title *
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

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Event Type
              </label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as EventType })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Location / Meeting Link
              </label>
              <input
                type="text"
                maxLength={200}
                placeholder="Zoom, Google Meet, Office..."
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Start Time *
              </label>
              <input
                type="datetime-local"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                End Time *
              </label>
              <input
                type="datetime-local"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Related Record Type
              </label>
              <select
                value={form.relatedEntityType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    relatedEntityType: e.target.value,
                    relatedEntityId: '',
                    relatedEntityName: '',
                  })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="lead">Lead</option>
                <option value="contact">Contact</option>
                <option value="deal">Deal</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Related Record
              </label>
              <select
                value={form.relatedEntityId}
                onChange={(e) => {
                  const id = e.target.value;
                  let name = '';
                  if (form.relatedEntityType === 'lead') {
                    name = leads.find((l) => l.id === id)?.fullName || '';
                  } else if (form.relatedEntityType === 'contact') {
                    name = contacts.find((c) => c.id === id)?.fullName || '';
                  } else {
                    name = deals.find((d) => d.id === id)?.title || '';
                  }
                  setForm({ ...form, relatedEntityId: id, relatedEntityName: name });
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {form.relatedEntityType === 'lead' &&
                  leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.fullName}
                    </option>
                  ))}
                {form.relatedEntityType === 'contact' &&
                  contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                {form.relatedEntityType === 'deal' &&
                  deals.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
              </select>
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
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Notes
            </label>
            <textarea
              rows={3}
              maxLength={1500}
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Event'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Event Details Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.title || 'Event Details'}
        subtitle={viewing ? `${viewing.type} · Assigned to ${viewing.assignedToName}` : ''}
      >
        {viewing && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-500">Starts</p>
                <p className="font-mono tabular-nums mt-0.5">{formatDateTime(viewing.startTime)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Ends</p>
                <p className="font-mono tabular-nums mt-0.5">{formatDateTime(viewing.endTime)}</p>
              </div>
              {viewing.location && (
                <div className="col-span-2 flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  <span>{viewing.location}</span>
                </div>
              )}
              {viewing.relatedEntityName && (
                <div className="col-span-2">
                  <p className="text-xs text-slate-500">Related {viewing.relatedEntityType}</p>
                  <p className="font-medium mt-0.5">{viewing.relatedEntityName}</p>
                </div>
              )}
            </div>
            {viewing.notes && (
              <p className="text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-3">
                {viewing.notes}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => openEdit(viewing)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
              >
                Edit Event
              </button>
              <button
                type="button"
                onClick={() => setDeleting(viewing)}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete Event"
        description={`Delete "${deleting?.title}" from your calendar?`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
