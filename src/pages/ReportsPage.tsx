import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrmData } from '../context/CrmDataContext';
import { useToast } from '../context/ToastContext';
import { LEAD_SOURCES, LEAD_STATUSES } from '../types/crm';
import {
  exportToCsv,
  formatCompactCurrency,
  formatCurrency,
  toInputDate,
} from '../utils/formatters';

export function ReportsPage() {
  const { theme } = useAuth();
  const { leads, deals, workspaceSettings } = useCrmData();
  const { showToast } = useToast();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const currency = workspaceSettings.currency;

  const filteredLeads = useMemo(() => {
    const s = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const e = endDate ? new Date(`${endDate}T23:59:59`).getTime() : null;
    return leads.filter((l) => {
      const t = l.createdAt?.getTime() ?? Date.now();
      if (s && t < s) return false;
      if (e && t > e) return false;
      return true;
    });
  }, [leads, startDate, endDate]);

  const filteredDeals = useMemo(() => {
    const s = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const e = endDate ? new Date(`${endDate}T23:59:59`).getTime() : null;
    return deals.filter((d) => {
      const t = d.createdAt?.getTime() ?? Date.now();
      if (s && t < s) return false;
      if (e && t > e) return false;
      return true;
    });
  }, [deals, startDate, endDate]);

  // Summary KPIs
  const summary = useMemo(() => {
    const totalLeads = filteredLeads.length;
    const convertedLeads = filteredLeads.filter((l) => l.status === 'Converted').length;
    const conversionRate = totalLeads > 0 ? (convertedLeads / totalLeads) * 100 : 0;
    const wonDeals = filteredDeals.filter((d) => d.stage === 'Won');
    const lostDeals = filteredDeals.filter((d) => d.stage === 'Lost');
    const totalRevenue = wonDeals.reduce((s, d) => s + d.value, 0);
    const avgDealSize = wonDeals.length > 0 ? totalRevenue / wonDeals.length : 0;
    const closureRate =
      wonDeals.length + lostDeals.length > 0
        ? (wonDeals.length / (wonDeals.length + lostDeals.length)) * 100
        : 0;
    return {
      totalLeads,
      convertedLeads,
      conversionRate,
      wonCount: wonDeals.length,
      lostCount: lostDeals.length,
      totalRevenue,
      avgDealSize,
      closureRate,
    };
  }, [filteredLeads, filteredDeals]);

  // Lead Source Performance
  const sourcePerformance = useMemo(
    () =>
      LEAD_SOURCES.map((source) => {
        const items = filteredLeads.filter((l) => l.source === source);
        const converted = items.filter((l) => l.status === 'Converted').length;
        const estimatedValue = items.reduce((s, l) => s + l.estimatedValue, 0);
        return {
          source,
          leads: items.length,
          converted,
          conversionRate: items.length > 0 ? Number(((converted / items.length) * 100).toFixed(1)) : 0,
          estimatedValue,
        };
      }).filter((row) => row.leads > 0),
    [filteredLeads]
  );

  // Lead Conversion Report by Status
  const statusConversion = useMemo(
    () =>
      LEAD_STATUSES.map((status) => ({
        status,
        count: filteredLeads.filter((l) => l.status === status).length,
      })),
    [filteredLeads]
  );

  // Rep Performance Report
  const repPerformance = useMemo(() => {
    const map = new Map<
      string,
      { rep: string; leads: number; convertedLeads: number; wonDeals: number; lostDeals: number; revenue: number; pipeline: number }
    >();
    filteredLeads.forEach((l) => {
      const cur = map.get(l.assignedTo) || {
        rep: l.assignedToName || 'Rep',
        leads: 0,
        convertedLeads: 0,
        wonDeals: 0,
        lostDeals: 0,
        revenue: 0,
        pipeline: 0,
      };
      cur.leads += 1;
      if (l.status === 'Converted') cur.convertedLeads += 1;
      map.set(l.assignedTo, cur);
    });
    filteredDeals.forEach((d) => {
      const cur = map.get(d.assignedTo) || {
        rep: d.assignedToName || 'Rep',
        leads: 0,
        convertedLeads: 0,
        wonDeals: 0,
        lostDeals: 0,
        revenue: 0,
        pipeline: 0,
      };
      if (d.stage === 'Won') {
        cur.wonDeals += 1;
        cur.revenue += d.value;
      } else if (d.stage === 'Lost') {
        cur.lostDeals += 1;
      } else {
        cur.pipeline += d.value;
      }
      map.set(d.assignedTo, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredLeads, filteredDeals]);

  // Monthly Growth Report (6 months)
  const monthlyGrowth = useMemo(() => {
    const buckets: Array<{ key: string; month: string; leads: number; wonDeals: number; revenue: number }> = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        month: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        leads: 0,
        wonDeals: 0,
        revenue: 0,
      });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));
    filteredLeads.forEach((l) => {
      const dt = l.createdAt || new Date();
      const b = map.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
      if (b) b.leads += 1;
    });
    filteredDeals.forEach((d) => {
      if (d.stage !== 'Won') return;
      const dt = d.createdAt || new Date();
      const b = map.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
      if (b) {
        b.wonDeals += 1;
        b.revenue += d.value;
      }
    });
    return buckets;
  }, [filteredLeads, filteredDeals]);

  const handleExportFullReport = () => {
    const rows = repPerformance.map((r) => ({
      Representative: r.rep,
      LeadsAssigned: r.leads,
      LeadsConverted: r.convertedLeads,
      DealsWon: r.wonDeals,
      DealsLost: r.lostDeals,
      ClosedRevenue: r.revenue,
      ActivePipeline: r.pipeline,
    }));
    if (rows.length === 0) {
      showToast('No report records available to download.', 'info');
      return;
    }
    exportToCsv(`leadflow-sales-report-${toInputDate()}.csv`, rows);
    showToast('Sales report exported to CSV.');
  };

  const handleExportSourceReport = () => {
    if (sourcePerformance.length === 0) {
      showToast('No lead source records to export.', 'info');
      return;
    }
    exportToCsv(
      `leadflow-source-report-${toInputDate()}.csv`,
      sourcePerformance.map((s) => ({
        LeadSource: s.source,
        TotalLeads: s.leads,
        ConvertedLeads: s.converted,
        ConversionRatePct: s.conversionRate,
        EstimatedValue: s.estimatedValue,
      }))
    );
    showToast('Lead source report exported to CSV.');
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

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Reports &amp; Analytics</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Dynamic lead generation, conversion, revenue, closure, and rep performance reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="text-xs text-blue-700 dark:text-blue-400 hover:underline px-2"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={handleExportFullReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            Export Sales CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-500"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Total Revenue (Won)</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(summary.totalRevenue, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Lead Conversion Rate</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary.conversionRate.toFixed(1)}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Deal Closure Rate</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {summary.closureRate.toFixed(1)}% ({summary.wonCount}W / {summary.lostCount}L)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Average Deal Size</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(summary.avgDealSize, currency)}
          </p>
        </div>
      </div>

      {/* Charts: Monthly Growth & Lead Conversion */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Monthly Growth &amp; Revenue Report
          </h3>
          <p className="text-xs text-slate-500 mb-4">Closed revenue trajectory over 6 months</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyGrowth}>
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
                <Line type="monotone" dataKey="revenue" name="Won Revenue" stroke="#1d4ed8" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Lead Conversion &amp; Status Breakdown
          </h3>
          <p className="text-xs text-slate-500 mb-4">Count of leads across all lifecycle stages</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusConversion}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="status" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Leads" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tables: Rep Performance + Lead Source Performance */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Sales Representative Performance Report
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="pb-2.5 font-medium">Representative</th>
                  <th className="pb-2.5 font-medium text-right">Leads</th>
                  <th className="pb-2.5 font-medium text-right">Won / Lost</th>
                  <th className="pb-2.5 font-medium text-right">Pipeline</th>
                  <th className="pb-2.5 font-medium text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {repPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                      No representative activity in selected date range.
                    </td>
                  </tr>
                ) : (
                  repPerformance.map((r) => (
                    <tr key={r.rep}>
                      <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">{r.rep}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{r.leads}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">
                        {r.wonDeals} / {r.lostDeals}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatCompactCurrency(r.pipeline, currency)}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(r.revenue, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Lead Source Performance Report
            </h3>
            <button
              type="button"
              onClick={handleExportSourceReport}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline no-print"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="pb-2.5 font-medium">Source</th>
                  <th className="pb-2.5 font-medium text-right">Leads</th>
                  <th className="pb-2.5 font-medium text-right">Converted</th>
                  <th className="pb-2.5 font-medium text-right">Conv. %</th>
                  <th className="pb-2.5 font-medium text-right">Est. Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sourcePerformance.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                      No lead source records in selected date range.
                    </td>
                  </tr>
                ) : (
                  sourcePerformance.map((s) => (
                    <tr key={s.source}>
                      <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">{s.source}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{s.leads}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{s.converted}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{s.conversionRate}%</td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(s.estimatedValue, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
