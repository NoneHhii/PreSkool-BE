import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireNotAuditor, requireRole } from "../../middleware/role.middleware.ts";
import * as financeController from "./finance.controller.ts";

const router = Router();

router.use(authenticate);

// Configs
router.get("/configs", requireRole("ADMIN", "TEACHER"), financeController.getTuitionConfigs);
router.post("/configs", requireNotAuditor, requireRole("ADMIN"), financeController.createTuitionConfig);
router.put("/configs/:id", requireNotAuditor, requireRole("ADMIN"), financeController.updateTuitionConfig);
router.delete("/configs/:id", requireNotAuditor, requireRole("ADMIN"), financeController.deleteTuitionConfig);

// Policy Exemptions
router.get("/policy-exemptions", requireRole("ADMIN", "TEACHER", "STUDENT"), financeController.listPolicyExemptions);
router.post("/policy-exemptions", requireNotAuditor, requireRole("ADMIN"), financeController.createPolicyExemption);
router.put("/policy-exemptions/:id", requireNotAuditor, requireRole("ADMIN"), financeController.updatePolicyExemption);
router.delete("/policy-exemptions/:id", requireNotAuditor, requireRole("ADMIN"), financeController.deletePolicyExemption);

// Invoices
router.get("/invoices", requireRole("ADMIN", "STUDENT"), financeController.getInvoices);
router.get("/invoices/me", requireRole("STUDENT"), financeController.getMyInvoices);
router.post("/invoices/generate", requireNotAuditor, requireRole("ADMIN"), financeController.generateInvoice);
router.post("/invoices/generate-batch", requireNotAuditor, requireRole("ADMIN"), financeController.generateBatchInvoices);
router.post("/invoices/:invoiceId/sync-credits", requireNotAuditor, requireRole("ADMIN"), financeController.syncInvoiceCredits);

// Payments & Reconciliation
router.get("/payments", requireRole("ADMIN", "STUDENT"), financeController.listPayments);
router.post("/payments", requireNotAuditor, financeController.processPayment);
router.post("/payments/student-intent", requireNotAuditor, requireRole("STUDENT"), financeController.createStudentPaymentIntent);
router.put("/payments/:paymentId/confirm", requireNotAuditor, requireRole("ADMIN"), financeController.confirmPayment);
router.put("/payments/:paymentId/reject", requireNotAuditor, requireRole("ADMIN"), financeController.rejectPayment);
router.get("/payments/:paymentId/receipt", requireRole("ADMIN", "STUDENT"), financeController.getPaymentReceipt);

export default router;
