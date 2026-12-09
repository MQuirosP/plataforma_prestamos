import { Router, Response, NextFunction } from 'express';
import { getLoans, createLoan, addPayment, deletePayment, updateLoan, deleteLoan, condonarMora, reversarCondonacion } from '../controllers/loanController';
import { getClients, createClient, updateClient, deleteClient, addClientDocument, deleteClientDocument } from '../controllers/clientController';
import { getSettings, updateSettings } from '../controllers/settingsController';
import { getTenants, createTenant, updateTenant, toggleSuspendTenant, changeTenantPlan, updateTenantPaymentDate, extendTenantTrial, updateTenantPhone, impersonateTenant, impersonateCobrador, getLogs, getStats, getPlanConfigs, updatePlanConfig, getSaasGlobalConfig, updateSaasGlobalConfig } from '../controllers/adminController';
import { login, changePassword, refresh, logout } from '../controllers/authController';
import { getCajaCobrador, procesarLiquidacion, getLiquidaciones } from '../controllers/cobradorController';
import { getFinancialSummary } from '../controllers/reportsController';
import { authMiddleware, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate';
import { loginSchema, changePasswordSchema } from '../schemas/auth.schema';
import {
  clientParamsSchema,
  clientDocumentParamsSchema,
  createClientSchema,
  updateClientSchema,
  addClientDocumentSchema,
} from '../schemas/clients.schema';
import {
  loanParamsSchema,
  paymentParamsSchema,
  createLoanSchema,
  updateLoanSchema,
  addPaymentSchema,
  condonarMoraSchema,
  reversarCondonacionSchema,
} from '../schemas/loans.schema';
import { procesarLiquidacionSchema, cobradorParamsSchema, updateCobradorSchema } from '../schemas/cobrador.schema';
import { tenantParamsSchema, updateTenantSchema } from '../schemas/admin.schema';
import { isUsingMemoryStore, inMemoryStore, prisma } from '../services/db';
import { PlanManager } from '../services/planManager';
import { SubscriptionType } from '@prisma/client';

const router = Router();

// Public routes
router.post('/auth/login', validate({ body: loginSchema }), login as any);
router.post('/auth/refresh', refresh as any);
router.post('/auth/logout', logout as any);

// Apply auth middleware to all routes below
router.use(authMiddleware as any);

router.post('/auth/change-password', validate({ body: changePasswordSchema }), changePassword as any);

// Client management
router.get('/clients', getClients as any);
router.post('/clients', validate({ body: createClientSchema }), createClient as any);
router.put('/clients/:id', validate({ params: clientParamsSchema, body: updateClientSchema }), updateClient as any);
router.delete('/clients/:id', validate({ params: clientParamsSchema }), deleteClient as any);
router.post('/clients/:id/documents', validate({ params: clientParamsSchema, body: addClientDocumentSchema }), addClientDocument as any);
router.delete('/clients/:id/documents/:docId', validate({ params: clientDocumentParamsSchema }), deleteClientDocument as any);

// Loan management
router.get('/loans', getLoans as any);
router.post('/loans', validate({ body: createLoanSchema }), createLoan as any);
router.put('/loans/:id', validate({ params: loanParamsSchema, body: updateLoanSchema }), updateLoan as any);
router.delete('/loans/:id', validate({ params: loanParamsSchema }), deleteLoan as any);
router.post('/loans/:id/payments', validate({ params: loanParamsSchema, body: addPaymentSchema }), addPayment as any);
router.delete('/loans/:id/payments/:paymentId', validate({ params: paymentParamsSchema }), deletePayment as any);
router.post('/loans/:id/condonar-mora', validate({ params: loanParamsSchema, body: condonarMoraSchema }), condonarMora as any);
router.post('/loans/:id/reversar-condonacion', validate({ params: loanParamsSchema, body: reversarCondonacionSchema }), reversarCondonacion as any);


// Settings management
router.get('/settings', getSettings as any);
router.post('/settings', updateSettings as any);

// Admin panel endpoints
router.get('/admin/tenants', getTenants as any);
router.post('/admin/tenants', createTenant as any);
router.put('/admin/tenants/:id', validate({ params: tenantParamsSchema, body: updateTenantSchema }), updateTenant as any);
router.put('/admin/tenants/:id/suspender', toggleSuspendTenant as any);
router.put('/admin/tenants/:id/plan', changeTenantPlan as any);
router.put('/admin/tenants/:id/payment-date', updateTenantPaymentDate as any);
router.put('/admin/tenants/:id/extend-trial', extendTenantTrial as any);
router.put('/admin/tenants/:id/phone', updateTenantPhone as any);
router.get('/admin/saas-config', getSaasGlobalConfig as any);
router.put('/admin/saas-config', updateSaasGlobalConfig as any);
router.post('/admin/impersonate/:prestamistaId', impersonateTenant as any);
router.post('/admin/impersonate-cobrador/:cobradorId', impersonateCobrador as any);
router.get('/admin/logs', getLogs as any);
router.get('/admin/stats', getStats as any);
router.get('/admin/plan-configs', getPlanConfigs as any);
router.put('/admin/plan-configs', updatePlanConfig as any);

// Cobrador: caja y liquidaciones
router.get('/caja/:cobradorId', getCajaCobrador as any);
router.get('/liquidaciones', getLiquidaciones as any);
router.post('/liquidaciones/procesar', validate({ body: procesarLiquidacionSchema }), procesarLiquidacion as any);

// Reportes financieros del prestamista
router.get('/reports/summary', getFinancialSummary as any);

// Prestamista: manage cobradores
import { createCobrador, getCobradores, updateCobrador, toggleSuspendCobrador, getTenantLogs } from '../controllers/tenantController';
router.get('/cobradores', getCobradores as any);
router.post('/cobradores', createCobrador as any);
router.put('/cobradores/:id', validate({ params: cobradorParamsSchema, body: updateCobradorSchema }), updateCobrador as any);
router.put('/cobradores/:id/suspender', validate({ params: cobradorParamsSchema }), toggleSuspendCobrador as any);
router.get('/tenant/logs', getTenantLogs as any);

// Developer Helper: Endpoint to toggle the current user's subscription status between ACTIVE and EXPIRED
// This allows the user to test the Expired Subscription View block screen on the frontend immediately.
router.post('/dev/toggle-subscription', async (req: AuthenticatedRequest, res: Response | any) => {
  const userId = req.user?.id || 'mock-lender-id-123';

  if (isUsingMemoryStore()) {
    const sub = inMemoryStore.subscriptions.find(s => s.userId === userId);
    if (sub) {
      sub.tipo = sub.tipo === SubscriptionType.ACTIVE ? SubscriptionType.EXPIRED : SubscriptionType.ACTIVE;
      return res.json({ success: true, newStatus: sub.tipo });
    }
    return res.status(404).json({ error: 'Subscription not found' });
  }

  try {
    const sub = await prisma.subscription.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });

    if (sub) {
      const updated = await prisma.subscription.update({
        where: { id: sub.id },
        data: {
          tipo: sub.tipo === SubscriptionType.ACTIVE ? SubscriptionType.EXPIRED : SubscriptionType.ACTIVE
        }
      });
      return res.json({ success: true, newStatus: updated.tipo });
    }

    // Create a subscription if not found
    const newSub = await prisma.subscription.create({
      data: {
        userId,
        tipo: SubscriptionType.EXPIRED,
        validUntil: new Date()
      }
    });
    return res.json({ success: true, newStatus: newSub.tipo });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to toggle status', details: err.message });
  }
});


// Rutas publicas de configuracion SaaS (requiere estar autenticado)
router.get('/plans', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const configs = await PlanManager.getAllPlanConfigs();
    return res.json(configs);
  } catch (err: any) { next(err); }
});

export default router;
