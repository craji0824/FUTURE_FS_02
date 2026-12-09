import {
  Timestamp,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import type {
  AccountStatus,
  CalendarEvent,
  Company,
  CompanySize,
  Contact,
  CurrencyCode,
  Deal,
  DealStage,
  EventType,
  Lead,
  LeadSource,
  LeadStatus,
  NotificationType,
  Priority,
  TaskItem,
  TaskStatus,
  UserProfile,
  UserRole,
  WorkspaceSettings,
} from '../types/crm';
import { getInitials } from '../utils/formatters';

function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function clampStr(v: string | undefined | null, max: number): string {
  return (v ?? '').trim().slice(0, max);
}

function clampNum(v: number | string | undefined | null, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function toDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error || `Request failed with status ${res.status}`);
  }
  return body as T;
}

export async function logActivity(params: {
  entityType: 'lead' | 'contact' | 'company' | 'deal' | 'task' | 'team';
  entityId: string;
  entityName: string;
  action: string;
  details: string;
  actorId: string;
  actorName: string;
}) {
  const id = genId('act');
  try {
    await setDoc(doc(db, 'activities', id), {
      entityType: params.entityType,
      entityId: clampStr(params.entityId, 128),
      entityName: clampStr(params.entityName, 160) || 'Record',
      action: clampStr(params.action, 120) || 'Updated',
      details: clampStr(params.details, 1000),
      actorId: params.actorId,
      actorName: clampStr(params.actorName, 100) || 'User',
      ownerId: params.actorId,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log skipped:', err);
  }
}

export async function createNotification(params: {
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityType: string;
  relatedEntityId: string;
  createdBy: string;
}) {
  const id = genId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      recipientId: params.recipientId,
      type: params.type,
      title: clampStr(params.title, 140) || 'Notification',
      message: clampStr(params.message, 600) || 'CRM update',
      relatedEntityType: clampStr(params.relatedEntityType, 40),
      relatedEntityId: clampStr(params.relatedEntityId, 128),
      isRead: false,
      createdBy: params.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notification creation skipped:', err);
  }
}

export async function markNotificationRead(id: string) {
  try {
    await updateDoc(doc(db, 'notifications', id), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(ids: string[]) {
  if (ids.length === 0) return;
  try {
    const batch = writeBatch(db);
    ids.slice(0, 100).forEach((id) => {
      batch.update(doc(db, 'notifications', id), {
        isRead: true,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// ==================== LEADS ====================
export interface LeadInput {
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
}

export async function createLeadDoc(input: LeadInput, actor: UserProfile): Promise<string> {
  const id = genId('lead');
  const leadCode = `LD-${Math.floor(10000 + Math.random() * 89999)}`;
  const assignedTo = input.assignedTo || actor.uid;
  const assignedToName = clampStr(input.assignedToName || actor.displayName, 100) || actor.displayName;
  try {
    await setDoc(doc(db, 'leads', id), {
      leadCode,
      fullName: clampStr(input.fullName, 120),
      email: clampStr(input.email, 160),
      phone: clampStr(input.phone, 40),
      companyName: clampStr(input.companyName, 120),
      jobTitle: clampStr(input.jobTitle, 100),
      source: input.source,
      industry: clampStr(input.industry, 80),
      location: clampStr(input.location, 120),
      status: input.status,
      priority: input.priority,
      assignedTo,
      assignedToName,
      estimatedValue: clampNum(input.estimatedValue, 0, 1000000000),
      lastContactedAt: clampStr(input.lastContactedAt, 40),
      nextFollowUpAt: clampStr(input.nextFollowUpAt, 40),
      notes: clampStr(input.notes, 2000),
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      entityType: 'lead',
      entityId: id,
      entityName: input.fullName,
      action: 'Lead Created',
      details: `${leadCode} added from ${input.source} (${input.status})`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
    if (assignedTo !== actor.uid || actor.role === 'Admin') {
      await createNotification({
        recipientId: assignedTo,
        type: 'lead_assigned',
        title: 'New Lead Assigned',
        message: `${input.fullName} (${input.companyName || 'Prospect'}) has been assigned to you.`,
        relatedEntityType: 'lead',
        relatedEntityId: id,
        createdBy: actor.uid,
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leads/${id}`);
  }
}

export async function updateLeadDoc(
  lead: Lead,
  updates: Partial<LeadInput>,
  actor: UserProfile,
  canAssign: boolean
) {
  const payload: Record<string, unknown> = {
    fullName: clampStr(updates.fullName ?? lead.fullName, 120),
    email: clampStr(updates.email ?? lead.email, 160),
    phone: clampStr(updates.phone ?? lead.phone, 40),
    companyName: clampStr(updates.companyName ?? lead.companyName, 120),
    jobTitle: clampStr(updates.jobTitle ?? lead.jobTitle, 100),
    source: updates.source ?? lead.source,
    industry: clampStr(updates.industry ?? lead.industry, 80),
    location: clampStr(updates.location ?? lead.location, 120),
    status: updates.status ?? lead.status,
    priority: updates.priority ?? lead.priority,
    estimatedValue: clampNum(updates.estimatedValue ?? lead.estimatedValue, 0, 1000000000),
    lastContactedAt: clampStr(updates.lastContactedAt ?? lead.lastContactedAt, 40),
    nextFollowUpAt: clampStr(updates.nextFollowUpAt ?? lead.nextFollowUpAt, 40),
    notes: clampStr(updates.notes ?? lead.notes, 2000),
    updatedAt: serverTimestamp(),
  };

  const reassigned =
    canAssign && updates.assignedTo && updates.assignedTo !== lead.assignedTo;
  if (canAssign && updates.assignedTo) {
    payload.assignedTo = updates.assignedTo;
    payload.assignedToName = clampStr(updates.assignedToName || lead.assignedToName, 100);
  }

  try {
    await updateDoc(doc(db, 'leads', lead.id), payload);
    const changes: string[] = [];
    if (updates.status && updates.status !== lead.status) {
      changes.push(`Status: ${lead.status} → ${updates.status}`);
    }
    if (reassigned) {
      changes.push(`Assigned to ${payload.assignedToName}`);
    }
    await logActivity({
      entityType: 'lead',
      entityId: lead.id,
      entityName: String(payload.fullName),
      action: 'Lead Updated',
      details: changes.length ? changes.join(' · ') : 'Lead details updated',
      actorId: actor.uid,
      actorName: actor.displayName,
    });
    if (reassigned && typeof payload.assignedTo === 'string') {
      await createNotification({
        recipientId: payload.assignedTo,
        type: 'lead_assigned',
        title: 'Lead Reassigned to You',
        message: `${String(payload.fullName)} was assigned to you by ${actor.displayName}.`,
        relatedEntityType: 'lead',
        relatedEntityId: lead.id,
        createdBy: actor.uid,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
  }
}

export async function bulkAssignLeads(
  leads: Lead[],
  assigneeId: string,
  assigneeName: string,
  actor: UserProfile
) {
  try {
    const batch = writeBatch(db);
    leads.forEach((lead) => {
      batch.update(doc(db, 'leads', lead.id), {
        assignedTo: assigneeId,
        assignedToName: clampStr(assigneeName, 100),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    await createNotification({
      recipientId: assigneeId,
      type: 'lead_assigned',
      title: `${leads.length} Leads Assigned`,
      message: `${actor.displayName} assigned ${leads.length} lead(s) to you.`,
      relatedEntityType: 'lead',
      relatedEntityId: leads[0]?.id || '',
      createdBy: actor.uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'leads');
  }
}

export async function deleteLeadDoc(lead: Lead, actor: UserProfile) {
  try {
    await deleteDoc(doc(db, 'leads', lead.id));
    await logActivity({
      entityType: 'lead',
      entityId: lead.id,
      entityName: lead.fullName,
      action: 'Lead Deleted',
      details: `Removed ${lead.leadCode} (${lead.companyName || 'No company'})`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `leads/${lead.id}`);
  }
}

// ==================== CONTACTS ====================
export interface ContactInput {
  fullName: string;
  email: string;
  phone: string;
  companyId: string;
  companyName: string;
  jobTitle: string;
  address: string;
  associatedLeadId: string;
  notes: string;
}

export async function createContactDoc(input: ContactInput, actor: UserProfile): Promise<string> {
  const id = genId('contact');
  try {
    await setDoc(doc(db, 'contacts', id), {
      fullName: clampStr(input.fullName, 120),
      email: clampStr(input.email, 160),
      phone: clampStr(input.phone, 40),
      companyId: clampStr(input.companyId, 128),
      companyName: clampStr(input.companyName, 120),
      jobTitle: clampStr(input.jobTitle, 100),
      address: clampStr(input.address, 240),
      associatedLeadId: clampStr(input.associatedLeadId, 128),
      ownerId: actor.uid,
      ownerName: clampStr(actor.displayName, 100),
      notes: clampStr(input.notes, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      entityType: 'contact',
      entityId: id,
      entityName: input.fullName,
      action: 'Contact Created',
      details: `${input.jobTitle || 'Contact'} at ${input.companyName || 'Independent'}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `contacts/${id}`);
  }
}

export async function updateContactDoc(
  contact: Contact,
  updates: Partial<ContactInput>,
  actor: UserProfile
) {
  try {
    await updateDoc(doc(db, 'contacts', contact.id), {
      fullName: clampStr(updates.fullName ?? contact.fullName, 120),
      email: clampStr(updates.email ?? contact.email, 160),
      phone: clampStr(updates.phone ?? contact.phone, 40),
      companyId: clampStr(updates.companyId ?? contact.companyId, 128),
      companyName: clampStr(updates.companyName ?? contact.companyName, 120),
      jobTitle: clampStr(updates.jobTitle ?? contact.jobTitle, 100),
      address: clampStr(updates.address ?? contact.address, 240),
      associatedLeadId: clampStr(updates.associatedLeadId ?? contact.associatedLeadId, 128),
      ownerName: clampStr(contact.ownerName || actor.displayName, 100),
      notes: clampStr(updates.notes ?? contact.notes, 2000),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      entityType: 'contact',
      entityId: contact.id,
      entityName: clampStr(updates.fullName ?? contact.fullName, 120),
      action: 'Contact Updated',
      details: 'Updated contact details',
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contacts/${contact.id}`);
  }
}

export async function deleteContactDoc(contact: Contact, actor: UserProfile) {
  try {
    await deleteDoc(doc(db, 'contacts', contact.id));
    await logActivity({
      entityType: 'contact',
      entityId: contact.id,
      entityName: contact.fullName,
      action: 'Contact Deleted',
      details: `Deleted contact ${contact.fullName}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `contacts/${contact.id}`);
  }
}

// ==================== COMPANIES ====================
export interface CompanyInput {
  name: string;
  industry: string;
  website: string;
  email: string;
  phone: string;
  address: string;
  size: CompanySize;
  annualRevenue: number;
  description: string;
}

export async function createCompanyDoc(input: CompanyInput, actor: UserProfile): Promise<string> {
  const id = genId('company');
  try {
    await setDoc(doc(db, 'companies', id), {
      name: clampStr(input.name, 140),
      industry: clampStr(input.industry, 80),
      website: clampStr(input.website, 200),
      email: clampStr(input.email, 160),
      phone: clampStr(input.phone, 40),
      address: clampStr(input.address, 240),
      size: input.size,
      annualRevenue: clampNum(input.annualRevenue, 0, 1000000000000),
      ownerId: actor.uid,
      ownerName: clampStr(actor.displayName, 100),
      description: clampStr(input.description, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      entityType: 'company',
      entityId: id,
      entityName: input.name,
      action: 'Company Created',
      details: `${input.industry || 'General'} · ${input.size} employees`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `companies/${id}`);
  }
}

export async function updateCompanyDoc(
  company: Company,
  updates: Partial<CompanyInput>,
  actor: UserProfile
) {
  try {
    await updateDoc(doc(db, 'companies', company.id), {
      name: clampStr(updates.name ?? company.name, 140),
      industry: clampStr(updates.industry ?? company.industry, 80),
      website: clampStr(updates.website ?? company.website, 200),
      email: clampStr(updates.email ?? company.email, 160),
      phone: clampStr(updates.phone ?? company.phone, 40),
      address: clampStr(updates.address ?? company.address, 240),
      size: updates.size ?? company.size,
      annualRevenue: clampNum(updates.annualRevenue ?? company.annualRevenue, 0, 1000000000000),
      ownerName: clampStr(company.ownerName || actor.displayName, 100),
      description: clampStr(updates.description ?? company.description, 2000),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      entityType: 'company',
      entityId: company.id,
      entityName: clampStr(updates.name ?? company.name, 140),
      action: 'Company Updated',
      details: 'Updated company profile',
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `companies/${company.id}`);
  }
}

export async function deleteCompanyDoc(company: Company, actor: UserProfile) {
  try {
    await deleteDoc(doc(db, 'companies', company.id));
    await logActivity({
      entityType: 'company',
      entityId: company.id,
      entityName: company.name,
      action: 'Company Deleted',
      details: `Removed company account ${company.name}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `companies/${company.id}`);
  }
}

// ==================== DEALS ====================
export interface DealInput {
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
}

export async function createDealDoc(input: DealInput, actor: UserProfile): Promise<string> {
  const id = genId('deal');
  const assignedTo = input.assignedTo || actor.uid;
  const assignedToName = clampStr(input.assignedToName || actor.displayName, 100) || actor.displayName;
  try {
    await setDoc(doc(db, 'deals', id), {
      title: clampStr(input.title, 140),
      contactId: clampStr(input.contactId, 128),
      contactName: clampStr(input.contactName, 120),
      companyId: clampStr(input.companyId, 128),
      companyName: clampStr(input.companyName, 140),
      value: clampNum(input.value, 0, 1000000000),
      stage: input.stage,
      expectedCloseDate: clampStr(input.expectedCloseDate, 40),
      assignedTo,
      assignedToName,
      probability: clampNum(input.probability, 0, 100),
      description: clampStr(input.description, 2000),
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      entityType: 'deal',
      entityId: id,
      entityName: input.title,
      action: 'Deal Created',
      details: `$${Math.round(input.value).toLocaleString()} · Stage: ${input.stage}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `deals/${id}`);
  }
}

export async function updateDealDoc(
  deal: Deal,
  updates: Partial<DealInput>,
  actor: UserProfile,
  canAssign: boolean
) {
  const nextStage = updates.stage ?? deal.stage;
  const payload: Record<string, unknown> = {
    title: clampStr(updates.title ?? deal.title, 140),
    contactId: clampStr(updates.contactId ?? deal.contactId, 128),
    contactName: clampStr(updates.contactName ?? deal.contactName, 120),
    companyId: clampStr(updates.companyId ?? deal.companyId, 128),
    companyName: clampStr(updates.companyName ?? deal.companyName, 140),
    value: clampNum(updates.value ?? deal.value, 0, 1000000000),
    stage: nextStage,
    expectedCloseDate: clampStr(updates.expectedCloseDate ?? deal.expectedCloseDate, 40),
    probability: clampNum(
      updates.probability ??
        (nextStage === 'Won' ? 100 : nextStage === 'Lost' ? 0 : deal.probability),
      0,
      100
    ),
    description: clampStr(updates.description ?? deal.description, 2000),
    updatedAt: serverTimestamp(),
  };

  if (canAssign && updates.assignedTo) {
    payload.assignedTo = updates.assignedTo;
    payload.assignedToName = clampStr(updates.assignedToName || deal.assignedToName, 100);
  }

  try {
    await updateDoc(doc(db, 'deals', deal.id), payload);
    const stageChanged = nextStage !== deal.stage;
    await logActivity({
      entityType: 'deal',
      entityId: deal.id,
      entityName: String(payload.title),
      action: stageChanged ? `Deal Moved to ${nextStage}` : 'Deal Updated',
      details: stageChanged
        ? `${deal.stage} → ${nextStage} ($${Math.round(Number(payload.value)).toLocaleString()})`
        : 'Deal details updated',
      actorId: actor.uid,
      actorName: actor.displayName,
    });

    if (stageChanged) {
      const notifType: NotificationType =
        nextStage === 'Won' ? 'deal_won' : nextStage === 'Lost' ? 'deal_lost' : 'deal_updated';
      await createNotification({
        recipientId: deal.assignedTo,
        type: notifType,
        title:
          nextStage === 'Won'
            ? 'Deal Closed Won'
            : nextStage === 'Lost'
              ? 'Deal Marked Lost'
              : 'Deal Stage Updated',
        message: `${String(payload.title)} moved from ${deal.stage} to ${nextStage}.`,
        relatedEntityType: 'deal',
        relatedEntityId: deal.id,
        createdBy: actor.uid,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deals/${deal.id}`);
  }
}

export async function deleteDealDoc(deal: Deal, actor: UserProfile) {
  try {
    await deleteDoc(doc(db, 'deals', deal.id));
    await logActivity({
      entityType: 'deal',
      entityId: deal.id,
      entityName: deal.title,
      action: 'Deal Deleted',
      details: `Removed deal ${deal.title}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `deals/${deal.id}`);
  }
}

// ==================== TASKS ====================
export interface TaskInput {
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
}

export async function createTaskDoc(input: TaskInput, actor: UserProfile): Promise<string> {
  const id = genId('task');
  const assignedTo = input.assignedTo || actor.uid;
  const assignedToName = clampStr(input.assignedToName || actor.displayName, 100) || actor.displayName;
  try {
    await setDoc(doc(db, 'tasks', id), {
      title: clampStr(input.title, 160),
      description: clampStr(input.description, 1500),
      relatedLeadId: clampStr(input.relatedLeadId, 128),
      relatedLeadName: clampStr(input.relatedLeadName, 120),
      relatedContactId: clampStr(input.relatedContactId, 128),
      relatedContactName: clampStr(input.relatedContactName, 120),
      assignedTo,
      assignedToName,
      dueDate: clampStr(input.dueDate, 40),
      priority: input.priority,
      status: input.status,
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      entityType: 'task',
      entityId: id,
      entityName: input.title,
      action: 'Task Created',
      details: `Due ${input.dueDate} · Priority: ${input.priority}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
    if (assignedTo !== actor.uid) {
      await createNotification({
        recipientId: assignedTo,
        type: 'followup_due',
        title: 'New Task Assigned',
        message: `${input.title} (due ${input.dueDate}) assigned to you by ${actor.displayName}.`,
        relatedEntityType: 'task',
        relatedEntityId: id,
        createdBy: actor.uid,
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tasks/${id}`);
  }
}

export async function updateTaskDoc(
  task: TaskItem,
  updates: Partial<TaskInput>,
  actor: UserProfile,
  canAssign: boolean
) {
  const payload: Record<string, unknown> = {
    title: clampStr(updates.title ?? task.title, 160),
    description: clampStr(updates.description ?? task.description, 1500),
    relatedLeadId: clampStr(updates.relatedLeadId ?? task.relatedLeadId, 128),
    relatedLeadName: clampStr(updates.relatedLeadName ?? task.relatedLeadName, 120),
    relatedContactId: clampStr(updates.relatedContactId ?? task.relatedContactId, 128),
    relatedContactName: clampStr(updates.relatedContactName ?? task.relatedContactName, 120),
    dueDate: clampStr(updates.dueDate ?? task.dueDate, 40),
    priority: updates.priority ?? task.priority,
    status: updates.status ?? task.status,
    updatedAt: serverTimestamp(),
  };
  if (canAssign && updates.assignedTo) {
    payload.assignedTo = updates.assignedTo;
    payload.assignedToName = clampStr(updates.assignedToName || task.assignedToName, 100);
  }
  try {
    await updateDoc(doc(db, 'tasks', task.id), payload);
    await logActivity({
      entityType: 'task',
      entityId: task.id,
      entityName: String(payload.title),
      action: updates.status === 'Completed' ? 'Task Completed' : 'Task Updated',
      details: `Status: ${String(payload.status)} · Due ${String(payload.dueDate)}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
  }
}

export async function deleteTaskDoc(task: TaskItem, actor: UserProfile) {
  try {
    await deleteDoc(doc(db, 'tasks', task.id));
    await logActivity({
      entityType: 'task',
      entityId: task.id,
      entityName: task.title,
      action: 'Task Deleted',
      details: `Deleted task ${task.title}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tasks/${task.id}`);
  }
}

// ==================== CALENDAR EVENTS ====================
export interface CalendarEventInput {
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
}

export async function createCalendarEventDoc(
  input: CalendarEventInput,
  actor: UserProfile
): Promise<string> {
  const id = genId('evt');
  const assignedTo = input.assignedTo || actor.uid;
  const assignedToName = clampStr(input.assignedToName || actor.displayName, 100) || actor.displayName;
  try {
    await setDoc(doc(db, 'calendarEvents', id), {
      title: clampStr(input.title, 160),
      type: input.type,
      startTime: clampStr(input.startTime, 40),
      endTime: clampStr(input.endTime, 40),
      relatedEntityType: clampStr(input.relatedEntityType, 40),
      relatedEntityId: clampStr(input.relatedEntityId, 128),
      relatedEntityName: clampStr(input.relatedEntityName, 140),
      assignedTo,
      assignedToName,
      location: clampStr(input.location, 200),
      notes: clampStr(input.notes, 1500),
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `calendarEvents/${id}`);
  }
}

export async function updateCalendarEventDoc(
  event: CalendarEvent,
  updates: Partial<CalendarEventInput>,
  canAssign: boolean
) {
  const payload: Record<string, unknown> = {
    title: clampStr(updates.title ?? event.title, 160),
    type: updates.type ?? event.type,
    startTime: clampStr(updates.startTime ?? event.startTime, 40),
    endTime: clampStr(updates.endTime ?? event.endTime, 40),
    relatedEntityType: clampStr(updates.relatedEntityType ?? event.relatedEntityType, 40),
    relatedEntityId: clampStr(updates.relatedEntityId ?? event.relatedEntityId, 128),
    relatedEntityName: clampStr(updates.relatedEntityName ?? event.relatedEntityName, 140),
    location: clampStr(updates.location ?? event.location, 200),
    notes: clampStr(updates.notes ?? event.notes, 1500),
    updatedAt: serverTimestamp(),
  };
  if (canAssign && updates.assignedTo) {
    payload.assignedTo = updates.assignedTo;
    payload.assignedToName = clampStr(updates.assignedToName || event.assignedToName, 100);
  }
  try {
    await updateDoc(doc(db, 'calendarEvents', event.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `calendarEvents/${event.id}`);
  }
}

export async function deleteCalendarEventDoc(id: string) {
  try {
    await deleteDoc(doc(db, 'calendarEvents', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `calendarEvents/${id}`);
  }
}

// ==================== TEAM MANAGEMENT (ADMIN) ====================
export interface TeamMemberInput {
  displayName: string;
  email: string;
  role: UserRole;
  department: string;
  phone: string;
  status: AccountStatus;
}

export async function addTeamMemberRecord(input: TeamMemberInput, actor: UserProfile) {
  const uid = genId('member');
  const displayName = clampStr(input.displayName, 100);
  const initials = getInitials(displayName);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), {
      uid,
      displayName,
      email: clampStr(input.email, 160),
      role: input.role,
      department: clampStr(input.department, 80),
      phone: clampStr(input.phone, 40),
      status: input.status,
      avatarInitials: initials,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'teamDirectory', uid), {
      uid,
      displayName,
      role: input.role,
      department: clampStr(input.department, 80),
      status: input.status,
      avatarInitials: initials,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity({
      entityType: 'team',
      entityId: uid,
      entityName: displayName,
      action: 'Team Member Added',
      details: `Added as ${input.role} in ${input.department || 'Sales'}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
    await createNotification({
      recipientId: actor.uid,
      type: 'team_member',
      title: 'Team Member Added',
      message: `${displayName} (${input.role}) has been added to LeadFlow CRM.`,
      relatedEntityType: 'team',
      relatedEntityId: uid,
      createdBy: actor.uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
  }
}

export async function updateTeamMemberRecord(
  member: UserProfile,
  updates: Partial<TeamMemberInput>,
  actor: UserProfile
) {
  const displayName = clampStr(updates.displayName ?? member.displayName, 100);
  const initials = getInitials(displayName);
  const role = updates.role ?? member.role;
  const department = clampStr(updates.department ?? member.department, 80);
  const status = updates.status ?? member.status;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', member.uid), {
      displayName,
      email: clampStr(updates.email ?? member.email, 160),
      role,
      department,
      phone: clampStr(updates.phone ?? member.phone, 40),
      status,
      avatarInitials: initials,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'teamDirectory', member.uid),
      {
        uid: member.uid,
        displayName,
        role,
        department,
        status,
        avatarInitials: initials,
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
    await batch.commit();
    await logActivity({
      entityType: 'team',
      entityId: member.uid,
      entityName: displayName,
      action: 'Team Member Updated',
      details: `Role: ${role} · Status: ${status}`,
      actorId: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${member.uid}`);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: { displayName: string; department: string; phone: string }
) {
  const displayName = clampStr(updates.displayName, 100);
  const department = clampStr(updates.department, 80);
  const phone = clampStr(updates.phone, 40);
  const avatarInitials = getInitials(displayName);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      displayName,
      department,
      phone,
      avatarInitials,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'teamDirectory', uid), {
      displayName,
      department,
      avatarInitials,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ==================== SETTINGS ====================
export async function saveWorkspaceSettings(
  settingsId: string,
  scope: 'workspace' | 'user',
  data: {
    organizationName: string;
    currency: CurrencyCode;
    fiscalYearStart: string;
    defaultLeadSource: string;
    monthlyRevenueTarget: number;
    notificationsEnabled: boolean;
    emailDigestEnabled: boolean;
    themePreference: 'light' | 'dark' | 'system';
  },
  ownerId: string,
  existsAlready: boolean
) {
  const payload = {
    scope,
    organizationName: clampStr(data.organizationName, 120),
    currency: data.currency,
    fiscalYearStart: clampStr(data.fiscalYearStart, 20),
    defaultLeadSource: clampStr(data.defaultLeadSource, 60),
    monthlyRevenueTarget: clampNum(data.monthlyRevenueTarget, 0, 1000000000),
    notificationsEnabled: Boolean(data.notificationsEnabled),
    emailDigestEnabled: Boolean(data.emailDigestEnabled),
    themePreference: data.themePreference,
    ownerId,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existsAlready) {
      if (scope === 'user') {
        await updateDoc(doc(db, 'settings', settingsId), {
          notificationsEnabled: payload.notificationsEnabled,
          emailDigestEnabled: payload.emailDigestEnabled,
          themePreference: payload.themePreference,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'settings', settingsId), {
          organizationName: payload.organizationName,
          currency: payload.currency,
          fiscalYearStart: payload.fiscalYearStart,
          defaultLeadSource: payload.defaultLeadSource,
          monthlyRevenueTarget: payload.monthlyRevenueTarget,
          notificationsEnabled: payload.notificationsEnabled,
          emailDigestEnabled: payload.emailDigestEnabled,
          themePreference: payload.themePreference,
          ownerId: payload.ownerId,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(doc(db, 'settings', settingsId), payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `settings/${settingsId}`);
  }
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  id: 'workspace',
  scope: 'workspace',
  organizationName: 'LeadFlow Sales Operations',
  currency: 'USD',
  fiscalYearStart: 'January',
  defaultLeadSource: 'Website',
  monthlyRevenueTarget: 150000,
  notificationsEnabled: true,
  emailDigestEnabled: true,
  themePreference: 'light',
  ownerId: '',
  updatedAt: null,
};

// ==================== EXPLICIT USER-TRIGGERED STARTER DATA SEEDER ====================
export async function seedSampleCrmWorkspace(actor: UserProfile) {
  const today = new Date();
  const fmt = (offsetDays: number) => {
    const d = new Date(today.getTime() + offsetDays * 86400000);
    return d.toISOString().slice(0, 10);
  };
  const isoTime = (offsetDays: number, hour: number) => {
    const d = new Date(today.getTime() + offsetDays * 86400000);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  };

  try {
    const batch = writeBatch(db);

    const comp1 = genId('company');
    const comp2 = genId('company');
    const comp3 = genId('company');

    const companiesData: Array<{ id: string; data: CompanyInput }> = [
      {
        id: comp1,
        data: {
          name: 'Meridian Cloud Systems',
          industry: 'Enterprise Software',
          website: 'https://meridiancloud.example.com',
          email: 'procurement@meridiancloud.example.com',
          phone: '+1 (415) 555-0192',
          address: '548 Market St, San Francisco, CA',
          size: '201-500',
          annualRevenue: 48000000,
          description: 'Multi-region B2B infrastructure provider scaling global revenue operations.',
        },
      },
      {
        id: comp2,
        data: {
          name: 'Kestrel BioLogistics',
          industry: 'Healthcare Logistics',
          website: 'https://kestrelbio.example.com',
          email: 'ops@kestrelbio.example.com',
          phone: '+1 (617) 555-0144',
          address: '100 Federal St, Boston, MA',
          size: '51-200',
          annualRevenue: 19500000,
          description: 'Cold-chain clinical supply distribution network across North America.',
        },
      },
      {
        id: comp3,
        data: {
          name: 'Northstar FinTech Group',
          industry: 'Financial Services',
          website: 'https://northstarfin.example.com',
          email: 'partnerships@northstarfin.example.com',
          phone: '+1 (212) 555-0188',
          address: '200 Park Ave, New York, NY',
          size: '501-1000',
          annualRevenue: 112000000,
          description: 'Institutional treasury management and automated reconciliation platform.',
        },
      },
    ];

    companiesData.forEach(({ id, data }) => {
      batch.set(doc(db, 'companies', id), {
        ...data,
        ownerId: actor.uid,
        ownerName: actor.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const lead1 = genId('lead');
    const lead2 = genId('lead');
    const lead3 = genId('lead');
    const lead4 = genId('lead');
    const lead5 = genId('lead');

    const leadsData: Array<{ id: string; code: string; data: LeadInput }> = [
      {
        id: lead1,
        code: 'LD-40102',
        data: {
          fullName: 'Hannah Alvarez',
          email: 'h.alvarez@meridiancloud.example.com',
          phone: '+1 (415) 555-0194',
          companyName: 'Meridian Cloud Systems',
          jobTitle: 'VP of Revenue Operations',
          source: 'Website',
          industry: 'Enterprise Software',
          location: 'San Francisco, CA',
          status: 'Qualified',
          priority: 'High',
          assignedTo: actor.uid,
          assignedToName: actor.displayName,
          estimatedValue: 64000,
          lastContactedAt: fmt(-1),
          nextFollowUpAt: fmt(2),
          notes: 'Evaluating annual seat rollout for 140 account executives.',
        },
      },
      {
        id: lead2,
        code: 'LD-40108',
        data: {
          fullName: 'David Okafor',
          email: 'dokafor@kestrelbio.example.com',
          phone: '+1 (617) 555-0149',
          companyName: 'Kestrel BioLogistics',
          jobTitle: 'Director of Commercial Ops',
          source: 'LinkedIn',
          industry: 'Healthcare Logistics',
          location: 'Boston, MA',
          status: 'Proposal Sent',
          priority: 'High',
          assignedTo: actor.uid,
          assignedToName: actor.displayName,
          estimatedValue: 42000,
          lastContactedAt: fmt(-2),
          nextFollowUpAt: fmt(1),
          notes: 'Security review completed; awaiting procurement sign-off.',
        },
      },
      {
        id: lead3,
        code: 'LD-40115',
        data: {
          fullName: 'Claire Takahashi',
          email: 'ctakahashi@northstarfin.example.com',
          phone: '+1 (212) 555-0181',
          companyName: 'Northstar FinTech Group',
          jobTitle: 'Head of Enterprise Sales',
          source: 'Referral',
          industry: 'Financial Services',
          location: 'New York, NY',
          status: 'Converted',
          priority: 'High',
          assignedTo: actor.uid,
          assignedToName: actor.displayName,
          estimatedValue: 95000,
          lastContactedAt: fmt(-3),
          nextFollowUpAt: fmt(5),
          notes: 'Converted into Q4 enterprise expansion agreement.',
        },
      },
      {
        id: lead4,
        code: 'LD-40121',
        data: {
          fullName: 'Marcus Lindholm',
          email: 'm.lindholm@verveindustrial.example.com',
          phone: '+1 (312) 555-0133',
          companyName: 'Verve Industrial Controls',
          jobTitle: 'Operations Manager',
          source: 'Paid Ads',
          industry: 'Manufacturing',
          location: 'Chicago, IL',
          status: 'New',
          priority: 'Medium',
          assignedTo: actor.uid,
          assignedToName: actor.displayName,
          estimatedValue: 28000,
          lastContactedAt: '',
          nextFollowUpAt: fmt(1),
          notes: 'Requested pipeline automation walkthrough via inbound demo form.',
        },
      },
      {
        id: lead5,
        code: 'LD-40129',
        data: {
          fullName: 'Priya Subramanian',
          email: 'priya@solarisenergy.example.com',
          phone: '+1 (512) 555-0166',
          companyName: 'Solaris Grid Analytics',
          jobTitle: 'Chief Operating Officer',
          source: 'Event',
          industry: 'Clean Energy',
          location: 'Austin, TX',
          status: 'Negotiation',
          priority: 'Medium',
          assignedTo: actor.uid,
          assignedToName: actor.displayName,
          estimatedValue: 54000,
          lastContactedAt: fmt(-1),
          nextFollowUpAt: fmt(3),
          notes: 'Met at SaaS Revenue Summit; finalizing multi-year discount tier.',
        },
      },
    ];

    leadsData.forEach(({ id, code, data }) => {
      batch.set(doc(db, 'leads', id), {
        leadCode: code,
        ...data,
        ownerId: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const contact1 = genId('contact');
    const contact2 = genId('contact');
    const contact3 = genId('contact');

    batch.set(doc(db, 'contacts', contact1), {
      fullName: 'Hannah Alvarez',
      email: 'h.alvarez@meridiancloud.example.com',
      phone: '+1 (415) 555-0194',
      companyId: comp1,
      companyName: 'Meridian Cloud Systems',
      jobTitle: 'VP of Revenue Operations',
      address: '548 Market St, San Francisco, CA',
      associatedLeadId: lead1,
      ownerId: actor.uid,
      ownerName: actor.displayName,
      notes: 'Primary executive sponsor for CRM modernization.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contacts', contact2), {
      fullName: 'David Okafor',
      email: 'dokafor@kestrelbio.example.com',
      phone: '+1 (617) 555-0149',
      companyId: comp2,
      companyName: 'Kestrel BioLogistics',
      jobTitle: 'Director of Commercial Ops',
      address: '100 Federal St, Boston, MA',
      associatedLeadId: lead2,
      ownerId: actor.uid,
      ownerName: actor.displayName,
      notes: 'Key technical and commercial evaluator.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contacts', contact3), {
      fullName: 'Claire Takahashi',
      email: 'ctakahashi@northstarfin.example.com',
      phone: '+1 (212) 555-0181',
      companyId: comp3,
      companyName: 'Northstar FinTech Group',
      jobTitle: 'Head of Enterprise Sales',
      address: '200 Park Ave, New York, NY',
      associatedLeadId: lead3,
      ownerId: actor.uid,
      ownerName: actor.displayName,
      notes: 'Decision maker for multi-region rollout.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const deal1 = genId('deal');
    const deal2 = genId('deal');
    const deal3 = genId('deal');
    const deal4 = genId('deal');

    batch.set(doc(db, 'deals', deal1), {
      title: 'Meridian Global Seat Expansion',
      contactId: contact1,
      contactName: 'Hannah Alvarez',
      companyId: comp1,
      companyName: 'Meridian Cloud Systems',
      value: 64000,
      stage: 'Qualification',
      expectedCloseDate: fmt(21),
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      probability: 45,
      description: '140 seats with analytics and custom reporting workflows.',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'deals', deal2), {
      title: 'Kestrel Commercial CRM Rollout',
      contactId: contact2,
      contactName: 'David Okafor',
      companyId: comp2,
      companyName: 'Kestrel BioLogistics',
      value: 42000,
      stage: 'Proposal',
      expectedCloseDate: fmt(14),
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      probability: 65,
      description: 'Annual enterprise tier with role-based regional permissions.',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'deals', deal3), {
      title: 'Northstar Enterprise License',
      contactId: contact3,
      contactName: 'Claire Takahashi',
      companyId: comp3,
      companyName: 'Northstar FinTech Group',
      value: 95000,
      stage: 'Won',
      expectedCloseDate: fmt(-2),
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      probability: 100,
      description: 'Closed-won 2-year enterprise agreement.',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'deals', deal4), {
      title: 'Solaris Multi-Year Sales Suite',
      contactId: '',
      contactName: 'Priya Subramanian',
      companyId: '',
      companyName: 'Solaris Grid Analytics',
      value: 54000,
      stage: 'Negotiation',
      expectedCloseDate: fmt(9),
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      probability: 80,
      description: 'Redlining MSA and finalizing annual payment schedule.',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const task1 = genId('task');
    const task2 = genId('task');
    const task3 = genId('task');

    batch.set(doc(db, 'tasks', task1), {
      title: 'Send revised pricing deck to Meridian Cloud',
      description: 'Include volume tier breakdown for 140 annual seats.',
      relatedLeadId: lead1,
      relatedLeadName: 'Hannah Alvarez',
      relatedContactId: contact1,
      relatedContactName: 'Hannah Alvarez',
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      dueDate: fmt(1),
      priority: 'High',
      status: 'In Progress',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'tasks', task2), {
      title: 'Follow up with Kestrel procurement team',
      description: 'Confirm compliance addendum and signature timeline.',
      relatedLeadId: lead2,
      relatedLeadName: 'David Okafor',
      relatedContactId: contact2,
      relatedContactName: 'David Okafor',
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      dueDate: fmt(-1),
      priority: 'High',
      status: 'Overdue',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'tasks', task3), {
      title: 'Schedule discovery call with Marcus Lindholm',
      description: 'Review current pipeline bottlenecks and migration needs.',
      relatedLeadId: lead4,
      relatedLeadName: 'Marcus Lindholm',
      relatedContactId: '',
      relatedContactName: '',
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      dueDate: fmt(2),
      priority: 'Medium',
      status: 'Pending',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const evt1 = genId('evt');
    const evt2 = genId('evt');
    batch.set(doc(db, 'calendarEvents', evt1), {
      title: 'Meridian Executive Pipeline Review',
      type: 'Demo',
      startTime: isoTime(1, 10),
      endTime: isoTime(1, 11),
      relatedEntityType: 'lead',
      relatedEntityId: lead1,
      relatedEntityName: 'Hannah Alvarez',
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      location: 'Video Conference',
      notes: 'Walk through role-based dashboards and CSV migration.',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'calendarEvents', evt2), {
      title: 'Solaris Contract Redline Call',
      type: 'Meeting',
      startTime: isoTime(2, 14),
      endTime: isoTime(2, 15),
      relatedEntityType: 'deal',
      relatedEntityId: deal4,
      relatedEntityName: 'Solaris Multi-Year Sales Suite',
      assignedTo: actor.uid,
      assignedToName: actor.displayName,
      location: 'Zoom Room B',
      notes: 'Finalize payment terms with legal & COO.',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const act1 = genId('act');
    batch.set(doc(db, 'activities', act1), {
      entityType: 'deal',
      entityId: deal3,
      entityName: 'Northstar Enterprise License',
      action: 'Deal Won',
      details: 'Closed $95,000 enterprise license agreement with Northstar FinTech Group.',
      actorId: actor.uid,
      actorName: actor.displayName,
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
    });

    const notif1 = genId('notif');
    batch.set(doc(db, 'notifications', notif1), {
      recipientId: actor.uid,
      type: 'deal_won',
      title: 'Workspace Ready — Sample CRM Data Loaded',
      message: 'Sample leads, contacts, companies, deals, tasks, and calendar events are now live in Firestore.',
      relatedEntityType: 'deal',
      relatedEntityId: deal3,
      isRead: false,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'workspace_seed');
  }
}
