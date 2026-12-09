import type { Request, Response } from 'express';
import {
  SERVER_TIMESTAMP_SENTINEL,
  firestoreCommitWrite,
  firestoreDeleteDoc,
  firestoreGetDoc,
  firestoreQueryCollection,
} from '../services/firestoreRest.ts';
import {
  COMPANY_SIZES,
  DEAL_STAGES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  PRIORITIES,
  TASK_STATUSES,
  generateDocId,
  generateLeadCode,
  isSafeDocId,
  sanitizeEnum,
  sanitizeNumber,
  sanitizeString,
  sanitizeUrl,
} from '../utils/validators.ts';

function isManagerOrAdmin(req: Request): boolean {
  return req.user?.role === 'Admin' || req.user?.role === 'Sales Manager';
}

function handleApiError(res: Response, err: unknown, fallbackMessage: string) {
  const status =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(status >= 400 && status < 600 ? status : 500).json({ error: fallbackMessage, details: message });
}

async function listScoped(req: Request, collection: string, assignField: 'assignedTo' | 'ownerId' = 'assignedTo') {
  const user = req.user!;
  if (isManagerOrAdmin(req)) {
    return firestoreQueryCollection(collection, user.idToken, { limit: 250 });
  }
  return firestoreQueryCollection(collection, user.idToken, {
    whereEquals: [{ field: assignField, value: user.uid }],
    limit: 250,
  });
}

// ==================== AUTH ====================
export async function getAuthProfile(req: Request, res: Response) {
  try {
    const user = req.user!;
    const profile = await firestoreGetDoc('users', user.uid, user.idToken);
    res.json({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      status: user.status,
      profile,
    });
  } catch (err) {
    handleApiError(res, err, 'Failed to fetch user profile.');
  }
}

export async function getAuthAuthorization(req: Request, res: Response) {
  const user = req.user!;
  const isAdmin = user.role === 'Admin';
  const isManager = user.role === 'Sales Manager';
  res.json({
    uid: user.uid,
    role: user.role,
    permissions: {
      manageTeam: isAdmin,
      manageSettings: isAdmin,
      viewAllRecords: isAdmin || isManager,
      assignLeads: isAdmin || isManager,
      deleteRecords: isAdmin || isManager,
      accessReports: isAdmin || isManager,
      manageOwnPipeline: true,
    },
  });
}

// ==================== LEADS ====================
export async function getLeads(req: Request, res: Response) {
  try {
    const items = await listScoped(req, 'leads', 'assignedTo');
    res.json({ data: items, total: items.length });
  } catch (err) {
    handleApiError(res, err, 'Failed to fetch leads.');
  }
}

export async function getLeadById(req: Request, res: Response) {
  try {
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid lead ID.' });
      return;
    }
    const lead = await firestoreGetDoc('leads', id, req.user!.idToken);
    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ data: lead });
  } catch (err) {
    handleApiError(res, err, 'Failed to fetch lead.');
  }
}

