import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Database, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import { seedSampleCrmWorkspace } from '../services/crmService';
import { DEAL_STAGES, LEAD_STATUSES } from '../types/crm';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatRelativeTime,
  toInputDate,
} from '../utils/formatters';

type DateRangePreset = 'all' | 'today' | 'week' | 'month' | 'year' | 'custom';

const CHART_COLORS = ['#1d4ed8', '#0f766e', '#2563eb', '#4f46e5', '#d97706', '#0284c7', '#64748b'];

function inDateRange(date: Date | null | undefined, start: Date | null, end: Date | null): boolean {
  if (!start && !end) return true;
  if (!date) return false;
  const t = date.getTime();
  if (start && t < start.getTime()) return false;
  if (end && t > end.getTime()) return false;
  return true;
}

export function DashboardPage() {
  const { profile, theme } = useAuth();
  const { leads, contacts, deals, tasks, activities, workspaceSettings, loading } = useCrmData();
  const { showToast } = useToast();

  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toInputDate(d);
  });
  const [customEnd, setCustomEnd] = useState(() => toInputDate(new Date()));
  const [seeding, setSeeding] = useState(false);

  const currency = workspaceSettings.currency;

  const { rangeStart, rangeEnd } = useMemo(() => {
    const now = new Date();
    if (preset === 'all') return { rangeStart: null, rangeEnd: null };
    if (preset === 'today') {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      const e = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { rangeStart: s, rangeEnd: e };
    }
    if (preset === 'week') {
      const s = new Date(now);
      s.setDate(now.getDate() - 7);
      s.setHours(0, 0, 0, 0);
      return { rangeStart: s, rangeEnd: now };
    }
    if (preset === 'month') {
      const s = new Date(now.getFullYear(), now.getMonth(), 1);
      return { rangeStart: s, rangeEnd: now };
    }
    if (preset === 'year') {
      const s = new Date(now.getFullYear(), 0, 1);
      return { rangeStart: s, rangeEnd: now };
    }
    const s = customStart ? new Date(`${customStart}T00:00:00`) : null;
    const e = customEnd ? new Date(`${customEnd}T23:59:59`) : null;
    return { rangeStart: s, rangeEnd: e };
  }, [preset, customStart, customEnd]);

  const filteredLeads = useMemo(
    () => leads.filter((l) => inDateRange(l.createdAt, rangeStart, rangeEnd)),
    [leads, rangeStart, rangeEnd]
  );
  const filteredContacts = useMemo(
    () => contacts.filter((c) => inDateRange(c.createdAt, rangeStart, rangeEnd)),
    [contacts, rangeStart, rangeEnd]
  );
  const filteredDeals = useMemo(
    () => deals.filter((d) => inDateRange(d.createdAt, rangeStart, rangeEnd)),
    [deals, rangeStart, rangeEnd]
  );
  const filteredTasks = useMemo(
    () => tasks.filter((t) => inDateRange(t.createdAt, rangeStart, rangeEnd)),
    [tasks, rangeStart, rangeEnd]
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const totalLeads = filteredLeads.length;
    const newLeads = filteredLeads.filter((l) => l.status === 'New').length;
    const qualifiedLeads = filteredLeads.filter((l) =>
      ['Qualified', 'Proposal Sent', 'Negotiation', 'Converted'].includes(l.status)
    ).length;
    const convertedLeads = filteredLeads.filter((l) => l.status === 'Converted').length;
    const activeDeals = filteredDeals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost').length;
    const revenueGenerated = filteredDeals
      .filter((d) => d.stage === 'Won')
      .reduce((acc, d) => acc + d.value, 0);
    const conversionRate = totalLeads > 0 ? (convertedLeads / totalLeads) * 100 : 0;
    const pendingFollowUps = filteredTasks.filter((t) => t.status !== 'Completed').length;

    return [
      { label: 'Total Leads', value: totalLeads.toLocaleString(), sub: `${convertedLeads} converted` },
      { label: 'New Leads', value: newLeads.toLocaleString(), sub: 'Awaiting initial outreach' },
      { label: 'Qualified Leads', value: qualifiedLeads.toLocaleString(), sub: 'Active sales funnel' },
      { label: 'Total Contacts', value: filteredContacts.length.toLocaleString(), sub: 'CRM directory' },
      { label: 'Active Deals', value: activeDeals.toLocaleString(), sub: 'Open pipeline opportunities' },
      { label: 'Revenue Generated', value: formatCompactCurrency(revenueGenerated, currency), sub: 'Closed-won deals' },
      { label: 'Conversion Rate', value: `${conversionRate.toFixed(1)}%`, sub: 'Lead to converted ratio' },
      { label: 'Pending Follow-ups', value: pendingFollowUps.toLocaleString(), sub: 'Open tasks & reminders' },
    ];
  }, [filteredLeads, filteredContacts, filteredDeals, filteredTasks, currency]);

  // Monthly Lead Generation & Sales Performance (last 6 months)
  const monthlySeries = useMemo(() => {
    const buckets: Array<{ key: string; month: string; leads: number; wonRevenue: number; pipeline: number }> = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      buckets.push({
        key,
        month: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        leads: 0,
        wonRevenue: 0,
        pipeline: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    filteredLeads.forEach((l) => {
      const dt = l.createdAt || new Date();
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) bucket.leads += 1;
    });
    filteredDeals.forEach((deal) => {
      const dt = deal.createdAt || new Date();
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        if (deal.stage === 'Won') bucket.wonRevenue += deal.value;
        else if (deal.stage !== 'Lost') bucket.pipeline += deal.value;
      }
    });
    return buckets;
  }, [filteredLeads, filteredDeals]);

  // Lead Conversion Funnel
  const funnelData = useMemo(
    () =>
      LEAD_STATUSES.filter((s) => s !== 'Lost').map((status) => ({
        stage: status,
        count: filteredLeads.filter((l) => l.status === status).length,
      })),
    [filteredLeads]
  );

  // Deal Pipeline
  const pipelineData = useMemo(
    () =>
      DEAL_STAGES.map((stage) => {
        const items = filteredDeals.filter((d) => d.stage === stage);
        return {
          stage: stage === 'New Opportunity' ? 'New Opp.' : stage,
          value: items.reduce((s, d) => s + d.value, 0),
          count: items.length,
        };
      }),
    [filteredDeals]
  );

  // Lead Source Distribution
  const sourceData = useMemo(() => {
    const counts = new Map<string, number>();
    filteredLeads.forEach((l) => {
      counts.set(l.source, (counts.get(l.source) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredLeads]);

  // Top-Performing Sales Representatives
  const topReps = useMemo(() => {
    const map = new Map<string, { name: string; wonRevenue: number; wonDeals: number; leadsCount: number }>();
    filteredDeals.forEach((d) => {
      const cur = map.get(d.assignedTo) || {
        name: d.assignedToName || 'Rep',
        wonRevenue: 0,
        wonDeals: 0,
        leadsCount: 0,
      };
      if (d.stage === 'Won') {
        cur.wonRevenue += d.value;
        cur.wonDeals += 1;
      }
      map.set(d.assignedTo, cur);
    });
    filteredLeads.forEach((l) => {
      const cur = map.get(l.assignedTo) || {
        name: l.assignedToName || 'Rep',
        wonRevenue: 0,
        wonDeals: 0,
        leadsCount: 0,
      };
      cur.leadsCount += 1;
      map.set(l.assignedTo, cur);
    });
    return Array.from(map.values())
      .sort((a, b) => b.wonRevenue - a.wonRevenue || b.leadsCount - a.leadsCount)
      .slice(0, 5);
  }, [filteredDeals, filteredLeads]);

  // Upcoming follow-ups from leads
  const upcomingFollowUps = useMemo(
    () =>
      leads
        .filter((l) => l.nextFollowUpAt && l.status !== 'Converted' && l.status !== 'Lost')
        .sort((a, b) => a.nextFollowUpAt.localeCompare(b.nextFollowUpAt))
        .slice(0, 5),
    [leads]
  );

  const pendingTasksList = useMemo(
    () => tasks.filter((t) => t.status !== 'Completed').slice(0, 5),
    [tasks]
  );

  const handleSeed = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      await seedSampleCrmWorkspace(profile);
      showToast('Starter CRM records loaded into Firebase Firestore.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load starter data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const axisColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const gridColor = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
    borderRadius: '8px',
    fontSize: '12px',
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-9 w-72 rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Date Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Sales Performance Overview
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live metrics synced from Firebase Firestore for {profile?.displayName} ({profile?.role})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            {(
              [
                ['all', 'All'],
                ['today', 'Today'],
                ['week', 'This Week'],
                ['month', 'This Month'],
                ['year', 'This Year'],
                ['custom', 'Custom'],
              ] as Array<[DateRangePreset, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  preset === key
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs tabular-nums"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
          )}
        </div>
      </div>

      {/* Optional Empty Workspace Banner */}
      {leads.length === 0 && deals.length === 0 && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Your Firestore workspace is ready
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Add your first lead manually or populate a starter dataset of companies, leads, contacts, deals, tasks, and calendar events directly into Firebase.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeed()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" />
              {seeding ? 'Populating Firestore...' : 'Load Starter CRM Data'}
            </button>
            <Link
              to="/leads"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Lead
            </Link>
          </div>
        </div>
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono tabular-nums">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Lead Generation */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Monthly Lead Generation
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                New leads captured over the last 6 months
              </p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="month" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="leads" name="Leads" fill="#1d4ed8" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue Overview & Sales Performance */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Revenue Overview &amp; Sales Performance
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Closed-won revenue vs open pipeline value
              </p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="month" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(val: unknown) => formatCurrency(Number(val), currency)}
                />
                <Area
                  type="monotone"
                  dataKey="wonRevenue"
                  name="Won Revenue"
                  stroke="#1d4ed8"
                  fill="#1d4ed8"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="pipeline"
                  name="Active Pipeline"
                  stroke="#0f766e"
                  fill="#0f766e"
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Secondary Charts Row: Funnel, Pipeline, Lead Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Lead Conversion Funnel */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Lead Conversion Funnel
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Distribution across active lifecycle stages
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData} layout="vertical" margin={{ left: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="stage" width={92} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Leads" fill="#2563eb" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Deal Pipeline Value */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Deal Pipeline by Stage
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Total value across pipeline stages
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pipelineData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="stage" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(val: unknown) => formatCurrency(Number(val), currency)}
                />
                <Bar dataKey="value" name="Deal Value" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Lead Source Distribution */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Lead Source Distribution
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Acquisition breakdown by channel
          </p>
          {sourceData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-400">
              No lead source data in selected range
            </div>
          ) : (
            <div className="h-60 flex flex-col">
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={sourceData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {sourceData.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pt-2">
                {sourceData.slice(0, 5).map((s, idx) => (
                  <span key={s.name} className="inline-flex items-center gap-1.5 tabular-nums">
                    <span
                      className="h-2 w-2 rounded-xs shrink-0"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    {s.name}: {s.value}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Widgets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        {/* Recent Leads */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Leads</h3>
            <Link to="/leads" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {filteredLeads.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No leads in this period.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLeads.slice(0, 5).map((lead) => (
                <div key={lead.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {lead.fullName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {lead.companyName || 'Individual'} · {lead.status}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    {formatCurrency(lead.estimatedValue, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Follow-ups */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Upcoming Follow-ups</h3>
            <Link to="/calendar" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
              Calendar <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {upcomingFollowUps.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No scheduled follow-ups.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingFollowUps.map((lead) => (
                <div key={lead.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {lead.fullName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {lead.companyName || lead.email} · {lead.priority} priority
                    </p>
                  </div>
                  <span className="text-xs font-mono text-amber-700 dark:text-amber-400 tabular-nums shrink-0">
                    {formatDate(lead.nextFollowUpAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Tasks */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Pending Tasks</h3>
            <Link to="/tasks" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
              Manage <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {pendingTasksList.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">All caught up on tasks.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingTasksList.map((task) => (
                <div key={task.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {task.assignedToName} · {task.status}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      task.status === 'Overdue'
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {formatDate(task.dueDate)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Activities + Top Sales Reps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Activities */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Recent Activities
          </h3>
          {activities.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No activity logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activities.slice(0, 6).map((act) => (
                <div key={act.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {act.action} — <span className="font-normal text-slate-600 dark:text-slate-300">{act.entityName}</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {act.actorName} · {act.details}
                    </p>
                  </div>
                  <span className="text-xs text-slate-400 whitespace-nowrap tabular-nums">
                    {formatRelativeTime(act.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top-Performing Sales Representatives */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Top-Performing Sales Representatives
            </h3>
            <Link to="/reports" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
              Full Report <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {topReps.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No rep performance data yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="pb-2.5 font-medium">Representative</th>
                    <th className="pb-2.5 font-medium text-right">Leads</th>
                    <th className="pb-2.5 font-medium text-right">Deals Won</th>
                    <th className="pb-2.5 font-medium text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {topReps.map((rep) => (
                    <tr key={rep.name}>
                      <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">{rep.name}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {rep.leadsCount}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {rep.wonDeals}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(rep.wonRevenue, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
