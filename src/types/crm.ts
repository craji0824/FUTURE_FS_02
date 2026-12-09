export type UserRole = 'Admin' | 'Sales Manager' | 'Sales Representative';
export type AccountStatus = 'Active' | 'Inactive';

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
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal Sent',
  'Negotiation',
  'Converted',
  'Lost',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const PRIORITIES = ['High', 'Medium', 'Low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export const DEAL_STAGES = [
  'New Opportunity',
  'Qualification',
  'Proposal',
  'Negotiation',
  'Won',
  'Lost',
] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

export const TASK_STATUSES = ['Pending', 'In Progress', 'Completed', 'Overdue'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const EVENT_TYPES = ['Meeting', 'Follow-up', 'Call', 'Demo', 'Task Reminder'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export type NotificationType =
  | 'lead_assigned'
  | 'followup_due'
  | 'task_overdue'
  | 'deal_updated'
  | 'deal_won'
  | 'deal_lost'
  | 'team_member';

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  department: string;
  phone: string;
  status: AccountStatus;
  avatarInitials: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface TeamDirectoryEntry {
  id: string;
  uid: string;
  displayName: string;
  role: UserRole;
  department: string;
  status: AccountStatus;
  avatarInitials: string;
  updatedAt?: Date | null;
}

export interface Lead {
  id: string;
  leadCode: string;
  fullName: string;
  email: string;
  phone: string;
  companyName: string;
  jobTitle: string;
  source: LeadSource;
  industry: string;
  location: string;
  status: LeadStatus;
  priority: Priority;
  assignedTo: string;
  assignedToName: string;
  estimatedValue: number;
  lastContactedAt: string;
  nextFollowUpAt: string;
  notes: string;
  ownerId: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface Contact {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  companyId: string;
  companyName: string;
  jobTitle: string;
  address: string;
  associatedLeadId: string;
  ownerId: string;
  ownerName: string;
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface Company {
  id: string;
  name: string;
  industry: string;
  website: string;
  email: string;
  phone: string;
  address: string;
  size: CompanySize;
  annualRevenue: number;
  ownerId: string;
  ownerName: string;
  description: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface Deal {
  id: string;
  title: string;
  contactId: string;
  contactName: string;
  companyId: string;
  companyName: string;
  value: number;
  stage: DealStage;
  expectedCloseDate: string;
  assignedTo: string;
  assignedToName: string;
  probability: number;
  description: string;
  ownerId: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  relatedLeadId: string;
  relatedLeadName: string;
  relatedContactId: string;
  relatedContactName: string;
  assignedTo: string;
  assignedToName: string;
  dueDate: string;
  priority: Priority;
  status: TaskStatus;
  ownerId: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ActivityLog {
  id: string;
  entityType: 'lead' | 'contact' | 'company' | 'deal' | 'task' | 'team';
  entityId: string;
  entityName: string;
  action: string;
  details: string;
  actorId: string;
  actorName: string;
  ownerId: string;
  createdAt?: Date | null;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityType: string;
  relatedEntityId: string;
  isRead: boolean;
  createdBy: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  type: EventType;
  startTime: string;
  endTime: string;
  relatedEntityType: string;
  relatedEntityId: string;
  relatedEntityName: string;
  assignedTo: string;
  assignedToName: string;
  location: string;
  notes: string;
  ownerId: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface WorkspaceSettings {
  id: string;
  scope: 'workspace' | 'user';
  organizationName: string;
  currency: CurrencyCode;
  fiscalYearStart: string;
  defaultLeadSource: string;
  monthlyRevenueTarget: number;
  notificationsEnabled: boolean;
  emailDigestEnabled: boolean;
  themePreference: 'light' | 'dark' | 'system';
  ownerId: string;
  updatedAt?: Date | null;
}
