import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireAdminOrPosition, requireRole, requireTeacherPosition } from "../../middleware/role.middleware.ts";
import * as academicController from "./academic.controller.ts";

const router = Router();

// Middleware to ensure user is authenticated
router.use(authenticate);

// Terms (Học kỳ toàn cục)
router.get("/terms", academicController.getTerms);
router.get("/terms/current", academicController.getCurrentTerm);
router.post("/terms", requireRole("ADMIN"), academicController.createTerm);
router.patch("/terms/:id/activate", requireRole("ADMIN"), academicController.activateTerm);

// Rooms (Phòng học)
router.get("/rooms", requireRole("ADMIN", "TEACHER"), academicController.getRooms);
router.post("/rooms", requireRole("ADMIN"), academicController.createRoom);
router.put("/rooms/:id", requireRole("ADMIN"), academicController.updateRoom);
router.delete("/rooms/:id", requireRole("ADMIN"), academicController.deleteRoom);

// Faculties
router.get("/faculties", academicController.getFaculties);
router.post("/faculties", requireRole("ADMIN"), academicController.createFaculty);
router.put("/faculties/:id", requireRole("ADMIN"), academicController.updateFaculty);
router.delete("/faculties/:id", requireRole("ADMIN"), academicController.deleteFaculty);
router.put("/faculties/:id/leadership", requireRole("ADMIN"), academicController.updateFacultyLeadership);

// Departments (Bộ môn)
router.get("/departments", academicController.getDepartments);
router.post("/departments", requireRole("ADMIN"), academicController.createDepartment);
router.put("/departments/:id", requireRole("ADMIN"), academicController.updateDepartment);
router.delete("/departments/:id", requireRole("ADMIN"), academicController.deleteDepartment);
router.put("/departments/:id/head", requireRole("ADMIN"), academicController.assignDepartmentHead);

// Majors
router.get("/majors", academicController.getMajors);
router.post("/majors", requireRole("ADMIN"), academicController.createMajor);
router.put("/majors/:id", requireRole("ADMIN"), academicController.updateMajor);
router.delete("/majors/:id", requireRole("ADMIN"), academicController.deleteMajor);

// Courses
router.get("/courses", academicController.getCourses);
router.post("/courses", requireRole("ADMIN"), academicController.createCourse);
router.put("/courses/:id", requireRole("ADMIN"), academicController.updateCourse);
router.delete("/courses/:id", requireRole("ADMIN"), academicController.deleteCourse);

// Curriculums (Khung chương trình đào tạo)
router.get("/curriculums", academicController.getCurriculums);
router.get("/curriculums/my", requireRole("STUDENT"), academicController.getMyCurriculum);
router.post("/curriculums", requireRole("ADMIN"), academicController.upsertCurriculum);
router.post("/curriculums/:id/clone", requireRole("ADMIN"), academicController.cloneCurriculum);
router.delete("/curriculums/:id", requireRole("ADMIN"), academicController.deleteCurriculum);

// Classes (Tầng 1 - Admin) — static paths before parameterized :id
router.get("/classes/available", academicController.getAvailableClasses);
router.get("/classes", academicController.getClasses);
router.post("/classes", requireRole("ADMIN"), academicController.createClass);
router.put("/classes/assign-department", requireRole("ADMIN"), academicController.assignClassesDepartment);
router.post("/classes/auto-assign", requireRole("ADMIN"), academicController.autoAssignClasses);
router.post("/classes/auto-assign-teachers", requireRole("ADMIN"), academicController.autoAssignTeachersToAllClasses);
router.post("/classes/cancel-low-enrollment", requireRole("ADMIN"), academicController.cancelLowEnrollmentClasses);
router.put("/classes/:id/teacher", requireRole("ADMIN"), academicController.updateClassTeacher);
router.put("/classes/:id", requireRole("ADMIN"), academicController.updateClass);
router.delete("/classes/:id", requireRole("ADMIN"), academicController.deleteClass);
router.post("/classes/:id/practice-groups", requireRole("ADMIN"), academicController.configurePracticeGroups);
router.put("/classes/:classId/practice-groups/:groupId", requireAdminOrPosition("HEAD_OF_DEPARTMENT"), academicController.updatePracticeGroup);
router.post("/classes/:id/assign-students", requireRole("ADMIN"), academicController.assignStudentsToClass);
router.post("/classes/:id/assign-homeroom", requireRole("ADMIN"), academicController.assignHomeroomToClass);

// Tầng 2a — Trưởng Bộ môn (HEAD_OF_DEPARTMENT)
router.get(
    "/department/classes",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.getDepartmentClasses
);
router.put(
    "/department/classes/:classId/assign",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.assignDepartmentClassTeacher
);
router.put(
    "/department/classes/:id/teacher",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.assignDepartmentClassTeacher
);
router.post(
    "/department/classes/bulk-assign",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.bulkAssignDepartmentClasses
);
router.post(
    "/department/classes/auto-assign",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.autoAssignDepartmentClasses
);
router.post(
    "/department/classes/submit-approval",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.submitDepartmentApproval
);
router.post(
    "/department/classes/withdraw-submission",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.withdrawDepartmentSubmission
);

