import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireRole } from "../../middleware/role.middleware.ts";
import * as registrationController from "./registration.controller.ts";

const router = Router();

router.use(authenticate);

// Registration Periods
router.get("/periods", requireRole("ADMIN", "TEACHER", "STUDENT"), registrationController.getRegistrationPeriods);
router.post("/periods", requireRole("ADMIN"), registrationController.createRegistrationPeriod);
router.put("/periods/:id", requireRole("ADMIN"), registrationController.updateRegistrationPeriod);
router.delete("/periods/:id", requireRole("ADMIN"), registrationController.deleteRegistrationPeriod);
router.patch("/periods/:id/status", requireRole("ADMIN"), registrationController.updatePeriodStatus);

// Available Classes for Registration
router.get("/available-classes", requireRole("STUDENT", "ADMIN"), registrationController.getAvailableClasses);

// Auto-enrollment for freshmen/cohorts
router.post("/auto-enroll-batch", requireRole("ADMIN"), registrationController.autoEnrollBatch);

// Manual override (for Admins)
router.post("/manual-override", requireRole("ADMIN"), registrationController.manualOverrideEnroll);

// Student Self-Enrollment
router.post("/classes/:classId/enroll", requireRole("STUDENT"), registrationController.enrollStudent);
router.post("/classes/:classId/withdraw", requireRole("STUDENT"), registrationController.withdrawCourseOfficial);
router.post("/classes/:classId/waitlist", requireRole("STUDENT"), registrationController.joinWaitlist);
router.delete("/classes/:classId/waitlist", requireRole("STUDENT"), registrationController.leaveWaitlist);
router.patch("/classes/:classId/practice-group", requireRole("STUDENT"), registrationController.switchPracticeGroup);
router.delete("/classes/:classId/unenroll", requireRole("STUDENT"), registrationController.unenrollStudent);

export default router;
