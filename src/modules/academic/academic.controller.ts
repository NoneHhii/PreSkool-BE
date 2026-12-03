import type { Request, Response } from "express";
import * as academicService from "./academic.service.ts";
import * as extService from "./academic.extensions.service.ts";
import * as validation from "./academic.validation.ts";
import prisma from "../../config/prisma.ts";
import { handleControllerError } from "../../utils/errors.ts";

// Faculties
export const getFaculties = async (_req: Request, res: Response) => {
    try {
        const faculties = await academicService.getFaculties();
        return res.status(200).json({ message: "Success", data: faculties });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const createFaculty = async (req: Request, res: Response) => {
    try {
        const result = validation.createFacultySchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const faculty = await academicService.createFaculty(result.data);
        return res.status(201).json({ message: "Faculty created", data: faculty });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const updateFacultyLeadership = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.updateFacultyLeadershipSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const updated = await academicService.updateFacultyLeadership(id, result.data);
        return res.status(200).json({ message: "Faculty leadership updated", data: updated });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// Departments (Bộ môn)
export const getDepartments = async (req: Request, res: Response) => {
    try {
        const facultyId = req.query.facultyId as string | undefined;
        const departments = await academicService.getDepartments(facultyId);
        return res.status(200).json({ message: "Success", data: departments });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const createDepartment = async (req: Request, res: Response) => {
    try {
        const result = validation.createDepartmentSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const dept = await academicService.createDepartment(result.data);
        return res.status(201).json({ message: "Department created", data: dept });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const updateDepartment = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.updateDepartmentSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const updated = await academicService.updateDepartment(id, result.data);
        return res.status(200).json({ message: "Department updated", data: updated });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const deleteDepartment = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        await academicService.deleteDepartment(id);
        return res.status(200).json({ message: "Department deleted" });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const assignDepartmentHead = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.assignDepartmentHeadSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const updated = await academicService.assignDepartmentHead(id, result.data.headId);
        return res.status(200).json({ message: "Department head assigned", data: updated });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// Majors
export const getMajors = async (_req: Request, res: Response) => {
    try {
        const majors = await academicService.getMajors();
        return res.status(200).json({ message: "Success", data: majors });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const createMajor = async (req: Request, res: Response) => {
    try {
        const result = validation.createMajorSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const major = await academicService.createMajor(result.data);
        return res.status(201).json({ message: "Major created", data: major });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// Courses
export const getCourses = async (_req: Request, res: Response) => {
    try {
        const courses = await academicService.getCourses();
        return res.status(200).json({ message: "Success", data: courses });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const createCourse = async (req: Request, res: Response) => {
    try {
        const result = validation.createCourseSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const course = await academicService.createCourse(result.data);
        return res.status(201).json({ message: "Course created", data: course });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const updateCourse = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.updateCourseSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const updated = await academicService.updateCourse(id, result.data);
        return res.status(200).json({ message: "Course updated", data: updated });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// Classes
export const getClasses = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const { mine, academicYear, semester, courseId, assignmentStatus } = req.query;
        const classes = await academicService.getClasses(user, {
            mine: mine === "true",
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
            courseId: courseId as string | undefined,
            assignmentStatus: assignmentStatus as string | undefined,
        });
        return res.status(200).json({ message: "Success", data: classes });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createClass = async (req: Request, res: Response) => {
    try {
        const result = validation.createClassSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const newClass = await academicService.createClass(result.data);
        return res.status(201).json({ message: "Class created", data: newClass });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const configurePracticeGroups = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.configurePracticeGroupsSchema.safeParse(req.body ?? {});
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu cấu hình nhóm thực hành không hợp lệ",
                errors: result.error.flatten(),
            });
        }
        const groups = await academicService.configurePracticeGroups(id, result.data.groups);
        return res.status(200).json({ message: "Cấu hình nhóm thực hành thành công", data: groups });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const assignClassesDepartment = async (req: Request, res: Response) => {
    try {
        const result = validation.assignClassesDepartmentSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const data = await academicService.assignClassesToDepartment(result.data.classIds, result.data.departmentId);
        return res.status(200).json({ message: data.message, data });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const assignStudentsToClass = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const result = validation.assignStudentsSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const assignResult = await academicService.assignStudentsToClass(id as string, result.data.studentIds);
        return res.status(200).json({ message: "Students assigned", data: assignResult });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// Schedule
export const getSchedule = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const includeTentative = req.query.includeTentative === "true";
        const schedules = await academicService.getSchedule(user.userId, user.role, includeTentative);
        return res.status(200).json({ message: "Success", data: schedules });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const addSchedule = async (req: Request, res: Response) => {
    try {
        const result = validation.addScheduleSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const schedule = await academicService.addSchedule(result.data);
        return res.status(201).json({ message: "Schedule added", data: schedule });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

// Attendance
export const getAttendanceSessions = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const { classId, date, startDate, endDate } = req.query;
        const data = await academicService.getAttendanceSessions(user, {
            classId: classId as string | undefined,
            date: date as string | undefined,
            startDate: startDate as string | undefined,
            endDate: endDate as string | undefined,
        });
        return res.status(200).json({ message: "Lấy danh sách buổi điểm danh thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getScheduleAttendanceRoster = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const scheduleId = req.params.scheduleId as string;
        const data = await academicService.getScheduleAttendanceRoster(user, scheduleId);
        return res.status(200).json({ message: "Lấy danh sách điểm danh buổi học thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const saveAttendanceBatch = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const result = validation.batchAttendanceSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu điểm danh hàng loạt không hợp lệ",
                errors: result.error.flatten(),
            });
        }
        const data = await academicService.saveAttendanceBatch(user, result.data.scheduleId, result.data.records);
        return res.status(200).json({
            message: `Đã lưu điểm danh cho ${data.savedCount} sinh viên`,
            data,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const markAttendance = async (req: Request, res: Response) => {
    try {
        const result = validation.markAttendanceSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const attendance = await academicService.markAttendance(result.data);
        return res.status(200).json({ message: "Điểm danh thành công", data: attendance });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyAttendanceStats = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        if (!user?.studentId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ sinh viên mới có thống kê chuyên cần cá nhân",
            });
        }
        const stats = await academicService.getStudentAttendanceStats(user.studentId, user);
        return res.status(200).json({ message: "Lấy thống kê chuyên cần thành công", data: stats });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getStudentAttendanceStats = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const user = (req as any).user;
        const stats = await academicService.getStudentAttendanceStats(id as string, user);
        return res.status(200).json({ message: "Lấy thống kê chuyên cần thành công", data: stats });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

// Utilities & Teacher Management
export const getStudents = async (req: Request, res: Response) => {
    try {
        const { homeroomClassId, majorId, cohort, search } = req.query;
        const students = await academicService.getStudents({
            homeroomClassId: homeroomClassId as string | undefined,
            majorId: majorId as string | undefined,
            cohort: cohort as string | undefined,
            search: search as string | undefined,
        });
        return res.status(200).json({ message: "Success", data: students });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getTeachers = async (req: Request, res: Response) => {
    try {
        const { facultyId, departmentId, position, contractType, academicDegree, search, academicYear, semester } = req.query;
        const teachers = await academicService.getTeachers({
            facultyId: facultyId as string | undefined,
            departmentId: departmentId as string | undefined,
            position: position as string | undefined,
            contractType: contractType as string | undefined,
            academicDegree: academicDegree as string | undefined,
            search: search as string | undefined,
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
        });
        return res.status(200).json({ message: "Success", data: teachers });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const updateTeacher = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.updateTeacherSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const updated = await academicService.updateTeacher(id, result.data);
        return res.status(200).json({ message: "Teacher updated", data: updated });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const updateTeacherQualifiedCourses = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const userPositions = user?.teacher?.effectivePositions ?? (user?.teacher?.position ? [user.teacher.position] : []);
        if (user?.role === "TEACHER" && !userPositions.some((p: string) => ["HEAD_OF_DEPARTMENT", "DEAN", "VICE_DEAN"].includes(p))) {
            return res.status(403).json({ message: "Forbidden: Chỉ Admin hoặc Trưởng BM/Khoa mới được gán chuyên môn giảng dạy" });
        }
        const id = req.params.id as string;
        const result = validation.updateTeacherQualifiedCoursesSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const updated = await academicService.updateTeacherQualifiedCourses(id, result.data.courseIds);
        return res.status(200).json({ message: "Qualified courses updated", data: updated });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const getUnassignedStudents = async (req: Request, res: Response) => {
    try {
        const { cohort, majorId, courseId } = req.query;
        const students = await academicService.getUnassignedStudents(
            cohort as string,
            majorId as string,
            courseId as string
        );
        return res.status(200).json({ message: "Success", data: students });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const autoAssignClasses = async (req: Request, res: Response) => {
    try {
        const result = validation.autoAssignClassesSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const assignResult = await academicService.autoAssignClasses(result.data);
        return res.status(200).json({ message: "Success", data: assignResult });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// Homeroom Classes
export const getHomeroomClasses = async (_req: Request, res: Response) => {
    try {
        const homerooms = await academicService.getHomeroomClasses();
        return res.status(200).json({ message: "Success", data: homerooms });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const createHomeroomClass = async (req: Request, res: Response) => {
    try {
        const result = validation.createHomeroomClassSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const homeroom = await academicService.createHomeroomClass(result.data);
        return res.status(201).json({ message: "Homeroom created", data: homeroom });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const assignHomeroomToClass = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const result = validation.assignHomeroomSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const assignResult = await academicService.assignHomeroomToClass(id as string, result.data.homeroomClassId);
        return res.status(200).json({ message: "Success", data: assignResult });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const getUnassignedHomeroomStudents = async (req: Request, res: Response) => {
    try {
        const { cohort, majorId } = req.query;
        const students = await academicService.getUnassignedHomeroomStudents(
            cohort as string,
            majorId as string
        );
        return res.status(200).json({ message: "Success", data: students });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const autoAssignHomerooms = async (req: Request, res: Response) => {
    try {
        const result = validation.autoAssignHomeroomsSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const assignResult = await academicService.autoAssignHomerooms(result.data);
        return res.status(200).json({ message: "Success", data: assignResult });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const autoAssignAllFreshmen = async (req: Request, res: Response) => {
    try {
        const cohort = req.body?.cohort as string | undefined;
        const result = await academicService.autoAssignAllFreshmen(cohort);
        return res.status(200).json({ message: "Success", data: result });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const addBulkSchedule = async (req: Request, res: Response) => {
    try {
        const result = validation.addBulkScheduleSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
        const scheduleResult = await academicService.addBulkSchedule(result.data);
        return res.status(201).json({ message: "Success", data: scheduleResult });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getAvailableClasses = async (req: Request, res: Response) => {
    try {
        const { academicYear, semester, courseId } = req.query;
        if (!academicYear || !semester) {
            return res.status(400).json({ message: "academicYear and semester are required" });
        }
        const classes = await academicService.getAvailableClasses(
            academicYear as string,
            parseInt(semester as string),
            courseId as string
        );
        return res.status(200).json({ message: "Success", data: classes });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const enrollClass = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        let studentId = req.body.studentId;
        if (!studentId) {
            const userId = (req as any).user?.id;
            const student = await prisma.student.findUnique({ where: { userId } });
            if (!student) return res.status(403).json({ message: "Chỉ sinh viên mới được đăng ký môn học" });
            studentId = student.id;
        }

        const enrollment = await academicService.enrollClass(studentId, id as string);
        return res.status(201).json({ message: "Đăng ký thành công", data: enrollment });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const unenrollClass = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        let studentId = req.body.studentId;
        if (!studentId) {
            const userId = (req as any).user?.id;
            const student = await prisma.student.findUnique({ where: { userId } });
            if (!student) return res.status(403).json({ message: "Chỉ sinh viên mới được rút môn học" });
            studentId = student.id;
        }

        const enrollment = await academicService.unenrollClass(studentId, id as string);
        return res.status(200).json({ message: "Rút môn học thành công", data: enrollment });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const updateHomeroomAdvisor = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const advisorId = req.body.advisorId || req.body.teacherId;
        if (!advisorId) return res.status(400).json({ message: "advisorId is required" });
        const updated = await academicService.updateHomeroomAdvisor(id as string, advisorId);
        return res.status(200).json({ message: "Cập nhật cố vấn học tập thành công", data: updated });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const autoAssignAdvisorsToAllHomerooms = async (_req: Request, res: Response) => {
    try {
        const result = await academicService.autoAssignAdvisorsToAllHomerooms();
        return res.status(200).json({ message: `Đã tự động phân bổ Cố vấn học tập cho ${result.updatedCount} lớp!`, data: result });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const updateClassTeacher = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const teacherId = req.body.teacherId;
        const forceOverride = Boolean(req.body.forceOverride);
        if (!teacherId) return res.status(400).json({ message: "teacherId is required" });
        const updated = await academicService.updateClassTeacher(id as string, teacherId, forceOverride);
        return res.status(200).json({ message: "Phân công giảng viên cho lớp thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const autoAssignTeachersToAllClasses = async (req: Request, res: Response) => {
    try {
        const parsed = validation.autoAssignTeachersSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });

        const result = await academicService.autoAssignTeachersToAllClasses({
            academicYear: parsed.data.academicYear,
            semester: parsed.data.semester,
            departmentId: parsed.data.departmentId,
            statusAfterAssign: "DRAFT",
        });
        return res.status(200).json({
            message: `Đã tự động phân công Giảng viên cho ${result.assignedCount}/${result.totalProcessed} lớp học phần!`,
            data: result
        });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// =============================================================================
// TẦNG 2a — TRƯỞNG BỘ MÔN (HEAD_OF_DEPARTMENT)
// =============================================================================

export const getDepartmentClasses = async (req: Request, res: Response) => {
    try {
        const departmentId = (req as any).user?.teacher?.departmentId;
        if (!departmentId) return res.status(400).json({ message: "Tài khoản Trưởng bộ môn chưa được gắn Bộ môn" });

        const { academicYear, semester, assignmentStatus } = req.query;
        const classes = await academicService.getDepartmentClasses(departmentId, {
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
            assignmentStatus: assignmentStatus as string | undefined,
        });
        return res.status(200).json({ message: "Success", data: classes });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const assignDepartmentClassTeacher = async (req: Request, res: Response) => {
    try {
        const departmentId = (req as any).user?.teacher?.departmentId;
        if (!departmentId) return res.status(400).json({ message: "Tài khoản Trưởng bộ môn chưa được gắn Bộ môn" });

        const classId = (req.params.classId || req.params.id) as string;
        const { teacherId, allowOverload, strictQualifiedCheck, strictConflictCheck } = req.body || {};
        if (!teacherId) return res.status(400).json({ message: "teacherId is required" });

        const result = await academicService.assignTeacherToDepartmentClass(departmentId, classId, teacherId, {
            allowOverload,
            strictQualifiedCheck,
            strictConflictCheck,
        });
        return res.status(200).json({
            message: result.warning ? `Phân công thành công (${result.warning})` : "Phân công giảng viên thành công",
            data: result
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const bulkAssignDepartmentClasses = async (req: Request, res: Response) => {
    try {
        const departmentId = (req as any).user?.teacher?.departmentId;
        if (!departmentId) return res.status(400).json({ message: "Tài khoản Trưởng bộ môn chưa được gắn Bộ môn" });

        const parsed = validation.departmentBulkAssignSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });

        const result = await academicService.bulkAssignDepartmentClasses(departmentId, parsed.data.assignments);
        return res.status(200).json({ message: "Bulk assignment completed", data: result });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const autoAssignDepartmentClasses = async (req: Request, res: Response) => {
    try {
        const departmentId = (req as any).user?.teacher?.departmentId;
        if (!departmentId) return res.status(400).json({ message: "Tài khoản Trưởng bộ môn chưa được gắn Bộ môn" });

        const { academicYear, semester } = req.body || {};
        const result = await academicService.autoAssignTeachersToAllClasses({
            academicYear,
            semester: semester !== undefined ? Number(semester) : undefined,
            departmentId,
            statusAfterAssign: "DRAFT",
        });
        return res.status(200).json({
            message: `Bộ môn đã tự động phân công ${result.assignedCount}/${result.totalProcessed} lớp học phần`,
            data: result
        });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const submitDepartmentApproval = async (req: Request, res: Response) => {
    try {
        const departmentId = (req as any).user?.teacher?.departmentId;
        if (!departmentId) return res.status(400).json({ message: "Tài khoản Trưởng bộ môn chưa được gắn Bộ môn" });

        const parsed = validation.submitApprovalSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });

        const result = await academicService.submitDepartmentApproval(departmentId, parsed.data);
        return res.status(200).json({ message: result.message, data: result });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// =============================================================================
// TẦNG 2b — TRƯỞNG KHOA / PHÓ KHOA (DEAN / VICE_DEAN)
// =============================================================================

export const getFacultyTeachingPlans = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const facultyId = user?.teacher?.facultyId ?? (user?.role === "ADMIN" ? (req.query.facultyId as string | undefined) ?? null : undefined);
        if (facultyId === undefined) return res.status(400).json({ message: "Tài khoản Lãnh đạo Khoa chưa được gắn Khoa" });

        const { departmentId, academicYear, semester, assignmentStatus, status } = req.query;
        const plans = await academicService.getFacultyTeachingPlans(facultyId, {
            departmentId: departmentId as string | undefined,
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
            assignmentStatus: assignmentStatus as string | undefined,
            status: status as string | undefined,
        });
        return res.status(200).json({ message: "Success", data: plans });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const approveFacultyTeachingPlans = async (req: Request, res: Response) => {
    try {
        const teacher = (req as any).user?.teacher;
        if (!teacher?.facultyId) return res.status(400).json({ message: "Tài khoản Lãnh đạo Khoa chưa được gắn Khoa" });

        const parsed = validation.facultyApprovePlansSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });

        const result = await academicService.approveFacultyTeachingPlans(teacher.facultyId, teacher.id, parsed.data);
        return res.status(200).json({ message: result.message, data: result });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

export const rejectFacultyTeachingPlans = async (req: Request, res: Response) => {
    try {
        const facultyId = (req as any).user?.teacher?.facultyId;
        if (!facultyId) return res.status(400).json({ message: "Tài khoản Lãnh đạo Khoa chưa được gắn Khoa" });

        const parsed = validation.facultyRejectPlansSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });

        const result = await academicService.rejectFacultyTeachingPlans(
            facultyId,
            parsed.data.classIds,
            parsed.data.reason
        );
        return res.status(200).json({ message: result.message, data: result });
    } catch (error: any) {
        return res.status(400).json({ message: error.message });
    }
};

// =============================================================================
// PHASE 5 — DASHBOARD STATS
// =============================================================================

export const getAdminDashboardStats = async (_req: Request, res: Response) => {
    try {
        const data = await academicService.getAdminDashboardStats();
        return res.status(200).json({ message: "Lấy thống kê tổng quan Admin thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getTeacherDashboardStats = async (req: Request, res: Response) => {
    try {
        const teacherId = (req as any).user?.teacherId;
        if (!teacherId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ giảng viên mới có thể xem thống kê này",
            });
        }
        const data = await academicService.getTeacherDashboardStats(teacherId);
        return res.status(200).json({ message: "Lấy thống kê giảng viên thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

// =============================================================================
// CURRICULUM (KHUNG CHƯƠNG TRÌNH)
// =============================================================================

export const getCurriculums = async (req: Request, res: Response) => {
    try {
        const { majorId, cohort } = req.query;
        const data = await academicService.getCurriculums({
            majorId: majorId as string | undefined,
            cohort: cohort as string | undefined,
        });
        return res.status(200).json({ message: "Lấy khung chương trình thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyCurriculum = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user?.studentId;
        if (!studentId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ sinh viên mới có thể tra cứu khung chương trình cá nhân",
            });
        }
        const data = await academicService.getMyCurriculum(studentId);
        return res.status(200).json({ message: "Lấy khung chương trình sinh viên thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const upsertCurriculum = async (req: Request, res: Response) => {
    try {
        const parsed = validation.upsertCurriculumSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu khung chương trình không hợp lệ",
                errors: parsed.error.flatten(),
            });
        }
        const data = await academicService.upsertCurriculum(parsed.data);
        return res.status(201).json({ message: "Lưu khung chương trình thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

// =============================================================================
// TERMS, ROOMS, EXTENDED CRUD, ATTENDANCE LOCK, RESCHEDULE, STANDING
// =============================================================================

export const getTerms = async (_req: Request, res: Response) => {
    try {
        const data = await extService.getTerms();
        return res.status(200).json({ message: "Lấy danh sách học kỳ thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getCurrentTerm = async (_req: Request, res: Response) => {
    try {
        const data = await extService.getCurrentTerm();
        return res.status(200).json({ message: "Lấy học kỳ hiện tại thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createTerm = async (req: Request, res: Response) => {
    try {
        const parsed = validation.createTermSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu học kỳ không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.createTerm(parsed.data);
        return res.status(201).json({ message: "Tạo học kỳ thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const activateTerm = async (req: Request, res: Response) => {
    try {
        const parsed = validation.activateTermSchema.safeParse(req.body ?? {});
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu kích hoạt học kỳ không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.activateTerm(req.params.id as string, parsed.data.phase);
        return res.status(200).json({ message: "Kích hoạt học kỳ hiện tại thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getRooms = async (req: Request, res: Response) => {
    try {
        const { roomType, minCapacity, isActive } = req.query;
        const data = await extService.getRooms({
            roomType: roomType as string | undefined,
            minCapacity: minCapacity ? parseInt(minCapacity as string, 10) : undefined,
            isActive: isActive !== undefined ? isActive === "true" : undefined,
        });
        return res.status(200).json({ message: "Lấy danh sách phòng học thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createRoom = async (req: Request, res: Response) => {
    try {
        const parsed = validation.createRoomSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu phòng học không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.createRoom(parsed.data);
        return res.status(201).json({ message: "Tạo phòng học thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateRoom = async (req: Request, res: Response) => {
    try {
        const parsed = validation.updateRoomSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật phòng không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.updateRoom(req.params.id as string, parsed.data);
        return res.status(200).json({ message: "Cập nhật phòng học thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteRoom = async (req: Request, res: Response) => {
    try {
        await extService.deleteRoom(req.params.id as string);
        return res.status(200).json({ message: "Xóa phòng học thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateFaculty = async (req: Request, res: Response) => {
    try {
        const parsed = validation.updateFacultySchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu Khoa không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.updateFaculty(req.params.id as string, parsed.data);
        return res.status(200).json({ message: "Cập nhật Khoa thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteFaculty = async (req: Request, res: Response) => {
    try {
        await extService.deleteFaculty(req.params.id as string);
        return res.status(200).json({ message: "Xóa Khoa thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateMajor = async (req: Request, res: Response) => {
    try {
        const parsed = validation.updateMajorSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu Ngành không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.updateMajor(req.params.id as string, parsed.data);
        return res.status(200).json({ message: "Cập nhật Ngành thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteMajor = async (req: Request, res: Response) => {
    try {
        await extService.deleteMajor(req.params.id as string);
        return res.status(200).json({ message: "Xóa Ngành thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateHomeroomClass = async (req: Request, res: Response) => {
    try {
        const parsed = validation.updateHomeroomSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu lớp hành chính không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.updateHomeroomClass(req.params.id as string, parsed.data);
        return res.status(200).json({ message: "Cập nhật lớp hành chính thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteHomeroomClass = async (req: Request, res: Response) => {
    try {
        await extService.deleteHomeroomClass(req.params.id as string);
        return res.status(200).json({ message: "Xóa lớp hành chính thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteCourse = async (req: Request, res: Response) => {
    try {
        await extService.deleteCourse(req.params.id as string);
        return res.status(200).json({ message: "Xóa môn học thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const cloneCurriculum = async (req: Request, res: Response) => {
    try {
        const parsed = validation.cloneCurriculumSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu nhân bản CTĐT không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.cloneCurriculum(req.params.id as string, parsed.data);
        return res.status(201).json({ message: "Nhân bản CTĐT thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteCurriculum = async (req: Request, res: Response) => {
    try {
        await extService.deleteCurriculum(req.params.id as string);
        return res.status(200).json({ message: "Xóa CTĐT thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateClass = async (req: Request, res: Response) => {
    try {
        const parsed = validation.updateClassSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật lớp không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.updateClass(req.params.id as string, parsed.data);
        return res.status(200).json({ message: "Cập nhật lớp học phần thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteClass = async (req: Request, res: Response) => {
    try {
        await extService.deleteClass(req.params.id as string);
        return res.status(200).json({ message: "Xóa lớp học phần thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const cancelLowEnrollmentClasses = async (req: Request, res: Response) => {
    try {
        const parsed = validation.cancelLowEnrollmentSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu hủy lớp thiếu sĩ số không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.cancelLowEnrollmentClasses(parsed.data);
        return res.status(200).json({ message: "Xử lý hủy lớp thiếu sĩ số thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updatePracticeGroup = async (req: Request, res: Response) => {
    try {
        const parsed = validation.updatePracticeGroupSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật nhóm thực hành không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.updatePracticeGroup(req.params.classId as string, req.params.groupId as string, parsed.data);
        return res.status(200).json({ message: "Cập nhật nhóm thực hành thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const withdrawDepartmentSubmission = async (req: Request, res: Response) => {
    try {
        const departmentId = (req as any).user?.teacher?.departmentId;
        if (!departmentId) return res.status(400).json({ statusCode: 400, errorCode: "NO_DEPARTMENT", message: "Tài khoản Trưởng bộ môn chưa được gắn Bộ môn" });
        const classIds = Array.isArray(req.body?.classIds) ? req.body.classIds : [];
        const data = await academicService.withdrawDepartmentSubmission(departmentId, classIds);
        return res.status(200).json({ message: data.message, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const revokeFacultyTeachingPlans = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const facultyId = user?.teacher?.facultyId ?? (user?.role === "ADMIN" ? null : undefined);
        if (facultyId === undefined) return res.status(400).json({ statusCode: 400, errorCode: "NO_FACULTY", message: "Tài khoản chưa được gắn Khoa" });

        const parsed = validation.facultyRejectPlansSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu thu hồi không hợp lệ", errors: parsed.error.flatten() });
        const data = await academicService.revokeFacultyTeachingPlans(facultyId, parsed.data.classIds, parsed.data.reason);
        return res.status(200).json({ message: data.message, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const lockAttendanceSession = async (req: Request, res: Response) => {
    try {
        const data = await extService.lockAttendanceSession(req.params.scheduleId as string, (req as any).user);
        return res.status(200).json({ message: "Đã khóa buổi điểm danh", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const unlockAttendanceSession = async (req: Request, res: Response) => {
    try {
        const data = await extService.unlockAttendanceSession(req.params.scheduleId as string);
        return res.status(200).json({ message: "Đã mở khóa buổi điểm danh", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getRescheduleRequests = async (req: Request, res: Response) => {
    try {
        const data = await extService.getRescheduleRequests((req as any).user, {
            status: req.query.status as string | undefined,
        });
        return res.status(200).json({ message: "Lấy danh sách yêu cầu dời lịch thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const reviewRescheduleRequest = async (req: Request, res: Response) => {
    try {
        const parsed = validation.reviewRescheduleSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu duyệt dời lịch không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.reviewRescheduleRequest(req.params.id as string, (req as any).user.userId, parsed.data);
        return res.status(200).json({ message: "Xử lý yêu cầu dời lịch thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const evaluateAcademicStanding = async (req: Request, res: Response) => {
    try {
        const parsed = validation.evaluateStandingSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu xét học vụ không hợp lệ", errors: parsed.error.flatten() });
        const data = await extService.evaluateAcademicStanding(parsed.data, (req as any).user.userId);
        return res.status(200).json({ message: "Xét cảnh báo học vụ thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getAcademicStanding = async (req: Request, res: Response) => {
    try {
        const data = await extService.getAcademicStanding((req as any).user, {
            academicYear: req.query.academicYear as string | undefined,
            semester: req.query.semester ? parseInt(req.query.semester as string, 10) : undefined,
            studentId: req.query.studentId as string | undefined,
        });
        return res.status(200).json({ message: "Lấy kết quả xét học vụ thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyGraduationAudit = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user?.studentId;
        if (!studentId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới có thể kiểm tra điều kiện tốt nghiệp" });
        const data = await extService.getMyGraduationAudit(studentId);
        return res.status(200).json({ message: "Kiểm tra điều kiện xét tốt nghiệp thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
