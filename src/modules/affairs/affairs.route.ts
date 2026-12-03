import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireNotAuditor, requireRole } from "../../middleware/role.middleware.ts";
import * as affairsController from "./affairs.controller.ts";

const router = Router();

router.use(authenticate);

// Training Points
router.get("/training-points/me", requireRole("STUDENT"), affairsController.getMyTrainingPoints);
router.get("/training-points/students/:studentId", requireRole("STUDENT", "TEACHER", "ADMIN"), affairsController.getStudentTrainingPoints);
router.post("/training-points/students/:studentId/years/:academicYear/semesters/:semester", requireNotAuditor, requireRole("STUDENT", "TEACHER", "ADMIN"), affairsController.gradeTrainingPoint);

// Student Requests
router.get("/requests/me", requireRole("STUDENT"), affairsController.getMyRequests);
router.post("/requests", requireNotAuditor, requireRole("STUDENT"), affairsController.createStudentRequest);

router.get("/requests", requireRole("STUDENT", "TEACHER", "ADMIN"), affairsController.getAllRequests);
router.put("/requests/:requestId", requireNotAuditor, requireRole("ADMIN", "TEACHER"), affairsController.updateStudentRequest);

// Scholarships (Học bổng)
router.get("/scholarships", requireRole("ADMIN", "TEACHER", "STUDENT"), affairsController.listScholarships);
router.post("/scholarships", requireNotAuditor, requireRole("ADMIN"), affairsController.createScholarship);
router.put("/scholarships/:id", requireNotAuditor, requireRole("ADMIN"), affairsController.updateScholarship);
router.get("/scholarships/:id/eligible", requireRole("ADMIN"), affairsController.getEligibleStudentsForScholarship);
router.post("/scholarships/:id/grant", requireNotAuditor, requireRole("ADMIN"), affairsController.grantScholarship);

// Discipline Records (Kỷ luật)
router.get("/discipline", requireRole("ADMIN", "TEACHER", "STUDENT"), affairsController.listDisciplineRecords);
router.post("/discipline", requireNotAuditor, requireRole("ADMIN"), affairsController.createDisciplineRecord);
router.delete("/discipline/:id", requireNotAuditor, requireRole("ADMIN"), affairsController.deleteDisciplineRecord);

// Teacher Evaluations (Khảo sát giảng viên)
router.get("/evaluations/surveys", requireRole("ADMIN", "TEACHER", "STUDENT"), affairsController.listEvaluationSurveys);
router.post("/evaluations/surveys", requireNotAuditor, requireRole("ADMIN"), affairsController.createEvaluationSurvey);
router.put("/evaluations/surveys/:id", requireNotAuditor, requireRole("ADMIN"), affairsController.updateEvaluationSurvey);
router.delete("/evaluations/surveys/:id", requireNotAuditor, requireRole("ADMIN"), affairsController.deleteEvaluationSurvey);
router.post("/evaluations/surveys/:surveyId/submit", requireNotAuditor, requireRole("STUDENT"), affairsController.submitEvaluation);
router.get("/evaluations/surveys/:surveyId/results", requireRole("ADMIN", "TEACHER"), affairsController.getEvaluationSurveyResults);

export default router;
