import { Router } from 'express';
import {
  createCompany,
  createContact,
  createDeal,
  createLead,
  createTask,
  deleteCompany,
  deleteContact,
  deleteDeal,
  deleteLead,
  deleteTask,
  getAuthAuthorization,
  getAuthProfile,
  getCompanies,
  getContacts,
  getDashboardAnalytics,
  getDashboardOverview,
  getDeals,
  getLeadById,
  getLeads,
  getLeadsReport,
  getSalesReport,
  getTasks,
  updateCompany,
  updateContact,
  updateDeal,
  updateLead,
  updateTask,
} from '../controllers/crmController.ts';
import { authenticateFirebaseToken, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'LeadFlow CRM API' });
});

// Protect all CRM API routes with Firebase ID token verification
router.use(authenticateFirebaseToken);

// Authentication & Authorization
router.get('/auth/profile', getAuthProfile);
router.get('/auth/authorization', getAuthAuthorization);

// Leads
router.get('/leads', getLeads);
router.get('/leads/:id', getLeadById);
router.post('/leads', createLead);
router.put('/leads/:id', updateLead);
router.delete('/leads/:id', requireRoles(['Admin', 'Sales Manager']), deleteLead);

// Contacts
router.get('/contacts', getContacts);
router.post('/contacts', createContact);
router.put('/contacts/:id', updateContact);
router.delete('/contacts/:id', deleteContact);

// Companies
router.get('/companies', getCompanies);
router.post('/companies', createCompany);
router.put('/companies/:id', updateCompany);
router.delete('/companies/:id', requireRoles(['Admin', 'Sales Manager']), deleteCompany);

// Deals
router.get('/deals', getDeals);
router.post('/deals', createDeal);
router.put('/deals/:id', updateDeal);
router.delete('/deals/:id', requireRoles(['Admin', 'Sales Manager']), deleteDeal);

// Tasks
router.get('/tasks', getTasks);
router.post('/tasks', createTask);
router.put('/tasks/:id', updateTask);
router.delete('/tasks/:id', deleteTask);

// Dashboard
router.get('/dashboard/overview', getDashboardOverview);
router.get('/dashboard/analytics', getDashboardAnalytics);

// Reports
router.get('/reports/leads', requireRoles(['Admin', 'Sales Manager']), getLeadsReport);
router.get('/reports/sales', requireRoles(['Admin', 'Sales Manager']), getSalesReport);

export default router;
