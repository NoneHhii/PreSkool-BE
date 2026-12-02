import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireNotAuditor, requireRole } from "../../middleware/role.middleware.ts";
import * as teacherController from "./teacher.controller.ts";

const router = Router();

router.use(authenticate);

// Phase 2: Teaching Schedule & Attendance
router.get("/my-schedule", requireRole("TEACHER"), teacherController.getMySchedule);
router.get("/assigned-classes", requireRole("TEACHER"), teacherController.getAssignedClasses);
router.get("/classes/:classId/roster", requireRole("TEACHER", "ADMIN"), teacherController.getClassRoster);

router.get("/reschedule-requests/me", requireRole("TEACHER"), teacherController.getMyRescheduleRequests);
router.post("/reschedule-requests", requireNotAuditor, requireRole("TEACHER"), teacherController.submitRescheduleRequest);

router.post("/roll-call", requireNotAuditor, requireRole("TEACHER"), teacherController.performRollCall);
router.post("/teaching-log", requireNotAuditor, requireRole("TEACHER"), teacherController.submitTeachingLog);
router.get("/classes/:classId/absence-warnings", requireRole("TEACHER", "ADMIN"), teacherController.getAbsenceWarning);

export default router;
