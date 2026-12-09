export const LEAD_SOURCES = [
  'Website',
  'Referral',
  'LinkedIn',
  'Cold Outreach',
  'Paid Ads',
  'Event',
  'Partner',
  'Other',
] as const;

export const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal Sent',
  'Negotiation',
  'Converted',
  'Lost',
] as const;

export const PRIORITIES = ['High', 'Medium', 'Low'] as const;

export const COMPANY_SIZES = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '501-1000',
  '1000+',
] as const;

export const DEAL_STAGES = [
  'New Opportunity',
  'Qualification',
  'Proposal',
  'Negotiation',
  'Won',
  'Lost',
] as const;

export const TASK_STATUSES = [
  'Pending',
  'In Progress',
  'Completed',
  'Overdue',
] as const;

export function isSafeDocId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateLeadCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `LD-${new Date().getFullYear()}-${num}`;
}

export function sanitizeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function sanitizeNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof val === 'string' && (allowed as readonly string[]).includes(val)) {
    return val as T;
  }
  return fallback;
}

export function sanitizeUrl(val: unknown, maxLen: number): string {
  const str = sanitizeString(val, maxLen);
  if (!str) return '';
  if (/^https?:\/\//i.test(str)) return str;
  return `https://${str}`.slice(0, maxLen);
}
