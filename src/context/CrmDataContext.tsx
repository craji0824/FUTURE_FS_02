import React, { createContext, useContext, useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { useAuth } from './AuthContext';
import { DEFAULT_WORKSPACE_SETTINGS, toDate } from '../services/crmService';
import type {
  ActivityLog,
  CalendarEvent,
  Company,
  Contact,
  Deal,
  Lead,
  NotificationItem,
  TaskItem,
  TeamDirectoryEntry,
  UserProfile,
  WorkspaceSettings,
} from '../types/crm';

interface CrmDataContextValue {
  leads: Lead[];
  contacts: Contact[];
  companies: Company[];
  deals: Deal[];
  tasks: TaskItem[];
  activities: ActivityLog[];
  notifications: NotificationItem[];
  calendarEvents: CalendarEvent[];
  teamDirectory: TeamDirectoryEntry[];
  teamUsers: UserProfile[];
  workspaceSettings: WorkspaceSettings;
  workspaceSettingsExists: boolean;
  userSettings: WorkspaceSettings | null;
  loading: boolean;
}

const CrmDataContext = createContext<CrmDataContextValue | null>(null);

export function CrmDataProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, authReady, isManagerOrAdmin } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [teamDirectory, setTeamDirectory] = useState<TeamDirectoryEntry[]>([]);
  const [teamUsers, setTeamUsers] = useState<UserProfile[]>([]);
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceSettings>(
    DEFAULT_WORKSPACE_SETTINGS
  );
  const [workspaceSettingsExists, setWorkspaceSettingsExists] = useState(false);
  const [userSettings, setUserSettings] = useState<WorkspaceSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const uid = user?.uid ?? '';
  const canSubscribe = Boolean(authReady && user && user.emailVerified && profile && profile.status === 'Active');

  useEffect(() => {
    if (!canSubscribe || !uid) {
      setLeads([]);
      setContacts([]);
      setCompanies([]);
      setDeals([]);
      setTasks([]);
      setActivities([]);
      setNotifications([]);
      setCalendarEvents([]);
      setTeamDirectory([]);
      setTeamUsers([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubs: Array<() => void> = [];

    // 1. Leads
    const leadsQ = isManagerOrAdmin
      ? query(collection(db, 'leads'), limit(200))
      : query(collection(db, 'leads'), where('assignedTo', '==', uid), limit(200));
    unsubs.push(
      onSnapshot(
        leadsQ,
        (snap) => {
          const rows: Lead[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              leadCode: String(x.leadCode || 'LD-00000'),
              fullName: String(x.fullName || ''),
              email: String(x.email || ''),
              phone: String(x.phone || ''),
              companyName: String(x.companyName || ''),
              jobTitle: String(x.jobTitle || ''),
              source: x.source || 'Website',
              industry: String(x.industry || ''),
              location: String(x.location || ''),
              status: x.status || 'New',
              priority: x.priority || 'Medium',
              assignedTo: String(x.assignedTo || ''),
              assignedToName: String(x.assignedToName || 'Unassigned'),
              estimatedValue: Number(x.estimatedValue) || 0,
              lastContactedAt: String(x.lastContactedAt || ''),
              nextFollowUpAt: String(x.nextFollowUpAt || ''),
              notes: String(x.notes || ''),
              ownerId: String(x.ownerId || ''),
              createdAt: toDate(x.createdAt),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
          setLeads(rows);
          setLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'leads')
      )
    );

    // 2. Contacts
    const contactsQ = isManagerOrAdmin
      ? query(collection(db, 'contacts'), limit(200))
      : query(collection(db, 'contacts'), where('ownerId', '==', uid), limit(200));
    unsubs.push(
      onSnapshot(
        contactsQ,
        (snap) => {
          const rows: Contact[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              fullName: String(x.fullName || ''),
              email: String(x.email || ''),
              phone: String(x.phone || ''),
              companyId: String(x.companyId || ''),
              companyName: String(x.companyName || ''),
              jobTitle: String(x.jobTitle || ''),
              address: String(x.address || ''),
              associatedLeadId: String(x.associatedLeadId || ''),
              ownerId: String(x.ownerId || ''),
              ownerName: String(x.ownerName || ''),
              notes: String(x.notes || ''),
              createdAt: toDate(x.createdAt),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
          setContacts(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'contacts')
      )
    );

    // 3. Companies
    const companiesQ = isManagerOrAdmin
      ? query(collection(db, 'companies'), limit(200))
      : query(collection(db, 'companies'), where('ownerId', '==', uid), limit(200));
    unsubs.push(
      onSnapshot(
        companiesQ,
        (snap) => {
          const rows: Company[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: String(x.name || ''),
              industry: String(x.industry || ''),
              website: String(x.website || ''),
              email: String(x.email || ''),
              phone: String(x.phone || ''),
              address: String(x.address || ''),
              size: x.size || '11-50',
              annualRevenue: Number(x.annualRevenue) || 0,
              ownerId: String(x.ownerId || ''),
              ownerName: String(x.ownerName || ''),
              description: String(x.description || ''),
              createdAt: toDate(x.createdAt),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => a.name.localeCompare(b.name));
          setCompanies(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'companies')
      )
    );

    // 4. Deals
    const dealsQ = isManagerOrAdmin
      ? query(collection(db, 'deals'), limit(200))
      : query(collection(db, 'deals'), where('assignedTo', '==', uid), limit(200));
    unsubs.push(
      onSnapshot(
        dealsQ,
        (snap) => {
          const rows: Deal[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || ''),
              contactId: String(x.contactId || ''),
              contactName: String(x.contactName || ''),
              companyId: String(x.companyId || ''),
              companyName: String(x.companyName || ''),
              value: Number(x.value) || 0,
              stage: x.stage || 'New Opportunity',
              expectedCloseDate: String(x.expectedCloseDate || ''),
              assignedTo: String(x.assignedTo || ''),
              assignedToName: String(x.assignedToName || ''),
              probability: Number(x.probability) || 0,
              description: String(x.description || ''),
              ownerId: String(x.ownerId || ''),
              createdAt: toDate(x.createdAt),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
          setDeals(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'deals')
      )
    );

    // 5. Tasks
    const tasksQ = isManagerOrAdmin
      ? query(collection(db, 'tasks'), limit(200))
      : query(collection(db, 'tasks'), where('assignedTo', '==', uid), limit(200));
    unsubs.push(
      onSnapshot(
        tasksQ,
        (snap) => {
          const rows: TaskItem[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || ''),
              description: String(x.description || ''),
              relatedLeadId: String(x.relatedLeadId || ''),
              relatedLeadName: String(x.relatedLeadName || ''),
              relatedContactId: String(x.relatedContactId || ''),
              relatedContactName: String(x.relatedContactName || ''),
              assignedTo: String(x.assignedTo || ''),
              assignedToName: String(x.assignedToName || ''),
              dueDate: String(x.dueDate || ''),
              priority: x.priority || 'Medium',
              status: x.status || 'Pending',
              ownerId: String(x.ownerId || ''),
              createdAt: toDate(x.createdAt),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
          setTasks(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      )
    );

    // 6. Activities
    const actQ = isManagerOrAdmin
      ? query(collection(db, 'activities'), limit(100))
      : query(collection(db, 'activities'), where('ownerId', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        actQ,
        (snap) => {
          const rows: ActivityLog[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              entityType: x.entityType || 'lead',
              entityId: String(x.entityId || ''),
              entityName: String(x.entityName || ''),
              action: String(x.action || ''),
              details: String(x.details || ''),
              actorId: String(x.actorId || ''),
              actorName: String(x.actorName || ''),
              ownerId: String(x.ownerId || ''),
              createdAt: toDate(x.createdAt),
            };
          });
          rows.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
          setActivities(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'activities')
      )
    );

    // 7. Notifications (always scoped to current user recipientId)
    const notifQ = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(60)
    );
    unsubs.push(
      onSnapshot(
        notifQ,
        (snap) => {
          const rows: NotificationItem[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              recipientId: String(x.recipientId || ''),
              type: x.type || 'lead_assigned',
              title: String(x.title || ''),
              message: String(x.message || ''),
              relatedEntityType: String(x.relatedEntityType || ''),
              relatedEntityId: String(x.relatedEntityId || ''),
              isRead: Boolean(x.isRead),
              createdBy: String(x.createdBy || ''),
              createdAt: toDate(x.createdAt),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
          setNotifications(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // 8. Calendar Events
    const calQ = isManagerOrAdmin
      ? query(collection(db, 'calendarEvents'), limit(150))
      : query(collection(db, 'calendarEvents'), where('assignedTo', '==', uid), limit(150));
    unsubs.push(
      onSnapshot(
        calQ,
        (snap) => {
          const rows: CalendarEvent[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || ''),
              type: x.type || 'Meeting',
              startTime: String(x.startTime || ''),
              endTime: String(x.endTime || ''),
              relatedEntityType: String(x.relatedEntityType || ''),
              relatedEntityId: String(x.relatedEntityId || ''),
              relatedEntityName: String(x.relatedEntityName || ''),
              assignedTo: String(x.assignedTo || ''),
              assignedToName: String(x.assignedToName || ''),
              location: String(x.location || ''),
              notes: String(x.notes || ''),
              ownerId: String(x.ownerId || ''),
              createdAt: toDate(x.createdAt),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => a.startTime.localeCompare(b.startTime));
          setCalendarEvents(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'calendarEvents')
      )
    );

    // 9. Team Directory (non-PII active members)
    const dirQ = isManagerOrAdmin
      ? query(collection(db, 'teamDirectory'), limit(100))
      : query(collection(db, 'teamDirectory'), where('status', '==', 'Active'), limit(100));
    unsubs.push(
      onSnapshot(
        dirQ,
        (snap) => {
          const rows: TeamDirectoryEntry[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              uid: String(x.uid || d.id),
              displayName: String(x.displayName || ''),
              role: x.role || 'Sales Representative',
              department: String(x.department || 'Sales'),
              status: x.status === 'Inactive' ? 'Inactive' : 'Active',
              avatarInitials: String(x.avatarInitials || 'U'),
              updatedAt: toDate(x.updatedAt),
            };
          });
          rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
          setTeamDirectory(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'teamDirectory')
      )
    );

    // 10. Full Users list (only for Managers and Admins)
    if (isManagerOrAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(100)),
          (snap) => {
            const rows: UserProfile[] = snap.docs.map((d) => {
              const x = d.data();
              return {
                id: d.id,
                uid: String(x.uid || d.id),
                displayName: String(x.displayName || ''),
                email: String(x.email || ''),
                role: x.role || 'Sales Representative',
                department: String(x.department || 'Sales'),
                phone: String(x.phone || ''),
                status: x.status === 'Inactive' ? 'Inactive' : 'Active',
                avatarInitials: String(x.avatarInitials || 'U'),
                createdAt: toDate(x.createdAt),
                updatedAt: toDate(x.updatedAt),
              };
            });
            rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
            setTeamUsers(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    } else {
      setTeamUsers(profile ? [profile] : []);
    }

    // 11. Workspace Settings + User Preferences
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'workspace'),
        (snap) => {
          if (snap.exists()) {
            const x = snap.data();
            setWorkspaceSettingsExists(true);
            setWorkspaceSettings({
              id: snap.id,
              scope: 'workspace',
              organizationName: String(x.organizationName || DEFAULT_WORKSPACE_SETTINGS.organizationName),
              currency: x.currency || 'USD',
              fiscalYearStart: String(x.fiscalYearStart || 'January'),
              defaultLeadSource: String(x.defaultLeadSource || 'Website'),
              monthlyRevenueTarget: Number(x.monthlyRevenueTarget) || 150000,
              notificationsEnabled: x.notificationsEnabled !== false,
              emailDigestEnabled: x.emailDigestEnabled !== false,
              themePreference: x.themePreference || 'light',
              ownerId: String(x.ownerId || ''),
              updatedAt: toDate(x.updatedAt),
            });
          } else {
            setWorkspaceSettingsExists(false);
            setWorkspaceSettings(DEFAULT_WORKSPACE_SETTINGS);
          }
        },
        () => {
          setWorkspaceSettingsExists(false);
          setWorkspaceSettings(DEFAULT_WORKSPACE_SETTINGS);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', uid),
        (snap) => {
          if (snap.exists()) {
            const x = snap.data();
            setUserSettings({
              id: snap.id,
              scope: 'user',
              organizationName: String(x.organizationName || ''),
              currency: x.currency || 'USD',
              fiscalYearStart: String(x.fiscalYearStart || 'January'),
              defaultLeadSource: String(x.defaultLeadSource || 'Website'),
              monthlyRevenueTarget: Number(x.monthlyRevenueTarget) || 0,
              notificationsEnabled: x.notificationsEnabled !== false,
              emailDigestEnabled: x.emailDigestEnabled !== false,
              themePreference: x.themePreference || 'light',
              ownerId: String(x.ownerId || uid),
              updatedAt: toDate(x.updatedAt),
            });
          } else {
            setUserSettings(null);
          }
        },
        () => setUserSettings(null)
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [canSubscribe, uid, isManagerOrAdmin, profile]);

  return (
    <CrmDataContext.Provider
      value={{
        leads,
        contacts,
        companies,
        deals,
        tasks,
        activities,
        notifications,
        calendarEvents,
        teamDirectory,
        teamUsers,
        workspaceSettings,
        workspaceSettingsExists,
        userSettings,
        loading,
      }}
    >
      {children}
    </CrmDataContext.Provider>
  );
}

export function useCrmData() {
  const ctx = useContext(CrmDataContext);
  if (!ctx) throw new Error('useCrmData must be used within CrmDataProvider');
  return ctx;
}