export async function createLead(req: Request, res: Response) {
  try {
    const user = req.user!;
    const body = req.body ?? {};
    const fullName = sanitizeString(body.fullName, 120);
    if (!fullName) {
      res.status(400).json({ error: 'Full Name is required.' });
      return;
    }

    const canAssign = isManagerOrAdmin(req);
    const assignedTo = canAssign && isSafeDocId(String(body.assignedTo || ''))
      ? String(body.assignedTo)
      : user.uid;
    const assignedToName = canAssign && sanitizeString(body.assignedToName, 100)
      ? sanitizeString(body.assignedToName, 100)
      : user.displayName;

    const id = generateDocId('lead');
    const payload = {
      leadCode: generateLeadCode(),
      fullName,
      email: sanitizeString(body.email, 160),
      phone: sanitizeString(body.phone, 40),
      companyName: sanitizeString(body.companyName, 120),
      jobTitle: sanitizeString(body.jobTitle, 100),
      source: sanitizeEnum(body.source, LEAD_SOURCES, 'Website'),
      industry: sanitizeString(body.industry, 80),
      location: sanitizeString(body.location, 120),
      status: sanitizeEnum(body.status, LEAD_STATUSES, 'New'),
      priority: sanitizeEnum(body.priority, PRIORITIES, 'Medium'),
      assignedTo,
      assignedToName,
      estimatedValue: sanitizeNumber(body.estimatedValue, 0, 1000000000, 0),
      lastContactedAt: sanitizeString(body.lastContactedAt, 40),
      nextFollowUpAt: sanitizeString(body.nextFollowUpAt, 40),
      notes: sanitizeString(body.notes, 2000),
      ownerId: user.uid,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const created = await firestoreCommitWrite('leads', id, payload, user.idToken, 'create');
    res.status(201).json({ data: created });
  } catch (err) {
    handleApiError(res, err, 'Failed to create lead.');
  }
}

export async function updateLead(req: Request, res: Response) {
  try {
    const user = req.user!;
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid lead ID.' });
      return;
    }
    const existing = await firestoreGetDoc('leads', id, user.idToken);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    const body = req.body ?? {};
    const canAssign = isManagerOrAdmin(req);
    const updatePayload: Record<string, unknown> = {
      fullName: sanitizeString(body.fullName ?? existing.fullName, 120) || String(existing.fullName),
      email: sanitizeString(body.email ?? existing.email, 160),
      phone: sanitizeString(body.phone ?? existing.phone, 40),
      companyName: sanitizeString(body.companyName ?? existing.companyName, 120),
      jobTitle: sanitizeString(body.jobTitle ?? existing.jobTitle, 100),
      source: sanitizeEnum(body.source ?? existing.source, LEAD_SOURCES, 'Website'),
      industry: sanitizeString(body.industry ?? existing.industry, 80),
      location: sanitizeString(body.location ?? existing.location, 120),
      status: sanitizeEnum(body.status ?? existing.status, LEAD_STATUSES, 'New'),
      priority: sanitizeEnum(body.priority ?? existing.priority, PRIORITIES, 'Medium'),
      estimatedValue: sanitizeNumber(body.estimatedValue ?? existing.estimatedValue, 0, 1000000000, 0),
      lastContactedAt: sanitizeString(body.lastContactedAt ?? existing.lastContactedAt, 40),
      nextFollowUpAt: sanitizeString(body.nextFollowUpAt ?? existing.nextFollowUpAt, 40),
      notes: sanitizeString(body.notes ?? existing.notes, 2000),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };

    if (canAssign && body.assignedTo && isSafeDocId(String(body.assignedTo))) {
      updatePayload.assignedTo = String(body.assignedTo);
      updatePayload.assignedToName = sanitizeString(body.assignedToName ?? existing.assignedToName, 100) || user.displayName;
    }

    const updated = await firestoreCommitWrite('leads', id, updatePayload, user.idToken, 'update');
    res.json({ data: updated });
  } catch (err) {
    handleApiError(res, err, 'Failed to update lead.');
  }
}

export async function deleteLead(req: Request, res: Response) {
  try {
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid lead ID.' });
      return;
    }
    await firestoreDeleteDoc('leads', id, req.user!.idToken);
    res.json({ deleted: true, id });
  } catch (err) {
    handleApiError(res, err, 'Failed to delete lead.');
  }
}

// ==================== CONTACTS ====================
export async function getContacts(req: Request, res: Response) {
  try {
    const items = await listScoped(req, 'contacts', 'ownerId');
    res.json({ data: items, total: items.length });
  } catch (err) {
    handleApiError(res, err, 'Failed to fetch contacts.');
  }
}

