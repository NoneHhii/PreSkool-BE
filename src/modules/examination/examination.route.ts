import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireRole } from "../../middleware/role.middleware.ts";
import * as examinationController from "./examination.controller.ts";

const router = Router();

router.use(authenticate);

// Exams & Rooms
router.get("/exams", requireRole("ADMIN", "TEACHER"), examinationController.getExams);
router.get("/my-exams", requireRole("STUDENT"), examinationController.getMyExams);
router.post("/exams", requireRole("ADMIN"), examinationController.createExam);
router.put("/exams/:examId", requireRole("ADMIN"), examinationController.updateExam);
router.delete("/exams/:examId", requireRole("ADMIN"), examinationController.deleteExam);
router.post("/exams/:examId/rooms", requireRole("ADMIN"), examinationController.assignRooms);
router.get("/exams/:examId/seating", requireRole("ADMIN", "TEACHER"), examinationController.getExamSeating);

// Grades
router.get("/my-grades", requireRole("STUDENT"), examinationController.getMyGrades);
router.get("/classes/:classId/grades", requireRole("TEACHER", "ADMIN"), examinationController.getClassGrades);
router.put("/classes/:classId/weights", requireRole("TEACHER", "ADMIN"), examinationController.updateClassWeights);
router.post("/classes/:classId/grades/batch", requireRole("TEACHER", "ADMIN"), examinationController.batchEnterGrades);
router.put("/classes/:classId/students/:studentId/grades", requireRole("TEACHER"), examinationController.enterGrade);
router.post("/classes/:classId/grades/lock", requireRole("TEACHER"), examinationController.lockClassGrades);
router.post("/classes/:classId/grades/unlock", requireRole("ADMIN"), examinationController.unlockClassGrades);
router.post("/classes/:classId/grades/publish", requireRole("ADMIN"), examinationController.publishClassGrades);
router.put("/classes/:classId/students/:studentId/grades/admin-edit", requireRole("ADMIN"), examinationController.adminEditGrade);

// Question Bank
router.post("/questions", requireRole("TEACHER", "ADMIN"), examinationController.createQuestion);
router.get("/courses/:courseId/questions", requireRole("TEACHER", "ADMIN"), examinationController.getQuestions);

// Rescore Requests
router.post("/rescore-requests", requireRole("STUDENT"), examinationController.submitRescoreRequest);
router.get("/rescore-requests", requireRole("STUDENT", "TEACHER", "ADMIN"), examinationController.getRescoreRequests);
router.put("/rescore-requests/:requestId/teacher-review", requireRole("TEACHER"), examinationController.teacherReviewRescore);
router.put("/rescore-requests/:requestId", requireRole("ADMIN"), examinationController.resolveRescoreRequest);

export default router;