// Tầng 2b — Trưởng Khoa / Phó Khoa (DEAN / VICE_DEAN)
router.get(
    "/faculty/teaching-plans",
    requireAdminOrPosition("DEAN", "VICE_DEAN"),
    academicController.getFacultyTeachingPlans
);
router.post(
    "/faculty/teaching-plans/approve",
    requireTeacherPosition("DEAN", "VICE_DEAN"),
    academicController.approveFacultyTeachingPlans
);
router.post(
    "/faculty/teaching-plans/reject",
    requireTeacherPosition("DEAN", "VICE_DEAN"),
    academicController.rejectFacultyTeachingPlans
);
router.post(
    "/faculty/teaching-plans/revoke",
    requireAdminOrPosition("DEAN", "VICE_DEAN"),
    academicController.revokeFacultyTeachingPlans
);

// Homeroom Classes
router.get("/homerooms", academicController.getHomeroomClasses);
router.post("/homerooms", requireRole("ADMIN"), academicController.createHomeroomClass);
router.put("/homerooms/:id/advisor", requireRole("ADMIN"), academicController.updateHomeroomAdvisor);
router.put("/homerooms/:id", requireRole("ADMIN"), academicController.updateHomeroomClass);
router.delete("/homerooms/:id", requireRole("ADMIN"), academicController.deleteHomeroomClass);
router.post("/homerooms/auto-assign", requireRole("ADMIN"), academicController.autoAssignHomerooms);
router.post("/homerooms/auto-assign-all", requireRole("ADMIN"), academicController.autoAssignAllFreshmen);
router.post("/homerooms/auto-assign-advisors", requireRole("ADMIN"), academicController.autoAssignAdvisorsToAllHomerooms);

// Schedule & Reschedule Requests
router.get("/schedule", academicController.getSchedule);
router.post("/schedule", requireRole("ADMIN"), academicController.addSchedule);
router.post("/schedule/bulk", requireRole("ADMIN"), academicController.addBulkSchedule);
router.get("/reschedule-requests", requireRole("ADMIN", "TEACHER"), academicController.getRescheduleRequests);
router.put("/reschedule-requests/:id/review", requireAdminOrPosition("DEAN", "VICE_DEAN"), academicController.reviewRescheduleRequest);

// Course Registration (Sinh viên)
router.post("/classes/:id/enroll", requireRole("STUDENT"), academicController.enrollClass);
router.delete("/classes/:id/unenroll", requireRole("STUDENT"), academicController.unenrollClass);

// Attendance
router.get("/attendance/sessions", requireRole("TEACHER", "ADMIN"), academicController.getAttendanceSessions);
router.get("/attendance/schedule/:scheduleId", requireRole("TEACHER", "ADMIN"), academicController.getScheduleAttendanceRoster);
router.post("/attendance/schedule/:scheduleId/lock", requireRole("TEACHER", "ADMIN"), academicController.lockAttendanceSession);
router.post("/attendance/schedule/:scheduleId/unlock", requireRole("ADMIN"), academicController.unlockAttendanceSession);
router.post("/attendance/batch", requireRole("TEACHER", "ADMIN"), academicController.saveAttendanceBatch);
router.post("/attendance", requireRole("TEACHER", "ADMIN"), academicController.markAttendance);
router.get("/attendance/my-stats", requireRole("STUDENT"), academicController.getMyAttendanceStats);
router.get("/attendance/student/:id", academicController.getStudentAttendanceStats);

// Standing & Graduation Audit (Phase P2)
router.post("/standing/evaluate", requireRole("ADMIN"), academicController.evaluateAcademicStanding);
router.get("/standing", requireRole("ADMIN", "TEACHER"), academicController.getAcademicStanding);
router.get("/standing/my", requireRole("STUDENT"), academicController.getAcademicStanding);
router.get("/graduation-audit/my", requireRole("STUDENT"), academicController.getMyGraduationAudit);

// Dashboard Stats (Phase 5)
router.get("/dashboard/admin-stats", requireRole("ADMIN"), academicController.getAdminDashboardStats);
router.get("/dashboard/teacher-stats", requireRole("TEACHER"), academicController.getTeacherDashboardStats);

// UI Lookups & Teacher Management
router.get("/students/unassigned-homeroom", requireRole("ADMIN", "TEACHER"), academicController.getUnassignedHomeroomStudents);
router.get("/students/unassigned", requireRole("ADMIN", "TEACHER"), academicController.getUnassignedStudents);
router.get("/students", requireRole("ADMIN", "TEACHER"), academicController.getStudents);
router.get("/teachers", requireRole("ADMIN", "TEACHER"), academicController.getTeachers);
router.put("/teachers/:id", requireRole("ADMIN"), academicController.updateTeacher);
router.put(
    "/teachers/:id/qualified-courses",
    requireRole("ADMIN", "TEACHER"),
    academicController.updateTeacherQualifiedCourses
);

export default router;