export async function createContact(req: Request, res: Response) {
  try {
    const user = req.user!;
    const body = req.body ?? {};
    const fullName = sanitizeString(body.fullName, 120);
    if (!fullName) {
      res.status(400).json({ error: 'Contact Name is required.' });
      return;
    }
    const id = generateDocId('contact');
    const payload = {
      fullName,
      email: sanitizeString(body.email, 160),
      phone: sanitizeString(body.phone, 40),
      companyId: sanitizeString(body.companyId, 128),
      companyName: sanitizeString(body.companyName, 120),
      jobTitle: sanitizeString(body.jobTitle, 100),
      address: sanitizeString(body.address, 240),
      associatedLeadId: sanitizeString(body.associatedLeadId, 128),
      ownerId: user.uid,
      ownerName: user.displayName,
      notes: sanitizeString(body.notes, 2000),
      createdAt: SERVER_TIMESTAMP_SENTINEL,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    const created = await firestoreCommitWrite('contacts', id, payload, user.idToken, 'create');
    res.status(201).json({ data: created });
  } catch (err) {
    handleApiError(res, err, 'Failed to create contact.');
  }
}

export async function updateContact(req: Request, res: Response) {
  try {
    const user = req.user!;
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid contact ID.' });
      return;
    }
    const existing = await firestoreGetDoc('contacts', id, user.idToken);
    if (!existing) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    const body = req.body ?? {};
    const payload = {
      fullName: sanitizeString(body.fullName ?? existing.fullName, 120) || String(existing.fullName),
      email: sanitizeString(body.email ?? existing.email, 160),
      phone: sanitizeString(body.phone ?? existing.phone, 40),
      companyId: sanitizeString(body.companyId ?? existing.companyId, 128),
      companyName: sanitizeString(body.companyName ?? existing.companyName, 120),
      jobTitle: sanitizeString(body.jobTitle ?? existing.jobTitle, 100),
      address: sanitizeString(body.address ?? existing.address, 240),
      associatedLeadId: sanitizeString(body.associatedLeadId ?? existing.associatedLeadId, 128),
      ownerName: sanitizeString(body.ownerName ?? existing.ownerName, 100) || user.displayName,
      notes: sanitizeString(body.notes ?? existing.notes, 2000),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    const updated = await firestoreCommitWrite('contacts', id, payload, user.idToken, 'update');
    res.json({ data: updated });
  } catch (err) {
    handleApiError(res, err, 'Failed to update contact.');
  }
}

export async function deleteContact(req: Request, res: Response) {
  try {
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid contact ID.' });
      return;
    }
    await firestoreDeleteDoc('contacts', id, req.user!.idToken);
    res.json({ deleted: true, id });
  } catch (err) {
    handleApiError(res, err, 'Failed to delete contact.');
  }
}

// ==================== COMPANIES ====================
export async function getCompanies(req: Request, res: Response) {
  try {
    const items = await listScoped(req, 'companies', 'ownerId');
    res.json({ data: items, total: items.length });
  } catch (err) {
    handleApiError(res, err, 'Failed to fetch companies.');
  }
}

export async function createCompany(req: Request, res: Response) {
  try {
    const user = req.user!;
    const body = req.body ?? {};
    const name = sanitizeString(body.name, 140);
    if (!name) {
      res.status(400).json({ error: 'Company Name is required.' });
      return;
    }
    const id = generateDocId('company');
    const payload = {
      name,
      industry: sanitizeString(body.industry, 80),
      website: sanitizeUrl(body.website, 200),
      email: sanitizeString(body.email, 160),
      phone: sanitizeString(body.phone, 40),
      address: sanitizeString(body.address, 240),
      size: sanitizeEnum(body.size, COMPANY_SIZES, '11-50'),
      annualRevenue: sanitizeNumber(body.annualRevenue, 0, 1000000000000, 0),
      ownerId: user.uid,
      ownerName: user.displayName,
      description: sanitizeString(body.description, 2000),
      createdAt: SERVER_TIMESTAMP_SENTINEL,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    const created = await firestoreCommitWrite('companies', id, payload, user.idToken, 'create');
    res.status(201).json({ data: created });
  } catch (err) {
    handleApiError(res, err, 'Failed to create company.');
  }
}

export async function updateCompany(req: Request, res: Response) {
  try {
    const user = req.user!;
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid company ID.' });
      return;
    }
    const existing = await firestoreGetDoc('companies', id, user.idToken);
    if (!existing) {
      res.status(404).json({ error: 'Company not found.' });
      return;
    }
    const body = req.body ?? {};
    const payload = {
      name: sanitizeString(body.name ?? existing.name, 140) || String(existing.name),
      industry: sanitizeString(body.industry ?? existing.industry, 80),
      website: sanitizeUrl(body.website ?? existing.website, 200),
      email: sanitizeString(body.email ?? existing.email, 160),
      phone: sanitizeString(body.phone ?? existing.phone, 40),
      address: sanitizeString(body.address ?? existing.address, 240),
      size: sanitizeEnum(body.size ?? existing.size, COMPANY_SIZES, '11-50'),
      annualRevenue: sanitizeNumber(body.annualRevenue ?? existing.annualRevenue, 0, 1000000000000, 0),
      ownerName: sanitizeString(body.ownerName ?? existing.ownerName, 100) || user.displayName,
      description: sanitizeString(body.description ?? existing.description, 2000),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    const updated = await firestoreCommitWrite('companies', id, payload, user.idToken, 'update');
    res.json({ data: updated });
  } catch (err) {
    handleApiError(res, err, 'Failed to update company.');
  }
}

export async function deleteCompany(req: Request, res: Response) {
  try {
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid company ID.' });
      return;
    }
    await firestoreDeleteDoc('companies', id, req.user!.idToken);
    res.json({ deleted: true, id });
  } catch (err) {
    handleApiError(res, err, 'Failed to delete company.');
  }
}

