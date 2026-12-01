import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireRole } from "../../middleware/role.middleware.ts";
import * as financeController from "./finance.controller.ts";

const router = Router();

router.use(authenticate);

// Configs
router.get("/configs", requireRole("ADMIN", "TEACHER"), financeController.getTuitionConfigs);
router.post("/configs", requireRole("ADMIN"), financeController.createTuitionConfig);
router.put("/configs/:id", requireRole("ADMIN"), financeController.updateTuitionConfig);
router.delete("/configs/:id", requireRole("ADMIN"), financeController.deleteTuitionConfig);

// Invoices
router.get("/invoices", requireRole("ADMIN", "STUDENT"), financeController.getInvoices);
router.get("/invoices/me", requireRole("STUDENT"), financeController.getMyInvoices);
router.post("/invoices/generate", requireRole("ADMIN"), financeController.generateInvoice);
router.post("/invoices/generate-batch", requireRole("ADMIN"), financeController.generateBatchInvoices);

// Payments
router.post("/payments", requireRole("ADMIN", "STUDENT"), financeController.processPayment);

export default router;
