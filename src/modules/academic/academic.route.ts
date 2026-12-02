import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireRole, requireTeacherPosition } from "../../middleware/role.middleware.ts";
import * as academicController from "./academic.controller.ts";

const router = Router();

// Middleware to ensure user is authenticated
router.use(authenticate);

// Faculties
router.get("/faculties", academicController.getFaculties);
router.post("/faculties", requireRole("ADMIN"), academicController.createFaculty);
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

// Courses
router.get("/courses", academicController.getCourses);
router.post("/courses", requireRole("ADMIN"), academicController.createCourse);
router.put("/courses/:id", requireRole("ADMIN"), academicController.updateCourse);

// Curriculums (Khung chương trình đào tạo)
router.get("/curriculums", academicController.getCurriculums);
router.get("/curriculums/my", requireRole("STUDENT"), academicController.getMyCurriculum);
router.post("/curriculums", requireRole("ADMIN"), academicController.upsertCurriculum);

// Classes (Tầng 1 - Admin)
router.get("/classes", academicController.getClasses);
router.post("/classes", requireRole("ADMIN"), academicController.createClass);
router.put("/classes/assign-department", requireRole("ADMIN"), academicController.assignClassesDepartment);
router.post("/classes/auto-assign", requireRole("ADMIN"), academicController.autoAssignClasses);
router.post("/classes/auto-assign-teachers", requireRole("ADMIN"), academicController.autoAssignTeachersToAllClasses);
router.put("/classes/:id/teacher", requireRole("ADMIN"), academicController.updateClassTeacher);
router.put("/classes/:id", requireRole("ADMIN"), academicController.updateClassTeacher);
router.post("/classes/:id/practice-groups", requireRole("ADMIN"), academicController.configurePracticeGroups);
router.post("/classes/:id/assign-students", requireRole("ADMIN"), academicController.assignStudentsToClass);
router.post("/classes/:id/assign-homeroom", requireRole("ADMIN"), academicController.assignHomeroomToClass);

// Tầng 2a — Trưởng Bộ môn (HEAD_OF_DEPARTMENT)
router.get(
    "/department/classes",
    requireTeacherPosition("HEAD_OF_DEPARTMENT"),
    academicController.getDepartmentClasses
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

// Tầng 2b — Trưởng Khoa / Phó Khoa (DEAN / VICE_DEAN)
router.get(
    "/faculty/teaching-plans",
    requireTeacherPosition("DEAN", "VICE_DEAN"),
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

// Homeroom Classes
router.get("/homerooms", academicController.getHomeroomClasses);
router.post("/homerooms", requireRole("ADMIN"), academicController.createHomeroomClass);
router.post("/homerooms/auto-assign", requireRole("ADMIN"), academicController.autoAssignHomerooms);
router.post("/homerooms/auto-assign-all", requireRole("ADMIN"), academicController.autoAssignAllFreshmen);
router.post("/homerooms/auto-assign-advisors", requireRole("ADMIN"), academicController.autoAssignAdvisorsToAllHomerooms);
router.put("/homerooms/:id/advisor", requireRole("ADMIN"), academicController.updateHomeroomAdvisor);
router.put("/homerooms/:id", requireRole("ADMIN"), academicController.updateHomeroomAdvisor);

// Schedule
router.get("/schedule", academicController.getSchedule);
router.post("/schedule", requireRole("ADMIN"), academicController.addSchedule);
router.post("/schedule/bulk", requireRole("ADMIN"), academicController.addBulkSchedule);

// Course Registration (Sinh viên)
router.get("/classes/available", academicController.getAvailableClasses);
router.post("/classes/:id/enroll", requireRole("STUDENT"), academicController.enrollClass);
router.delete("/classes/:id/unenroll", requireRole("STUDENT"), academicController.unenrollClass);

// Attendance
router.get("/attendance/sessions", requireRole("TEACHER", "ADMIN"), academicController.getAttendanceSessions);
router.get("/attendance/schedule/:scheduleId", requireRole("TEACHER", "ADMIN"), academicController.getScheduleAttendanceRoster);
router.post("/attendance/batch", requireRole("TEACHER", "ADMIN"), academicController.saveAttendanceBatch);
router.post("/attendance", requireRole("TEACHER", "ADMIN"), academicController.markAttendance);
router.get("/attendance/my-stats", requireRole("STUDENT"), academicController.getMyAttendanceStats);
router.get("/attendance/student/:id", academicController.getStudentAttendanceStats);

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