// ==================== DEALS ====================
export async function getDeals(req: Request, res: Response) {
  try {
    const items = await listScoped(req, 'deals', 'assignedTo');
    res.json({ data: items, total: items.length });
  } catch (err) {
    handleApiError(res, err, 'Failed to fetch deals.');
  }
}

export async function createDeal(req: Request, res: Response) {
  try {
    const user = req.user!;
    const body = req.body ?? {};
    const title = sanitizeString(body.title, 140);
    if (!title) {
      res.status(400).json({ error: 'Deal Name is required.' });
      return;
    }
    const canAssign = isManagerOrAdmin(req);
    const assignedTo = canAssign && isSafeDocId(String(body.assignedTo || ''))
      ? String(body.assignedTo)
      : user.uid;
    const assignedToName = canAssign && sanitizeString(body.assignedToName, 100)
      ? sanitizeString(body.assignedToName, 100)
      : user.displayName;

    const id = generateDocId('deal');
    const payload = {
      title,
      contactId: sanitizeString(body.contactId, 128),
      contactName: sanitizeString(body.contactName, 120),
      companyId: sanitizeString(body.companyId, 128),
      companyName: sanitizeString(body.companyName, 140),
      value: sanitizeNumber(body.value, 0, 1000000000, 0),
      stage: sanitizeEnum(body.stage, DEAL_STAGES, 'New Opportunity'),
      expectedCloseDate: sanitizeString(body.expectedCloseDate, 40),
      assignedTo,
      assignedToName,
      probability: sanitizeNumber(body.probability, 0, 100, 20),
      description: sanitizeString(body.description, 2000),
      ownerId: user.uid,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    const created = await firestoreCommitWrite('deals', id, payload, user.idToken, 'create');
    res.status(201).json({ data: created });
  } catch (err) {
    handleApiError(res, err, 'Failed to create deal.');
  }
}

export async function updateDeal(req: Request, res: Response) {
  try {
    const user = req.user!;
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid deal ID.' });
      return;
    }
    const existing = await firestoreGetDoc('deals', id, user.idToken);
    if (!existing) {
      res.status(404).json({ error: 'Deal not found.' });
      return;
    }
    const body = req.body ?? {};
    const canAssign = isManagerOrAdmin(req);
    const payload: Record<string, unknown> = {
      title: sanitizeString(body.title ?? existing.title, 140) || String(existing.title),
      contactId: sanitizeString(body.contactId ?? existing.contactId, 128),
      contactName: sanitizeString(body.contactName ?? existing.contactName, 120),
      companyId: sanitizeString(body.companyId ?? existing.companyId, 128),
      companyName: sanitizeString(body.companyName ?? existing.companyName, 140),
      value: sanitizeNumber(body.value ?? existing.value, 0, 1000000000, 0),
      stage: sanitizeEnum(body.stage ?? existing.stage, DEAL_STAGES, 'New Opportunity'),
      expectedCloseDate: sanitizeString(body.expectedCloseDate ?? existing.expectedCloseDate, 40),
      probability: sanitizeNumber(body.probability ?? existing.probability, 0, 100, 20),
      description: sanitizeString(body.description ?? existing.description, 2000),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    if (canAssign && body.assignedTo && isSafeDocId(String(body.assignedTo))) {
      payload.assignedTo = String(body.assignedTo);
      payload.assignedToName = sanitizeString(body.assignedToName ?? existing.assignedToName, 100) || user.displayName;
    }
    const updated = await firestoreCommitWrite('deals', id, payload, user.idToken, 'update');
    res.json({ data: updated });
  } catch (err) {
    handleApiError(res, err, 'Failed to update deal.');
  }
}

export async function deleteDeal(req: Request, res: Response) {
  try {
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid deal ID.' });
      return;
    }
    await firestoreDeleteDoc('deals', id, req.user!.idToken);
    res.json({ deleted: true, id });
  } catch (err) {
    handleApiError(res, err, 'Failed to delete deal.');
  }
}

// ==================== TASKS ====================
export async function getTasks(req: Request, res: Response) {
  try {
    const items = await listScoped(req, 'tasks', 'assignedTo');
    res.json({ data: items, total: items.length });
  } catch (err) {
    handleApiError(res, err, 'Failed to fetch tasks.');
  }
}

export async function createTask(req: Request, res: Response) {
  try {
    const user = req.user!;
    const body = req.body ?? {};
    const title = sanitizeString(body.title, 160);
    const dueDate = sanitizeString(body.dueDate, 40);
    if (!title || !dueDate) {
      res.status(400).json({ error: 'Task Title and Due Date are required.' });
      return;
    }
    const canAssign = isManagerOrAdmin(req);
    const assignedTo = canAssign && isSafeDocId(String(body.assignedTo || ''))
      ? String(body.assignedTo)
      : user.uid;
    const assignedToName = canAssign && sanitizeString(body.assignedToName, 100)
      ? sanitizeString(body.assignedToName, 100)
      : user.displayName;

    const id = generateDocId('task');
    const payload = {
      title,
      description: sanitizeString(body.description, 1500),
      relatedLeadId: sanitizeString(body.relatedLeadId, 128),
      relatedLeadName: sanitizeString(body.relatedLeadName, 120),
      relatedContactId: sanitizeString(body.relatedContactId, 128),
      relatedContactName: sanitizeString(body.relatedContactName, 120),
      assignedTo,
      assignedToName,
      dueDate,
      priority: sanitizeEnum(body.priority, PRIORITIES, 'Medium'),
      status: sanitizeEnum(body.status, TASK_STATUSES, 'Pending'),
      ownerId: user.uid,
      createdAt: SERVER_TIMESTAMP_SENTINEL,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    const created = await firestoreCommitWrite('tasks', id, payload, user.idToken, 'create');
    res.status(201).json({ data: created });
  } catch (err) {
    handleApiError(res, err, 'Failed to create task.');
  }
}

export async function updateTask(req: Request, res: Response) {
  try {
    const user = req.user!;
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const existing = await firestoreGetDoc('tasks', id, user.idToken);
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const body = req.body ?? {};
    const canAssign = isManagerOrAdmin(req);
    const payload: Record<string, unknown> = {
      title: sanitizeString(body.title ?? existing.title, 160) || String(existing.title),
      description: sanitizeString(body.description ?? existing.description, 1500),
      relatedLeadId: sanitizeString(body.relatedLeadId ?? existing.relatedLeadId, 128),
      relatedLeadName: sanitizeString(body.relatedLeadName ?? existing.relatedLeadName, 120),
      relatedContactId: sanitizeString(body.relatedContactId ?? existing.relatedContactId, 128),
      relatedContactName: sanitizeString(body.relatedContactName ?? existing.relatedContactName, 120),
      dueDate: sanitizeString(body.dueDate ?? existing.dueDate, 40) || String(existing.dueDate),
      priority: sanitizeEnum(body.priority ?? existing.priority, PRIORITIES, 'Medium'),
      status: sanitizeEnum(body.status ?? existing.status, TASK_STATUSES, 'Pending'),
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    if (canAssign && body.assignedTo && isSafeDocId(String(body.assignedTo))) {
      payload.assignedTo = String(body.assignedTo);
      payload.assignedToName = sanitizeString(body.assignedToName ?? existing.assignedToName, 100) || user.displayName;
    }
    const updated = await firestoreCommitWrite('tasks', id, payload, user.idToken, 'update');
    res.json({ data: updated });
  } catch (err) {
    handleApiError(res, err, 'Failed to update task.');
  }
}

export async function deleteTask(req: Request, res: Response) {
  try {
    const id = String(req.params.id || '');
    if (!isSafeDocId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    await firestoreDeleteDoc('tasks', id, req.user!.idToken);
    res.json({ deleted: true, id });
  } catch (err) {
    handleApiError(res, err, 'Failed to delete task.');
  }
}

// ==================== DASHBOARD & REPORTS ====================
export async function getDashboardOverview(req: Request, res: Response) {
  try {
    const [leads, contacts, deals, tasks] = await Promise.all([
      listScoped(req, 'leads', 'assignedTo'),
      listScoped(req, 'contacts', 'ownerId'),
      listScoped(req, 'deals', 'assignedTo'),
      listScoped(req, 'tasks', 'assignedTo'),
    ]);

    const totalLeads = leads.length;
    const newLeads = leads.filter((l) => l.status === 'New').length;
    const qualifiedLeads = leads.filter((l) =>
      ['Qualified', 'Proposal Sent', 'Negotiation', 'Converted'].includes(String(l.status))
    ).length;
    const convertedLeads = leads.filter((l) => l.status === 'Converted').length;
    const activeDeals = deals.filter((d) => !['Won', 'Lost'].includes(String(d.stage))).length;
    const revenueGenerated = deals
      .filter((d) => d.stage === 'Won')
      .reduce((sum, d) => sum + (Number(d.value) || 0), 0);
    const pipelineValue = deals
      .filter((d) => !['Won', 'Lost'].includes(String(d.stage)))
      .reduce((sum, d) => sum + (Number(d.value) || 0), 0);
    const conversionRate = totalLeads > 0 ? Number(((convertedLeads / totalLeads) * 100).toFixed(1)) : 0;
    const pendingFollowUps = tasks.filter((t) => t.status !== 'Completed').length;

    res.json({
      kpis: {
        totalLeads,
        newLeads,
        qualifiedLeads,
        totalContacts: contacts.length,
        activeDeals,
        revenueGenerated,
        pipelineValue,
        conversionRate,
        pendingFollowUps,
      },
    });
  } catch (err) {
    handleApiError(res, err, 'Failed to compute dashboard overview.');
  }
}

export async function getDashboardAnalytics(req: Request, res: Response) {
  try {
    const [leads, deals] = await Promise.all([
      listScoped(req, 'leads', 'assignedTo'),
      listScoped(req, 'deals', 'assignedTo'),
    ]);

    const bySource: Record<string, number> = {};
    for (const l of leads) {
      const src = String(l.source || 'Other');
      bySource[src] = (bySource[src] || 0) + 1;
    }

    const byStage: Record<string, { count: number; value: number }> = {};
    for (const stage of DEAL_STAGES) {
      byStage[stage] = { count: 0, value: 0 };
    }
    for (const d of deals) {
      const st = String(d.stage || 'New Opportunity');
      if (!byStage[st]) byStage[st] = { count: 0, value: 0 };
      byStage[st].count += 1;
      byStage[st].value += Number(d.value) || 0;
    }

    res.json({
      leadSources: Object.entries(bySource).map(([source, count]) => ({ source, count })),
      dealPipeline: Object.entries(byStage).map(([stage, info]) => ({
        stage,
        count: info.count,
        value: info.value,
      })),
    });
  } catch (err) {
    handleApiError(res, err, 'Failed to compute analytics.');
  }
}

export async function getLeadsReport(req: Request, res: Response) {
  try {
    const leads = await listScoped(req, 'leads', 'assignedTo');
    const byStatus: Record<string, number> = {};
    const bySource: Record<string, { count: number; converted: number; value: number }> = {};

    for (const l of leads) {
      const st = String(l.status || 'New');
      byStatus[st] = (byStatus[st] || 0) + 1;
      const src = String(l.source || 'Other');
      if (!bySource[src]) bySource[src] = { count: 0, converted: 0, value: 0 };
      bySource[src].count += 1;
      if (st === 'Converted') bySource[src].converted += 1;
      bySource[src].value += Number(l.estimatedValue) || 0;
    }

    res.json({
      totalLeads: leads.length,
      byStatus,
      bySource,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleApiError(res, err, 'Failed to generate leads report.');
  }
}

export async function getSalesReport(req: Request, res: Response) {
  try {
    const deals = await listScoped(req, 'deals', 'assignedTo');
    const wonDeals = deals.filter((d) => d.stage === 'Won');
    const lostDeals = deals.filter((d) => d.stage === 'Lost');
    const byRep: Record<string, { repName: string; dealsWon: number; revenue: number; pipeline: number }> = {};

    for (const d of deals) {
      const repId = String(d.assignedTo || 'unassigned');
      const repName = String(d.assignedToName || 'Unassigned');
      if (!byRep[repId]) byRep[repId] = { repName, dealsWon: 0, revenue: 0, pipeline: 0 };
      const val = Number(d.value) || 0;
      if (d.stage === 'Won') {
        byRep[repId].dealsWon += 1;
        byRep[repId].revenue += val;
      } else if (d.stage !== 'Lost') {
        byRep[repId].pipeline += val;
      }
    }

    res.json({
      totalDeals: deals.length,
      wonCount: wonDeals.length,
      lostCount: lostDeals.length,
      totalRevenue: wonDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0),
      repPerformance: Object.entries(byRep).map(([repId, stats]) => ({ repId, ...stats })),
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleApiError(res, err, 'Failed to generate sales report.');
  }
}
