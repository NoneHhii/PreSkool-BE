import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";
import { syncStudentTeamMembership } from "../teams/teams.service.ts";
import { SAFE_USER_SELECT } from "../../utils/prisma-select.ts";

const HOURS_PER_CREDIT = 15;
const MAX_ALLOWED_ABSENCE_RATE = 20;

// Faculty
export const getFaculties = async () => {
    return prisma.faculty.findMany({
        include: {
            majors: true,
            dean: { include: { user: { include: { profile: true } } } },
            viceDean: { include: { user: { include: { profile: true } } } },
            departments: {
                include: {
                    head: { include: { user: { include: { profile: true } } } },
                    _count: { select: { teachers: true, courses: true } }
                },
                orderBy: { code: "asc" }
            },
            _count: { select: { teachers: true, departments: true } }
        },
        orderBy: { code: "asc" }
    });
};

export const createFaculty = async (data: any) => {
    return prisma.faculty.create({
        data,
    });
};

export const updateFacultyLeadership = async (
    facultyId: string,
    data: { deanId?: string | null; viceDeanId?: string | null }
) => {
    const faculty = await prisma.faculty.findUnique({ where: { id: facultyId } });
    if (!faculty) throw new AppError(404, "FACULTY_NOT_FOUND", "Không tìm thấy Khoa.");

    if (data.deanId && data.viceDeanId && data.deanId === data.viceDeanId) {
        throw new AppError(400, "SAME_LEADERSHIP_TEACHER", "Trưởng khoa và Phó khoa không thể là cùng một giảng viên.");
    }

    return prisma.$transaction(async (tx) => {
        if (data.deanId !== undefined) {
            if (faculty.deanId && faculty.deanId !== data.deanId && faculty.viceDeanId !== faculty.deanId) {
                await tx.teacher.update({
                    where: { id: faculty.deanId },
                    data: { position: "LECTURER" }
                });
            }
            if (data.deanId !== null) {
                const newDean = await tx.teacher.findUnique({ where: { id: data.deanId } });
                if (!newDean) throw new Error("Giảng viên được chỉ định làm Trưởng khoa không tồn tại");
                if (newDean.facultyId && newDean.facultyId !== facultyId) {
                    throw new Error("Giảng viên phải thuộc đúng Khoa này mới có thể bổ nhiệm Trưởng khoa");
                }
                await tx.faculty.updateMany({
                    where: { deanId: data.deanId, id: { not: facultyId } },
                    data: { deanId: null }
                });
                await tx.teacher.update({
                    where: { id: data.deanId },
                    data: { facultyId, position: "DEAN" }
                });
            }
        }

        if (data.viceDeanId !== undefined) {
            if (faculty.viceDeanId && faculty.viceDeanId !== data.viceDeanId && faculty.deanId !== faculty.viceDeanId) {
                await tx.teacher.update({
                    where: { id: faculty.viceDeanId },
                    data: { position: "LECTURER" }
                });
            }
            if (data.viceDeanId !== null) {
                const newVice = await tx.teacher.findUnique({ where: { id: data.viceDeanId } });
                if (!newVice) throw new Error("Giảng viên được chỉ định làm Phó khoa không tồn tại");
                if (newVice.facultyId && newVice.facultyId !== facultyId) {
                    throw new Error("Giảng viên phải thuộc đúng Khoa này mới có thể bổ nhiệm Phó khoa");
                }
                await tx.faculty.updateMany({
                    where: { viceDeanId: data.viceDeanId, id: { not: facultyId } },
                    data: { viceDeanId: null }
                });
                await tx.teacher.update({
                    where: { id: data.viceDeanId },
                    data: { facultyId, position: "VICE_DEAN" }
                });
            }
        }

        return tx.faculty.update({
            where: { id: facultyId },
            data: {
                deanId: data.deanId !== undefined ? data.deanId : undefined,
                viceDeanId: data.viceDeanId !== undefined ? data.viceDeanId : undefined,
            },
            include: {
                dean: { include: { user: { include: { profile: true } } } },
                viceDean: { include: { user: { include: { profile: true } } } },
            }
        });
    });
};

// Department (Bộ môn)
export const getDepartments = async (facultyId?: string) => {
    return prisma.department.findMany({
        where: facultyId ? { facultyId } : undefined,
        include: {
            faculty: { select: { id: true, code: true, name: true } },
            head: {
                include: {
                    user: { select: { id: true, email: true, profile: { select: { fullName: true, phone: true } } } }
                }
            },
            _count: { select: { teachers: true, courses: true, classes: true } }
        },
        orderBy: { code: "asc" }
    });
};

export const createDepartment = async (data: {
    code: string;
    name: string;
    description?: string;
    facultyId: string;
    headId?: string | null;
}) => {
    const faculty = await prisma.faculty.findUnique({ where: { id: data.facultyId } });
    if (!faculty) throw new Error("Faculty not found");

    return prisma.$transaction(async (tx) => {
        if (data.headId) {
            const teacher = await tx.teacher.findUnique({ where: { id: data.headId } });
            if (!teacher) throw new Error("Teacher for headId not found");
            if (teacher.facultyId && teacher.facultyId !== data.facultyId) {
                throw new Error("Giảng viên không thuộc Khoa của Bộ môn này");
            }
        }

        const dept = await tx.department.create({
            data: {
                code: data.code,
                name: data.name,
                description: data.description,
                facultyId: data.facultyId,
                headId: data.headId ?? null,
            }
        });

        if (data.headId) {
            await tx.teacher.update({
                where: { id: data.headId },
                data: {
                    facultyId: data.facultyId,
                    departmentId: dept.id,
                    position: "HEAD_OF_DEPARTMENT"
                }
            });
        }

        return dept;
    });
};

export const updateDepartment = async (id: string, data: any) => {
    if (data.facultyId) {
        const faculty = await prisma.faculty.findUnique({ where: { id: data.facultyId } });
        if (!faculty) throw new Error("Faculty not found");
    }
    return prisma.department.update({
        where: { id },
        data,
        include: {
            faculty: true,
            head: { include: { user: { include: { profile: true } } } }
        }
    });
};

export const deleteDepartment = async (id: string) => {
    const dept = await prisma.department.findUnique({
        where: { id },
        include: { _count: { select: { teachers: true, courses: true, classes: true } } }
    });
    if (!dept) throw new Error("Department not found");
    if (dept._count.teachers > 0 || dept._count.courses > 0 || dept._count.classes > 0) {
        throw new Error("Không thể xóa Bộ môn đang có Giảng viên, Môn học hoặc Lớp học phần trực thuộc");
    }
    return prisma.department.delete({ where: { id } });
};

export const assignDepartmentHead = async (departmentId: string, headId: string | null) => {
    const dept = await prisma.department.findUnique({ where: { id: departmentId } });
    if (!dept) throw new Error("Department not found");

    return prisma.$transaction(async (tx) => {
        if (headId) {
            const teacher = await tx.teacher.findUnique({ where: { id: headId } });
            if (!teacher) throw new Error("Teacher not found");
            if (teacher.facultyId && teacher.facultyId !== dept.facultyId) {
                throw new Error("Giảng viên không thuộc Khoa của Bộ môn này");
            }
            if (teacher.departmentId && teacher.departmentId !== dept.id) {
                throw new Error("Giảng viên phải thuộc đúng Bộ môn này trước khi bổ nhiệm Trưởng bộ môn");
            }
        }

        if (dept.headId && dept.headId !== headId) {
            const oldHead = await tx.teacher.findUnique({ where: { id: dept.headId } });
            if (oldHead && oldHead.position === "HEAD_OF_DEPARTMENT") {
                await tx.teacher.update({
                    where: { id: dept.headId },
                    data: { position: "LECTURER" }
                });
            }
        }

        if (headId) {
            await tx.department.updateMany({
                where: { headId, id: { not: departmentId } },
                data: { headId: null }
            });
            await tx.teacher.update({
                where: { id: headId },
                data: {
                    facultyId: dept.facultyId,
                    departmentId: dept.id,
                    position: "HEAD_OF_DEPARTMENT"
                }
            });
        }

        return tx.department.update({
            where: { id: departmentId },
            data: { headId },
            include: {
                faculty: true,
                head: { include: { user: { include: { profile: true } } } }
            }
        });
    });
};

// Major
export const getMajors = async () => {
    return prisma.major.findMany({
        include: { faculty: true }
    });
};

export const createMajor = async (data: any) => {
    return prisma.major.create({
        data,
    });
};

// Course
export const getCourses = async () => {
    return prisma.course.findMany({
        include: {
            prerequisites: true,
            department: { include: { faculty: true } }
        }
    });
};

const validatePrerequisiteGraph = async (courseId: string | null, prereqIds?: string[]) => {
    if (!prereqIds || prereqIds.length === 0) return;
    if (courseId && prereqIds.includes(courseId)) {
        throw new AppError(400, "PREREQUISITE_CYCLE_OR_INVALID", "Môn học không thể tự làm môn tiên quyết cho chính mình.");
    }
    if (!courseId) return;

    const visited = new Set<string>();
    const queue = [...prereqIds];
    while (queue.length > 0) {
        const cur = queue.shift()!;
        if (cur === courseId) {
            throw new AppError(400, "PREREQUISITE_CYCLE_OR_INVALID", "Phát hiện vòng lặp trong quan hệ môn học tiên quyết.");
        }
        if (visited.has(cur)) continue;
        visited.add(cur);
        const c = await prisma.course.findUnique({
            where: { id: cur },
            select: { prerequisites: { select: { id: true } } },
        });
        if (!c) {
            throw new AppError(400, "PREREQUISITE_CYCLE_OR_INVALID", "Môn học tiên quyết không tồn tại.");
        }
        for (const p of c.prerequisites) {
            queue.push(p.id);
        }
    }
};

export const createCourse = async (data: any) => {
    const { prerequisites, ...courseData } = data;
    if (
        courseData.theoryCredits !== undefined &&
        courseData.practiceCredits !== undefined &&
        courseData.theoryCredits + courseData.practiceCredits !== courseData.credits
    ) {
        throw new AppError(
            400,
            "INVALID_CREDITS_SPLIT",
            "Tổng số tín chỉ lý thuyết và thực hành phải bằng tổng số tín chỉ của môn học."
        );
    }
    await validatePrerequisiteGraph(null, prerequisites);

    if (courseData.departmentId) {
        const dept = await prisma.department.findUnique({ where: { id: courseData.departmentId } });
        if (!dept) throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Không tìm thấy Bộ môn.");
    }
    return prisma.course.create({
        data: {
            ...courseData,
            prerequisites: prerequisites && prerequisites.length > 0 ? {
                connect: prerequisites.map((id: string) => ({ id }))
            } : undefined
        },
        include: { department: true, prerequisites: true }
    });
};

export const updateCourse = async (id: string, data: any) => {
    const { prerequisites, ...courseData } = data;
    const existing = await prisma.course.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy môn học.");

    const finalCredits = courseData.credits ?? existing.credits;
    const finalTheory = courseData.theoryCredits ?? existing.theoryCredits;
    const finalPractice = courseData.practiceCredits ?? existing.practiceCredits;
    if (
        (courseData.credits !== undefined || courseData.theoryCredits !== undefined || courseData.practiceCredits !== undefined) &&
        finalTheory + finalPractice !== finalCredits
    ) {
        throw new AppError(
            400,
            "INVALID_CREDITS_SPLIT",
            "Tổng số tín chỉ lý thuyết và thực hành phải bằng tổng số tín chỉ của môn học."
        );
    }
    await validatePrerequisiteGraph(id, prerequisites);

    if (courseData.departmentId) {
        const dept = await prisma.department.findUnique({ where: { id: courseData.departmentId } });
        if (!dept) throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Không tìm thấy Bộ môn.");
    }
    return prisma.course.update({
        where: { id },
        data: {
            ...courseData,
            prerequisites: prerequisites ? {
                set: prerequisites.map((pid: string) => ({ id: pid }))
            } : undefined
        },
        include: { department: true, prerequisites: true }
    });
};

// Class
export const getClasses = async (
    user?: {
        role: string;
        studentId?: string;
        teacherId?: string;
        teacher?: {
            position: string;
            effectivePositions?: string[];
            facultyId: string | null;
            departmentId: string | null;
        };
    },
    query?: { mine?: boolean; academicYear?: string; semester?: number; courseId?: string; assignmentStatus?: string }
) => {
    const where: any = {};
    if (query?.academicYear) where.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) where.semester = query.semester;
    if (query?.courseId) where.courseId = query.courseId;
    if (query?.assignmentStatus) where.assignmentStatus = query.assignmentStatus;

    if (user?.role === "STUDENT") {
        if (!user.studentId) return [];
        where.students = {
            some: {
                studentId: user.studentId,
                registrationStatus: "ENROLLED",
            },
        };
    } else if (user?.role === "TEACHER") {
        if (!user.teacherId) return [];
        const positions = user.teacher?.effectivePositions ?? (user.teacher?.position ? [user.teacher.position] : []);
        const isDean = positions.some((p) => p === "DEAN" || p === "VICE_DEAN");
        const isHead = positions.includes("HEAD_OF_DEPARTMENT");

        if (query?.mine || (!isDean && !isHead)) {
            where.OR = [
                { teacherId: user.teacherId },
                { practiceGroups: { some: { teacherId: user.teacherId } } },
            ];
        } else if (isDean && user.teacher?.facultyId) {
            where.OR = [
                { teacherId: user.teacherId },
                { practiceGroups: { some: { teacherId: user.teacherId } } },
                { department: { facultyId: user.teacher.facultyId } },
            ];
        } else if (isHead && user.teacher?.departmentId) {
            where.OR = [
                { teacherId: user.teacherId },
                { practiceGroups: { some: { teacherId: user.teacherId } } },
                { departmentId: user.teacher.departmentId },
            ];
        } else {
            where.OR = [
                { teacherId: user.teacherId },
                { practiceGroups: { some: { teacherId: user.teacherId } } },
            ];
        }
    }

    const includeStudentsForRole =
        user?.role === "ADMIN"
            ? {
                  students: {
                      include: {
                          student: {
                              include: { user: { select: SAFE_USER_SELECT } },
                          },
                      },
                  },
              }
            : user?.role === "STUDENT" && user.studentId
            ? {
                  students: {
                      where: { studentId: user.studentId },
                      select: {
                          id: true,
                          classId: true,
                          studentId: true,
                          registrationStatus: true,
                          practiceGroupId: true,
                          enrolledAt: true,
                      },
                  },
              }
            : {};

    return prisma.class.findMany({
        where,
        include: {
            course: true,
            department: { include: { faculty: true } },
            teacher: {
                include: { user: { select: SAFE_USER_SELECT } },
            },
            approvedBy: {
                include: { user: { select: SAFE_USER_SELECT } },
            },
            practiceGroups: {
                orderBy: { groupNumber: "asc" },
                include: {
                    teacher: { include: { user: { select: SAFE_USER_SELECT } } },
                    _count: { select: { students: { where: { registrationStatus: "ENROLLED" } } } },
                },
            },
            _count: {
                select: {
                    students: { where: { registrationStatus: "ENROLLED" } },
                },
            },
            ...includeStudentsForRole,
        },
    });
};

export const createClass = async (data: any) => {
    const course = await prisma.course.findUnique({ where: { id: data.courseId } });
    if (!course) throw new Error("Course not found");

    const { splitPracticeGroups = true, ...classData } = data;
    const departmentId = classData.departmentId ?? course.departmentId ?? null;
    const assignmentStatus = classData.teacherId ? "DRAFT" : "UNASSIGNED";
    const maxCapacity = classData.maxCapacity ?? 60;
    const groupCapacity = Math.max(10, Math.ceil(maxCapacity / 2));

    return prisma.class.create({
        data: {
            ...classData,
            maxCapacity,
            departmentId,
            assignmentStatus,
            ...(splitPracticeGroups
                ? {
                      practiceGroups: {
                          create: [
                              {
                                  groupNumber: 1,
                                  code: "TH1",
                                  name: "Nhóm thực hành 1",
                                  maxCapacity: groupCapacity,
                                  teacherId: classData.teacherId ?? null,
                              },
                              {
                                  groupNumber: 2,
                                  code: "TH2",
                                  name: "Nhóm thực hành 2",
                                  maxCapacity: groupCapacity,
                                  teacherId: classData.teacherId ?? null,
                              },
                          ],
                      },
                  }
                : {}),
        },
        include: {
            course: true,
            department: true,
            practiceGroups: { orderBy: { groupNumber: "asc" } },
        },
    });
};

export const configurePracticeGroups = async (
    classId: string,
    groups?: Array<{ groupNumber: number; code?: string; name?: string; maxCapacity?: number; teacherId?: string | null }>
) => {
    const cls = await prisma.class.findUnique({ where: { id: classId } });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    const defaultCap = Math.max(10, Math.ceil(cls.maxCapacity / 2));
    const specs =
        groups && groups.length > 0
            ? groups
            : [
                  { groupNumber: 1, code: "TH1", name: "Nhóm thực hành 1", maxCapacity: defaultCap, teacherId: cls.teacherId },
                  { groupNumber: 2, code: "TH2", name: "Nhóm thực hành 2", maxCapacity: defaultCap, teacherId: cls.teacherId },
              ];

    return prisma.$transaction(async (tx) => {
        const result = [];
        for (const spec of specs) {
            const code = spec.code || `TH${spec.groupNumber}`;
            const name = spec.name || `Nhóm thực hành ${spec.groupNumber}`;
            const maxCapacity = spec.maxCapacity ?? defaultCap;
            const upserted = await tx.classPracticeGroup.upsert({
                where: { classId_groupNumber: { classId, groupNumber: spec.groupNumber } },
                update: {
                    code,
                    name,
                    maxCapacity,
                    ...(spec.teacherId !== undefined ? { teacherId: spec.teacherId } : {}),
                },
                create: {
                    classId,
                    groupNumber: spec.groupNumber,
                    code,
                    name,
                    maxCapacity,
                    teacherId: spec.teacherId ?? cls.teacherId ?? null,
                },
            });
            result.push(upserted);
        }
        return result;
    });
};

export const assignClassesToDepartment = async (classIds: string[], departmentId: string) => {
    const dept = await prisma.department.findUnique({ where: { id: departmentId } });
    if (!dept) throw new Error("Department not found");

    const updated = await prisma.class.updateMany({
        where: { id: { in: classIds } },
        data: { departmentId }
    });

    return {
        message: `Đã chuyển ${updated.count} lớp học phần về Bộ môn ${dept.name}`,
        updatedCount: updated.count,
        department: dept
    };
};

export const assignStudentsToClass = async (classId: string, studentIds: string[]) => {
    const dataToInsert = studentIds.map(studentId => ({
        classId,
        studentId
    }));
    
    await prisma.classStudent.createMany({
        data: dataToInsert,
        skipDuplicates: true // Ignore if already assigned
    });

    const students = await prisma.student.findMany({
        where: { id: { in: studentIds } },
        select: { userId: true },
    });
    for (const s of students) {
        await syncStudentTeamMembership(classId, s.userId, "ADD").catch(() => undefined);
    }

    return { success: true, count: studentIds.length };
};

// Schedule
export const getSchedule = async (userId: string, role: string, includeTentative: boolean = false) => {
    const mapSchedule = (s: any) => {
        const sessionTeacher = s.practiceGroup?.teacher || s.class.teacher;
        return {
            ...s,
            sessionType: s.sessionType || (s.practiceGroupId ? "PRACTICE" : "THEORY"),
            practiceGroup: s.practiceGroup
                ? {
                      id: s.practiceGroup.id,
                      code: s.practiceGroup.code,
                      name: s.practiceGroup.name,
                      groupNumber: s.practiceGroup.groupNumber,
                  }
                : null,
            classInfo: {
                id: s.class.id,
                code: s.class.code,
                academicYear: s.class.academicYear,
                semester: s.class.semester,
                course: {
                    id: s.class.course.id,
                    code: s.class.course.code,
                    name: s.class.course.name,
                    credits: s.class.course.credits,
                },
                teacher: sessionTeacher
                    ? {
                          id: sessionTeacher.id,
                          fullName: sessionTeacher.user?.profile?.fullName || sessionTeacher.teacherCode,
                      }
                    : null,
            },
            isOfficial: s.class.assignmentStatus === "APPROVED",
            scheduleLabel: s.class.assignmentStatus === "APPROVED" ? "Chính thức" : "Dự kiến"
        };
    };

    const scheduleInclude = {
        practiceGroup: {
            include: {
                teacher: { include: { user: { include: { profile: true } } } },
            },
        },
        class: {
            include: {
                course: true,
                department: true,
                teacher: { include: { user: { include: { profile: true } } } },
            },
        },
    };

    // If student, ONLY return official APPROVED schedules of enrolled classes (filtered by selected practiceGroupId)
    if (role === "STUDENT") {
        const student = await prisma.student.findUnique({ where: { userId } });
        if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy hồ sơ sinh viên.");

        const enrollments = await prisma.classStudent.findMany({
            where: {
                studentId: student.id,
                registrationStatus: "ENROLLED",
                class: { assignmentStatus: "APPROVED" },
            },
            select: { classId: true, practiceGroupId: true },
        });
        if (enrollments.length === 0) return [];
        const groupMap = new Map(enrollments.map((e) => [e.classId, e.practiceGroupId]));

        const schedules = await prisma.schedule.findMany({
            where: { classId: { in: enrollments.map((e) => e.classId) } },
            include: scheduleInclude,
            orderBy: { date: "asc" },
        });

        return schedules
            .filter((s) => !s.practiceGroupId || s.practiceGroupId === groupMap.get(s.classId))
            .map(mapSchedule);
    }

    // If teacher, get schedule of classes or practice groups they teach
    if (role === "TEACHER") {
        const teacher = await prisma.teacher.findUnique({ where: { userId } });
        if (!teacher) throw new AppError(404, "TEACHER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên.");

        const approvalFilter = includeTentative ? {} : { assignmentStatus: "APPROVED" as const };
        const schedules = await prisma.schedule.findMany({
            where: {
                OR: [
                    { class: { teacherId: teacher.id, ...approvalFilter } },
                    { practiceGroup: { teacherId: teacher.id }, class: approvalFilter },
                ],
            },
            include: scheduleInclude,
            orderBy: { date: "asc" },
        });

        return schedules.map(mapSchedule);
    }

    // If admin, return all
    const adminSchedules = await prisma.schedule.findMany({
        include: scheduleInclude,
        orderBy: { date: "asc" },
    });
    return adminSchedules.map(mapSchedule);
};

const validateSchedulePlacement = async (params: {
    classId: string;
    date: Date;
    shift: string;
    room: string;
    status: string;
    practiceGroupId?: string | null;
}) => {
    const classInfo = await prisma.class.findUnique({ where: { id: params.classId } });
    if (!classInfo) {
        throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    }

    if (params.status === "ACTIVE" && classInfo.assignmentStatus !== "APPROVED") {
        throw new AppError(
            400,
            "CLASS_NOT_APPROVED",
            `Không thể xếp lịch ACTIVE cho lớp ${classInfo.code} khi lớp chưa được duyệt (APPROVED).`
        );
    }

    let resolvedTeacherId = classInfo.teacherId;
    let targetCapacity = classInfo.maxCapacity;
    if (params.practiceGroupId) {
        const pg = await prisma.classPracticeGroup.findUnique({ where: { id: params.practiceGroupId } });
        if (!pg || pg.classId !== params.classId) {
            throw new AppError(400, "INVALID_PRACTICE_GROUP", "Nhóm thực hành không thuộc lớp học phần này.");
        }
        resolvedTeacherId = pg.teacherId || classInfo.teacherId;
        targetCapacity = pg.maxCapacity;
    }

    const roomRecord = await prisma.room.findFirst({
        where: { OR: [{ code: params.room }, { name: params.room }], isActive: true },
    });
    if (roomRecord && targetCapacity > roomRecord.capacity) {
        throw new AppError(
            409,
            "ROOM_CAPACITY_EXCEEDED",
            `Sĩ số (${targetCapacity}) vượt quá sức chứa phòng ${roomRecord.code} (${roomRecord.capacity}).`
        );
    }

    const existingRoomConflict = await prisma.schedule.findFirst({
        where: {
            date: params.date,
            shift: params.shift,
            room: params.room,
            status: { not: "SUSPENDED" },
        },
    });
    if (existingRoomConflict) {
        throw new AppError(
            409,
            "SCHEDULE_CONFLICT",
            `Phòng ${params.room} đã được đặt vào ngày ${params.date.toISOString().split("T")[0]} trong ${params.shift}.`
        );
    }

    if (resolvedTeacherId) {
        const existingTeacherConflict = await prisma.schedule.findFirst({
            where: {
                date: params.date,
                shift: params.shift,
                status: { not: "SUSPENDED" },
                OR: [
                    { class: { teacherId: resolvedTeacherId }, practiceGroupId: null },
                    { practiceGroup: { teacherId: resolvedTeacherId } },
                ],
            },
        });
        if (existingTeacherConflict) {
            throw new AppError(
                409,
                "SCHEDULE_CONFLICT",
                `Giảng viên đã có lịch dạy vào ngày ${params.date.toISOString().split("T")[0]} trong ${params.shift}.`
            );
        }
    }

    // Class conflict: allow parallel practice groups (TH1 & TH2 with different practiceGroupIds),
    // block duplicate theory or same-practiceGroup overlap.
    const sameClassConflicts = await prisma.schedule.findMany({
        where: {
            classId: params.classId,
            date: params.date,
            shift: params.shift,
            status: { not: "SUSPENDED" },
        },
        select: { id: true, practiceGroupId: true },
    });
    for (const sc of sameClassConflicts) {
        if (!sc.practiceGroupId || !params.practiceGroupId || sc.practiceGroupId === params.practiceGroupId) {
            throw new AppError(
                409,
                "SCHEDULE_CONFLICT",
                `Lớp học phần đã có lịch học vào ngày ${params.date.toISOString().split("T")[0]} trong ${params.shift}.`
            );
        }
    }

    return { classInfo, resolvedTeacherId };
};

export const addSchedule = async (data: any) => {
    const dateObj = new Date(data.date);
    const status = data.status ?? "ACTIVE";
    await validateSchedulePlacement({
        classId: data.classId,
        date: dateObj,
        shift: data.shift,
        room: data.room,
        status,
        practiceGroupId: data.practiceGroupId ?? null,
    });

    let meetingUrl = data.meetingUrl ?? null;
    let teamMeetingId: string | null = null;
    if ((data.type ?? "OFFLINE") === "ONLINE" && data.autoCreateTeamsMeeting) {
        const cls = await prisma.class.findUnique({
            where: { id: data.classId },
            include: { course: true, teacher: { include: { user: true } }, team: true },
        });
        if (cls?.teacher?.userId) {
            const roomCode = `meet-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
            meetingUrl = `https://meet.preskool.edu.vn/room/${roomCode}`;
            const teamId = cls.team?.id;
            const meeting = await prisma.teamMeeting.create({
                data: {
                    title: `${cls.course.name} (${cls.code}) - ${data.shift}`,
                    hostId: cls.teacher.userId,
                    teamId,
                    startTime: dateObj,
                    status: "SCHEDULED",
                    meetingUrl,
                    roomCode,
                },
            });
            teamMeetingId = meeting.id;
        }
    }

    return prisma.schedule.create({
        data: {
            classId: data.classId,
            date: dateObj,
            shift: data.shift,
            room: data.room,
            sessionType: data.sessionType ?? (data.practiceGroupId ? "PRACTICE" : "THEORY"),
            practiceGroupId: data.practiceGroupId ?? null,
            type: data.type ?? "OFFLINE",
            status,
            meetingUrl,
            teamMeetingId,
        }
    });
};

// Attendance
export const getAttendanceSessions = async (
    user: { role: string; teacherId?: string },
    query: { classId?: string; date?: string; startDate?: string; endDate?: string }
) => {
    const classWhere: any = {
        assignmentStatus: "APPROVED",
    };
    if (query.classId) classWhere.id = query.classId;

    const where: any = {
        status: { in: ["ACTIVE", "MAKEUP"] },
    };

    if (user.role === "TEACHER") {
        if (!user.teacherId) throw new AppError(403, "FORBIDDEN", "Chỉ giảng viên mới được xem buổi điểm danh.");
        where.OR = [
            { class: { ...classWhere, teacherId: user.teacherId } },
            { practiceGroup: { teacherId: user.teacherId }, class: classWhere },
        ];
    } else {
        where.class = classWhere;
    }

    if (query.date) {
        const d = new Date(query.date);
        where.date = d;
    } else if (query.startDate || query.endDate) {
        where.date = {
            ...(query.startDate ? { gte: new Date(query.startDate) } : {}),
            ...(query.endDate ? { lte: new Date(query.endDate) } : {}),
        };
    }

    const schedules = await prisma.schedule.findMany({
        where,
        include: {
            practiceGroup: {
                include: {
                    _count: {
                        select: {
                            students: { where: { registrationStatus: "ENROLLED" } },
                        },
                    },
                },
            },
            class: {
                include: {
                    course: true,
                    _count: {
                        select: {
                            students: { where: { registrationStatus: "ENROLLED" } },
                        },
                    },
                },
            },
            attendances: {
                select: { status: true },
            },
        },
        orderBy: [{ date: "asc" }, { shift: "asc" }],
    });

    return schedules.map((sc) => {
        const presentCount = sc.attendances.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
        const absentCount = sc.attendances.filter((a) => a.status === "ABSENT" || a.status === "EXCUSED").length;
        return {
            id: sc.id,
            classId: sc.classId,
            date: sc.date,
            shift: sc.shift,
            room: sc.room,
            type: sc.type,
            sessionType: sc.sessionType || (sc.practiceGroupId ? "PRACTICE" : "THEORY"),
            practiceGroup: sc.practiceGroup
                ? {
                      id: sc.practiceGroup.id,
                      code: sc.practiceGroup.code,
                      name: sc.practiceGroup.name,
                      groupNumber: sc.practiceGroup.groupNumber,
                  }
                : null,
            status: sc.status,
            isLocked: sc.attendanceLocked || sc.status === "SUSPENDED",
            attendanceLocked: sc.attendanceLocked,
            classInfo: {
                id: sc.class.id,
                code: sc.class.code,
                course: {
                    code: sc.class.course.code,
                    name: sc.class.course.name,
                },
                enrolledCount: sc.practiceGroup ? sc.practiceGroup._count.students : sc.class._count.students,
            },
            attendanceMarked: sc.attendances.length > 0,
            presentCount,
            absentCount,
            isEditable: sc.status !== "SUSPENDED",
        };
    });
};

export const getScheduleAttendanceRoster = async (
    user: { role: string; teacherId?: string },
    scheduleId: string
) => {
    const schedule = await prisma.schedule.findUnique({
        where: { id: scheduleId },
        include: {
            practiceGroup: { select: { id: true, code: true, name: true, groupNumber: true, teacherId: true } },
            class: {
                include: {
                    course: true,
                    students: {
                        where: { registrationStatus: "ENROLLED" },
                        include: {
                            student: {
                                include: {
                                    user: { select: { email: true, profile: true } },
                                    homeroomClass: { select: { code: true } },
                                },
                            },
                        },
                    },
                    schedules: {
                        where: { status: { in: ["ACTIVE", "MAKEUP"] } },
                        select: { id: true, practiceGroupId: true },
                    },
                },
            },
            attendances: true,
        },
    });

    if (!schedule) {
        throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học.");
    }

    if (
        user.role === "TEACHER" &&
        schedule.class.teacherId !== user.teacherId &&
        schedule.practiceGroup?.teacherId !== user.teacherId
    ) {
        throw new AppError(403, "FORBIDDEN", "Bạn không có quyền điểm danh buổi học này.");
    }

    const rosterEnrollments = schedule.practiceGroupId
        ? schedule.class.students.filter((cs) => cs.practiceGroupId === schedule.practiceGroupId)
        : schedule.class.students;

    const scheduleIdsInClass = schedule.class.schedules.map((s) => s.id);
    const allClassAbsences = await prisma.attendance.findMany({
        where: {
            scheduleId: { in: scheduleIdsInClass },
            status: { in: ["ABSENT", "EXCUSED"] },
        },
        select: { studentId: true, scheduleId: true },
    });

    const absByStudent = new Map<string, Set<string>>();
    for (const a of allClassAbsences) {
        const set = absByStudent.get(a.studentId) || new Set<string>();
        set.add(a.scheduleId);
        absByStudent.set(a.studentId, set);
    }

    const attendanceMap = new Map(schedule.attendances.map((a) => [a.studentId, a]));

    const students = rosterEnrollments
        .map((cs) => {
            const att = attendanceMap.get(cs.studentId);
            const applicableSchedules = schedule.class.schedules.filter(
                (s) => !s.practiceGroupId || s.practiceGroupId === cs.practiceGroupId
            );
            const totalSessionsInClass = Math.max(1, applicableSchedules.length);
            const stuAbsSet = absByStudent.get(cs.studentId);
            const totalAbsencesInClass = stuAbsSet
                ? applicableSchedules.filter((s) => stuAbsSet.has(s.id)).length
                : 0;
            const absenceRate = Math.round(((totalAbsencesInClass / totalSessionsInClass) * 100) * 100) / 100;
            return {
                studentId: cs.studentId,
                studentCode: cs.student.studentCode,
                fullName: cs.student.user.profile?.fullName || cs.student.studentCode,
                email: cs.student.user.email,
                homeroomCode: cs.student.homeroomClass?.code || null,
                practiceGroupId: cs.practiceGroupId,
                status: att ? att.status : null,
                notes: att?.notes || "",
                totalAbsencesInClass,
                absenceRate,
                isExamBanned: absenceRate > MAX_ALLOWED_ABSENCE_RATE,
            };
        })
        .sort((a, b) => a.studentCode.localeCompare(b.studentCode));

    return {
        scheduleId: schedule.id,
        classId: schedule.classId,
        sessionType: schedule.sessionType || (schedule.practiceGroupId ? "PRACTICE" : "THEORY"),
        practiceGroup: schedule.practiceGroup,
        isLocked: schedule.attendanceLocked || schedule.status === "SUSPENDED",
        attendanceLocked: schedule.attendanceLocked,
        students,
    };
};

export const saveAttendanceBatch = async (
    user: { role: string; teacherId?: string },
    scheduleId: string,
    records: { studentId: string; status: "PRESENT" | "ABSENT" | "EXCUSED" | "LATE"; notes?: string }[]
) => {
    const schedule = await prisma.schedule.findUnique({
        where: { id: scheduleId },
        include: {
            practiceGroup: { select: { teacherId: true } },
            class: {
                include: {
                    students: {
                        where: { registrationStatus: "ENROLLED" },
                        select: { studentId: true, practiceGroupId: true },
                    },
                },
            },
        },
    });

    if (!schedule) {
        throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học.");
    }
    if (schedule.attendanceLocked) {
        throw new AppError(400, "SESSION_LOCKED", "Buổi điểm danh đã bị khóa, cần mở khóa trước khi chỉnh sửa.");
    }
    if (schedule.status === "SUSPENDED") {
        throw new AppError(400, "SESSION_SUSPENDED", "Buổi học đã bị tạm ngưng, không thể điểm danh.");
    }
    if (schedule.class.assignmentStatus !== "APPROVED") {
        throw new AppError(400, "CLASS_NOT_OPEN", "Lớp học phần chưa được Khoa duyệt chính thức.");
    }
    if (
        user.role === "TEACHER" &&
        schedule.class.teacherId !== user.teacherId &&
        schedule.practiceGroup?.teacherId !== user.teacherId
    ) {
        throw new AppError(403, "FORBIDDEN", "Bạn không phải giảng viên phụ trách buổi học này.");
    }

    const eligibleStudents = schedule.practiceGroupId
        ? schedule.class.students.filter((s) => s.practiceGroupId === schedule.practiceGroupId)
        : schedule.class.students;
    const enrolledSet = new Set(eligibleStudents.map((s) => s.studentId));
    for (const r of records) {
        if (!enrolledSet.has(r.studentId)) {
            throw new AppError(
                400,
                "STUDENT_NOT_IN_CLASS",
                `Sinh viên (${r.studentId}) không thuộc danh sách buổi học/nhóm thực hành này.`
            );
        }
    }

    await prisma.$transaction(async (tx) => {
        for (const r of records) {
            await tx.attendance.upsert({
                where: { scheduleId_studentId: { scheduleId, studentId: r.studentId } },
                update: { status: r.status, notes: r.notes },
                create: {
                    scheduleId,
                    studentId: r.studentId,
                    status: r.status,
                    notes: r.notes,
                },
            });
        }
    });

    const summary = {
        present: records.filter((r) => r.status === "PRESENT").length,
        absent: records.filter((r) => r.status === "ABSENT").length,
        late: records.filter((r) => r.status === "LATE").length,
        excused: records.filter((r) => r.status === "EXCUSED").length,
    };

    return {
        scheduleId,
        savedCount: records.length,
        summary,
    };
};

export const markAttendance = async (data: any) => {
    const schedule = await prisma.schedule.findUnique({ where: { id: data.scheduleId } });
    if (!schedule) throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học.");
    if (schedule.attendanceLocked) {
        throw new AppError(400, "SESSION_LOCKED", "Buổi điểm danh đã bị khóa, không thể chỉnh sửa.");
    }
    return prisma.attendance.upsert({
        where: {
            scheduleId_studentId: {
                scheduleId: data.scheduleId,
                studentId: data.studentId
            }
        },
        update: {
            status: data.status,
            notes: data.notes
        },
        create: {
            scheduleId: data.scheduleId,
            studentId: data.studentId,
            status: data.status,
            notes: data.notes
        }
    });
};

export const getStudentAttendanceStats = async (
    studentId: string,
    requester?: { role: string; studentId?: string }
) => {
    if (requester?.role === "STUDENT" && requester.studentId !== studentId) {
        throw new AppError(403, "FORBIDDEN", "Bạn chỉ có thể xem thống kê chuyên cần của chính mình.");
    }

    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
            user: { include: { profile: true } },
            classes: {
                where: { registrationStatus: "ENROLLED" },
                include: {
                    class: {
                        include: {
                            course: true,
                            schedules: {
                                where: { status: { in: ["ACTIVE", "MAKEUP"] } },
                                select: { id: true, practiceGroupId: true },
                            },
                        },
                    },
                },
            },
        },
    });
    if (!student) {
        throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên.");
    }

    const records = await prisma.attendance.findMany({
        where: { studentId },
        include: { schedule: { select: { classId: true, practiceGroupId: true } } },
    });

    const stats: Record<string, number> = {
        PRESENT: 0,
        ABSENT: 0,
        EXCUSED: 0,
        LATE: 0,
        total: records.length,
    };

    records.forEach((record) => {
        stats[record.status] = (stats[record.status] || 0) + 1;
    });

    const attended = stats.PRESENT + stats.LATE;
    const attendanceRate = records.length > 0 ? Math.round((attended / records.length) * 1000) / 10 : 100;

    const byClass = student.classes.map((cs) => {
        const cls = cs.class;
        const applicableSchedules = cls.schedules.filter(
            (s) => !s.practiceGroupId || s.practiceGroupId === cs.practiceGroupId
        );
        const applicableIds = new Set(applicableSchedules.map((s) => s.id));
        const classRecords = records.filter((r) => applicableIds.has(r.scheduleId));
        const totalSessions = applicableSchedules.length;
        const presentCount = classRecords.filter((r) => r.status === "PRESENT").length;
        const lateCount = classRecords.filter((r) => r.status === "LATE").length;
        const excusedCount = classRecords.filter((r) => r.status === "EXCUSED").length;
        const unexcusedAbsentCount = classRecords.filter((r) => r.status === "ABSENT").length;
        const absentCount = unexcusedAbsentCount + excusedCount;
        const absenceRate = totalSessions > 0 ? Math.round((absentCount / totalSessions) * 1000) / 10 : 0;
        return {
            classId: cls.id,
            classCode: cls.code,
            courseName: cls.course.name,
            academicYear: cls.academicYear,
            semester: cls.semester,
            classStatus: cls.status,
            totalSessions,
            presentCount,
            lateCount,
            excusedCount,
            unexcusedAbsentCount,
            absentCount,
            absenceRate,
            maxAllowedAbsenceRate: MAX_ALLOWED_ABSENCE_RATE,
            isExamBanned: absenceRate > MAX_ALLOWED_ABSENCE_RATE,
        };
    });

    return {
        student: {
            id: student.id,
            studentCode: student.studentCode,
            fullName: student.user.profile?.fullName || student.studentCode,
        },
        overall: {
            totalSessions: records.length,
            present: stats.PRESENT,
            presentCount: stats.PRESENT,
            late: stats.LATE,
            lateCount: stats.LATE,
            excused: stats.EXCUSED,
            excusedCount: stats.EXCUSED,
            unexcusedAbsentCount: stats.ABSENT,
            absent: stats.ABSENT,
            absentCount: stats.ABSENT + stats.EXCUSED,
            attendanceRate,
        },
        byClass,
        stats,
        records,
    };
};

// Utilities for UI Lookups
export const getStudents = async (query?: {
    homeroomClassId?: string;
    majorId?: string;
    cohort?: string;
    search?: string;
}) => {
    const where: any = {};
    if (query?.homeroomClassId) where.homeroomClassId = query.homeroomClassId;
    if (query?.majorId) where.majorId = query.majorId;
    if (query?.cohort) where.cohort = query.cohort;
    if (query?.search) {
        where.OR = [
            { studentCode: { contains: query.search, mode: "insensitive" } },
            { user: { profile: { fullName: { contains: query.search, mode: "insensitive" } } } },
            { user: { email: { contains: query.search, mode: "insensitive" } } },
        ];
    }

    return prisma.student.findMany({
        where,
        include: {
            major: { select: { id: true, code: true, name: true } },
            homeroomClass: { select: { id: true, code: true, name: true } },
            user: {
                include: {
                    profile: true
                }
            }
        },
        orderBy: { studentCode: "asc" },
    });
};

export const getTeachers = async (query?: {
    facultyId?: string;
    departmentId?: string;
    position?: string;
    contractType?: string;
    academicDegree?: string;
    search?: string;
    academicYear?: string;
    semester?: number;
}) => {
    const where: any = {};
    if (query?.facultyId) where.facultyId = query.facultyId;
    if (query?.departmentId) where.departmentId = query.departmentId;
    if (query?.position) where.position = query.position;
    if (query?.contractType) where.contractType = query.contractType;
    if (query?.academicDegree) where.academicDegree = query.academicDegree;
    if (query?.search) {
        where.OR = [
            { teacherCode: { contains: query.search, mode: "insensitive" } },
            { user: { email: { contains: query.search, mode: "insensitive" } } },
            { user: { profile: { fullName: { contains: query.search, mode: "insensitive" } } } },
        ];
    }

    const classWhere: any = {
        assignmentStatus: { not: "REJECTED" }
    };
    if (query?.academicYear) classWhere.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) classWhere.semester = query.semester;

    const teachers = await prisma.teacher.findMany({
        where,
        include: {
            user: {
                select: {
                    id: true,
                    username: true,
                    email: true,
                    status: true,
                    profile: true
                }
            },
            faculty: { select: { id: true, code: true, name: true } },
            department: { select: { id: true, code: true, name: true } },
            qualifiedCourses: {
                include: {
                    course: { select: { id: true, code: true, name: true, credits: true } }
                }
            },
            classes: {
                where: classWhere,
                include: {
                    course: { select: { id: true, code: true, name: true, credits: true } }
                }
            }
        },
        orderBy: { teacherCode: "asc" }
    });

    return teachers.map((t) => {
        const assignedHours = t.classes.reduce(
            (sum, cls) => sum + cls.course.credits * HOURS_PER_CREDIT,
            0
        );
        return {
            ...t,
            assignedClassesCount: t.classes.length,
            assignedHours,
            remainingHours: Math.max(0, t.maxTeachingHours - assignedHours),
            isOverloaded: assignedHours > t.maxTeachingHours
        };
    });
};

export const updateTeacher = async (teacherId: string, data: any) => {
    const teacher = await prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!teacher) throw new Error("Teacher not found");

    let resolvedFacultyId = data.facultyId !== undefined ? data.facultyId : teacher.facultyId;
    if (data.departmentId) {
        const dept = await prisma.department.findUnique({ where: { id: data.departmentId } });
        if (!dept) throw new Error("Department not found");
        if (data.facultyId && dept.facultyId !== data.facultyId) {
            throw new Error("Bộ môn không thuộc Khoa được chọn");
        }
        resolvedFacultyId = dept.facultyId;
    }

    return prisma.$transaction(async (tx) => {
        if (data.fullName !== undefined || data.phone !== undefined) {
            await tx.userProfile.update({
                where: { userId: teacher.userId },
                data: {
                    fullName: data.fullName,
                    phone: data.phone
                }
            });
        }

        if (data.status !== undefined) {
            await tx.user.update({
                where: { id: teacher.userId },
                data: { status: data.status === "ACTIVE" ? "ACTIVE" : "INACTIVE" }
            });
        }

        return tx.teacher.update({
            where: { id: teacherId },
            data: {
                facultyId: resolvedFacultyId,
                departmentId: data.departmentId !== undefined ? data.departmentId : undefined,
                academicDegree: data.academicDegree,
                position: data.position,
                contractType: data.contractType,
                maxTeachingHours: data.maxTeachingHours,
                specialization: data.specialization,
                status: data.status
            },
            include: {
                user: { include: { profile: true } },
                faculty: true,
                department: true,
                qualifiedCourses: { include: { course: true } }
            }
        });
    });
};

export const updateTeacherQualifiedCourses = async (teacherId: string, courseIds: string[]) => {
    const teacher = await prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!teacher) throw new Error("Teacher not found");

    return prisma.$transaction(async (tx) => {
        await tx.teacherQualifiedCourse.deleteMany({ where: { teacherId } });
        if (courseIds.length > 0) {
            await tx.teacherQualifiedCourse.createMany({
                data: courseIds.map(courseId => ({ teacherId, courseId })),
                skipDuplicates: true
            });
        }
        return tx.teacher.findUnique({
            where: { id: teacherId },
            include: {
                qualifiedCourses: { include: { course: true } }
            }
        });
    });
};

export const getUnassignedStudents = async (cohort?: string, majorId?: string, courseId?: string) => {
    // Build where clause
    const where: any = {};
    if (cohort) where.cohort = cohort;
    if (majorId) where.majorId = majorId;
    
    // If courseId is provided, exclude students who are already in a class for this course
    if (courseId) {
        where.classes = {
            none: {
                class: {
                    courseId: courseId
                }
            }
        };
    } else {
        // If no courseId, exclude students who are in ANY class (for generic assignment)
        where.classes = {
            none: {}
        };
    }

    return prisma.student.findMany({
        where,
        include: {
            user: {
                include: {
                    profile: true
                }
            },
            major: true
        }
    });
};

export const autoAssignClasses = async (data: any) => {
    const { courseId, academicYear, semester, studentIds, numberOfClasses } = data;
    
    // 1. Get course to generate class names (e.g. CS101202601)
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new Error("Course not found");
    
    // Calculate year string for naming (e.g. "2026-2027" -> "2026")
    const yearPrefix = academicYear.substring(0, 4);

    // Get current max index for this course/year to avoid duplicate codes
    const existingClasses = await prisma.class.count({
        where: {
            courseId,
            academicYear
        }
    });

    const studentsPerClass = Math.ceil(studentIds.length / numberOfClasses);
    const createdClasses = [];
    let currentStudentIndex = 0;

    for (let i = 0; i < numberOfClasses; i++) {
        // Format index as 2 digits, e.g. 01, 02
        const classIndex = (existingClasses + i + 1).toString().padStart(2, '0');
        const classCode = `${course.code}${yearPrefix}${classIndex}`;
        const assignedTeacherId = data.teacherId || undefined;
        
        // 2. Create class inheriting course.departmentId and UNASSIGNED unless teacherId given
        const newClass = await prisma.class.create({
            data: {
                code: classCode,
                courseId,
                departmentId: course.departmentId ?? null,
                teacherId: assignedTeacherId,
                assignmentStatus: assignedTeacherId ? "DRAFT" : "UNASSIGNED",
                academicYear,
                semester
            }
        });
        createdClasses.push(newClass);
        
        // 3. Assign students to this chunk
        const chunk = studentIds.slice(currentStudentIndex, currentStudentIndex + studentsPerClass);
        if (chunk.length > 0) {
            const dataToInsert = chunk.map((studentId: string) => ({
                classId: newClass.id,
                studentId
            }));
            
            await prisma.classStudent.createMany({
                data: dataToInsert
            });
        }
        currentStudentIndex += studentsPerClass;
    }
    
    return {
        message: "Auto assigned successfully",
        classesCreated: createdClasses.length,
        studentsAssigned: studentIds.length,
        classes: createdClasses
    };
};

// --- Homeroom Classes ---
export const getHomeroomClasses = async () => {
    return prisma.homeroomClass.findMany({
        include: {
            major: true,
            advisor: {
                include: {
                    user: {
                        include: {
                            profile: true
                        }
                    }
                }
            },
            _count: {
                select: {
                    students: true
                }
            }
        },
        orderBy: {
            code: 'asc'
        }
    });
};

export const createHomeroomClass = async (data: any) => {
    return prisma.homeroomClass.create({
        data
    });
};

export const assignHomeroomToClass = async (courseClassId: string, homeroomClassId: string) => {
    // 1. Get all students from this homeroom class
    const homeroom = await prisma.homeroomClass.findUnique({
        where: { id: homeroomClassId },
        include: { students: true }
    });

    if (!homeroom) {
        throw new Error("Homeroom class not found");
    }

    // 2. Format data for bulk insert
    const studentIds = homeroom.students.map((s: any) => s.id);
    const dataToInsert = studentIds.map((studentId: string) => ({
        classId: courseClassId,
        studentId
    }));

    if (dataToInsert.length === 0) {
        return { message: "No students in this homeroom class to assign", assignedCount: 0 };
    }

    // 3. Insert ignoring duplicates (skipDuplicates not supported natively for all DBs in createMany, but Postgres handles it if we use standard insert, wait, we can just do createMany with skipDuplicates)
    const result = await prisma.classStudent.createMany({
        data: dataToInsert,
        skipDuplicates: true // Works on PostgreSQL and MySQL
    });

    return {
        message: `Assigned ${result.count} students from ${homeroom.name} to the course class`,
        assignedCount: result.count
    };
};

export const getUnassignedHomeroomStudents = async (cohort?: string, majorId?: string) => {
    const whereClause: any = {
        homeroomClassId: null, // Only students without a homeroom class
        user: { role: "STUDENT" }
    };

    if (cohort) whereClause.cohort = cohort;
    if (majorId) whereClause.majorId = majorId;

    return prisma.student.findMany({
        where: whereClause,
        include: {
            user: {
                select: {
                    username: true,
                    email: true,
                    profile: {
                        select: { fullName: true }
                    }
                }
            }
        }
    });
};

export const autoAssignHomerooms = async (data: {
    majorId: string;
    cohort: string;
    studentIds: string[];
    numberOfClasses: number;
    prefix: string;
    suffix?: string;
}) => {
    const { majorId, cohort, studentIds, numberOfClasses, prefix, suffix } = data;
    
    if (studentIds.length === 0) throw new Error("No students provided");
    if (numberOfClasses <= 0) throw new Error("Number of classes must be greater than 0");

    const students = await prisma.student.findMany({
        where: { id: { in: studentIds } },
        include: { user: { include: { profile: true } } }
    });

    // 1. Sort students by First Name (A-Z)
    students.sort((a, b) => {
        const nameA = a.user.profile?.fullName || "";
        const nameB = b.user.profile?.fullName || "";
        const partsA = nameA.trim().split(" ");
        const partsB = nameB.trim().split(" ");
        const firstNameA = partsA.pop() || "";
        const firstNameB = partsB.pop() || "";
        if (firstNameA !== firstNameB) return firstNameA.localeCompare(firstNameB, "vi");
        return nameA.localeCompare(nameB, "vi");
    });

    const sortedStudentIds = students.map(s => s.id);

    const studentsPerClass = Math.ceil(sortedStudentIds.length / numberOfClasses);
    let currentStudentIndex = 0;
    const createdClasses = [];
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    // 2. Fetch Curriculum for Semester 1 Mapping
    let curriculum = await prisma.curriculum.findUnique({
        where: { majorId_cohort: { majorId, cohort } },
        include: { courses: { where: { semester: 1, isRequired: true }, include: { course: true } } }
    });
    if (!curriculum) {
        const altCohort = cohort.startsWith("K") ? cohort.substring(1) : `K${cohort}`;
        curriculum = await prisma.curriculum.findUnique({
            where: { majorId_cohort: { majorId, cohort: altCohort } },
            include: { courses: { where: { semester: 1, isRequired: true }, include: { course: true } } }
        });
    }

    const academicYear = new Date().getFullYear() + "-" + (new Date().getFullYear() + 1);

    const teachers = await prisma.teacher.findMany({
        include: { user: { include: { profile: true } } }
    });

    for (let i = 0; i < numberOfClasses; i++) {
        const char = alphabet[i % 26];
        const classCode = `${prefix}${char}${suffix || ""}`;
        const className = `Lớp ${classCode}`;
        const assignedAdvisorId = teachers.length > 0 ? teachers[i % teachers.length].id : undefined;

        // 3. Create Homeroom Class
        let homeroomClass = await prisma.homeroomClass.findUnique({ where: { code: classCode } });
        if (!homeroomClass) {
            homeroomClass = await prisma.homeroomClass.create({
                data: {
                    code: classCode,
                    name: className,
                    majorId,
                    cohort,
                    advisorId: assignedAdvisorId,
                }
            });
        } else if (!homeroomClass.advisorId && assignedAdvisorId) {
            homeroomClass = await prisma.homeroomClass.update({
                where: { id: homeroomClass.id },
                data: { advisorId: assignedAdvisorId }
            });
        }
        createdClasses.push(homeroomClass);
        
        // 4. Assign students to this chunk
        const chunk = sortedStudentIds.slice(currentStudentIndex, currentStudentIndex + studentsPerClass);
        if (chunk.length > 0) {
            await prisma.student.updateMany({
                where: { id: { in: chunk } },
                data: { homeroomClassId: homeroomClass.id }
            });

            // 5. Clone Course Classes, Auto-Enroll, Generate Schedules & Initialize LMS
            if (curriculum && curriculum.courses.length > 0) {
                const classIdsToEnroll: string[] = [];

                for (let cIdx = 0; cIdx < curriculum.courses.length; cIdx++) {
                    const currCourse = curriculum.courses[cIdx];
                    const courseClassCode = `${currCourse.course.code}_${classCode}`;
                    let courseClass = await prisma.class.findUnique({ where: { code: courseClassCode } });
                    
                    if (!courseClass) {
                        courseClass = await prisma.class.create({
                            data: {
                                code: courseClassCode,
                                courseId: currCourse.courseId,
                                departmentId: currCourse.course.departmentId ?? null,
                                teacherId: null,
                                assignmentStatus: "UNASSIGNED",
                                academicYear,
                                semester: 1,
                                minCapacity: 20,
                                maxCapacity: 60,
                                status: "OPEN"
                            }
                        });
                    } else if (!courseClass.departmentId && currCourse.course.departmentId) {
                        courseClass = await prisma.class.update({
                            where: { id: courseClass.id },
                            data: { departmentId: currCourse.course.departmentId }
                        });
                    }
                    classIdsToEnroll.push(courseClass.id);

                    // 5a. Auto-Generate 10 Weeks Schedule (Thời khóa biểu kỳ 1)
                    const existingSchedules = await prisma.schedule.count({ where: { classId: courseClass.id } });
                    if (existingSchedules === 0) {
                        const daysOfWeekOffset = (cIdx % 5) + 1; // 1 = Monday ... 5 = Friday
                        const shifts = [
                            "Sáng (Ca 1: 07:30 - 09:30)",
                            "Sáng (Ca 2: 09:45 - 11:45)",
                            "Chiều (Ca 3: 13:00 - 15:00)",
                            "Chiều (Ca 4: 15:15 - 17:15)"
                        ];
                        const rooms = [
                            "Phòng A101",
                            "Phòng A102",
                            "Phòng B201",
                            "Phòng B202",
                            "Lab CNTT 01",
                            "Lab CNTT 02",
                            "Hội trường C1"
                        ];
                        const assignedShift = shifts[(i + cIdx) % shifts.length];
                        const assignedRoom = rooms[(i * 2 + cIdx) % rooms.length];

                        const startDate = new Date();
                        const currentDay = startDate.getDay();
                        let daysUntilTarget = daysOfWeekOffset - currentDay;
                        if (daysUntilTarget <= 0) daysUntilTarget += 7;

                        const firstSessionDate = new Date(startDate);
                        firstSessionDate.setDate(startDate.getDate() + daysUntilTarget);

                        const scheduleRecords = [];
                        for (let week = 0; week < 10; week++) {
                            const sessionDate = new Date(firstSessionDate);
                            sessionDate.setDate(firstSessionDate.getDate() + week * 7);
                            scheduleRecords.push({
                                classId: courseClass.id,
                                date: sessionDate,
                                shift: assignedShift,
                                room: assignedRoom
                            });
                        }

                        if (scheduleRecords.length > 0) {
                            await prisma.schedule.createMany({
                                data: scheduleRecords
                            });
                        }
                    }

                    // 5b. Auto-Initialize LMS Modules, Materials & Assignments (Không gian LMS)
                    const existingModules = await prisma.lMSModule.count({ where: { classId: courseClass.id } });
                    if (existingModules === 0) {
                        await prisma.lMSModule.create({
                            data: {
                                classId: courseClass.id,
                                title: `Tuần 1: Giới thiệu & Đề cương môn ${currCourse.course.name}`,
                                week: 1,
                                order: 1,
                                materials: {
                                    create: [
                                        {
                                            title: `Đề cương chi tiết học phần ${currCourse.course.code}.pdf`,
                                            type: "PDF",
                                            url: "https://preskool.edu.vn/materials/de-cuong.pdf"
                                        },
                                        {
                                            title: `Slide bài giảng Tuần 1: Tổng quan môn học`,
                                            type: "PDF",
                                            url: "https://preskool.edu.vn/materials/slide-tuan-1.pdf"
                                        },
                                        {
                                            title: `Video bài giảng khai giảng môn học`,
                                            type: "VIDEO",
                                            url: "https://preskool.edu.vn/videos/intro.mp4"
                                        }
                                    ]
                                }
                            }
                        });

                        await prisma.lMSModule.create({
                            data: {
                                classId: courseClass.id,
                                title: `Tuần 2: Kiến thức nền tảng & Tài liệu trọng tâm`,
                                week: 2,
                                order: 2,
                                materials: {
                                    create: [
                                        {
                                            title: `Slide bài giảng Tuần 2: Lý thuyết cơ sở`,
                                            type: "PDF",
                                            url: "https://preskool.edu.vn/materials/slide-tuan-2.pdf"
                                        },
                                        {
                                            title: `Tài liệu nghiên cứu mở rộng & Case study`,
                                            type: "LINK",
                                            url: "https://preskool.edu.vn/resources/case-study"
                                        }
                                    ]
                                }
                            }
                        });

                        await prisma.lMSModule.create({
                            data: {
                                classId: courseClass.id,
                                title: `Tuần 3: Bài tập thực hành & Hướng dẫn Lab`,
                                week: 3,
                                order: 3,
                                materials: {
                                    create: [
                                        {
                                            title: `Hướng dẫn thực hành Lab Tuần 3`,
                                            type: "PDF",
                                            url: "https://preskool.edu.vn/materials/lab-tuan-3.pdf"
                                        }
                                    ]
                                }
                            }
                        });

                        const deadline = new Date();
                        deadline.setDate(deadline.getDate() + 14);
                        await prisma.assignment.create({
                            data: {
                                classId: courseClass.id,
                                title: `Bài tập Khởi động Tuần 1 - ${currCourse.course.name}`,
                                description: `Sinh viên đọc tài liệu Tuần 1 và hoàn thành bài thu hoạch/khảo sát đầu khóa trước thời hạn.`,
                                deadline,
                                allowLate: true,
                                isGroup: false
                            }
                        });
                    }
                }

                // Hard Allocation (Ghi danh cứng)
                const enrollments = [];
                for (const studentId of chunk) {
                    for (const clsId of classIdsToEnroll) {
                        enrollments.push({
                            studentId,
                            classId: clsId,
                            registrationStatus: "ENROLLED" as any,
                            isManualOverride: true
                        });
                    }
                }

                await prisma.classStudent.createMany({
                    data: enrollments,
                    skipDuplicates: true
                });
            }
        }
        currentStudentIndex += studentsPerClass;
    }
    
    return {
        message: "Auto assigned homerooms successfully",
        classesCreated: createdClasses.length,
        studentsAssigned: studentIds.length,
        classes: createdClasses,
        curriculumCoursesCloned: curriculum ? curriculum.courses.length : 0,
        courses: curriculum ? curriculum.courses.map(c => ({ code: c.course.code, name: c.course.name, credits: c.course.credits })) : []
    };
};


export const autoAssignAllFreshmen = async (cohortFilter?: string) => {
    // 1. Find all unassigned freshmen
    const whereClause: any = { homeroomClassId: null };
    if (cohortFilter && cohortFilter.trim()) {
        const alt = cohortFilter.startsWith("K") ? cohortFilter.substring(1) : "K" + cohortFilter;
        whereClause.cohort = { in: [cohortFilter, alt] };
    }

    const unassignedStudents = await prisma.student.findMany({
        where: whereClause,
        include: { user: { include: { profile: true } } }
    });

    if (unassignedStudents.length === 0) {
        return {
            message: "Không tìm thấy tân sinh viên nào chưa có lớp sinh hoạt.",
            totalStudents: 0,
            classesCreated: 0,
            totalCourseClassesCreated: 0,
            details: []
        };
    }

    // 2. Load all majors
    const majors = await prisma.major.findMany();
    const majorMap = new Map(majors.map(m => [m.id, m]));

    const MAJOR_PREFIX_MAP: Record<string, string> = {
        "7480201": "CNTT",
        "7480103": "KTPM",
        "7480202": "ATTT",
        "7480107": "KHDL",
        "7480104": "HTTT",
        "7480102": "MMT",
        "7340101": "QTKD",
        "7340115": "MKT",
        "7340120": "KDQT",
        "7340122": "TMDT",
        "7340201": "TCNH",
        "7340301": "KT",
        "7340302": "KTOAN",
        "7220201": "NNA",
        "7220204": "NNTQ",
        "7510301": "DDT",
        "7510303": "TDH"
    };

    // 3. Group students by majorId
    const groupsByMajor = new Map<string, typeof unassignedStudents>();
    for (const s of unassignedStudents) {
        if (!s.majorId) continue;
        if (!groupsByMajor.has(s.majorId)) {
            groupsByMajor.set(s.majorId, []);
        }
        groupsByMajor.get(s.majorId)!.push(s);
    }

    let totalClassesCreated = 0;
    let totalCurriculumCoursesCloned = 0;
    const details = [];

    // 4. For each major group, run the all-in-one autoAssignHomerooms
    for (const [majorId, group] of groupsByMajor.entries()) {
        const major = majorMap.get(majorId);
        const majorCode = major?.code || "";
        const studentCohort = group[0]?.cohort || cohortFilter || "1";
        const shortAcronym = MAJOR_PREFIX_MAP[majorCode] || (majorCode.startsWith("7") ? "CN" + majorCode.substring(3) : majorCode);
        const prefix = shortAcronym + studentCohort;
        
        // Target ~35 students per class (if >35 then 2 classes)
        const numberOfClasses = Math.max(1, Math.ceil(group.length / 35));
        const studentIds = group.map(s => s.id);

        const assignRes = await autoAssignHomerooms({
            majorId,
            cohort: studentCohort,
            studentIds,
            numberOfClasses,
            prefix
        });

        totalClassesCreated += assignRes.classesCreated;
        totalCurriculumCoursesCloned += (assignRes.curriculumCoursesCloned * assignRes.classesCreated);

        details.push({
            majorName: major?.name || majorCode,
            majorCode,
            prefix,
            cohort: studentCohort,
            studentsCount: studentIds.length,
            classesCreated: assignRes.classesCreated,
            curriculumCoursesPerClass: assignRes.curriculumCoursesCloned
        });
    }

    return {
        message: "Đã phân lớp và tự động ghi danh toàn diện cho " + unassignedStudents.length + " tân sinh viên!",
        totalStudents: unassignedStudents.length,
        classesCreated: totalClassesCreated,
        totalCourseClassesCreated: totalCurriculumCoursesCloned,
        details
    };
};

export const addBulkSchedule = async (data: {
    classId: string;
    startDate: string; // YYYY-MM-DD
    endDate: string; // YYYY-MM-DD
    daysOfWeek: number[]; // 0 = Sunday, 1 = Monday...
    shift: string;
    room: string;
    type?: string;
    status?: string;
    sessionType?: "THEORY" | "PRACTICE";
    practiceGroupId?: string | null;
}) => {
    const { classId, startDate, endDate, daysOfWeek, shift, room, sessionType, practiceGroupId } = data;
    const status = data.status ?? "ACTIVE";
    const type = data.type ?? "OFFLINE";
    const start = new Date(startDate);
    const end = new Date(endDate);

    const resolvedSessionType = sessionType ?? (practiceGroupId ? "PRACTICE" : "THEORY");

    const schedulesToCreate = [];
    const currentDate = new Date(start);

    while (currentDate <= end) {
        if (daysOfWeek.includes(currentDate.getDay())) {
            const slotDate = new Date(currentDate);
            await validateSchedulePlacement({
                classId,
                date: slotDate,
                shift,
                room,
                status,
                practiceGroupId: practiceGroupId ?? null,
            });

            schedulesToCreate.push({
                classId,
                date: slotDate,
                shift,
                room,
                type,
                status,
                sessionType: resolvedSessionType,
                practiceGroupId: practiceGroupId ?? null,
            });
        }
        currentDate.setDate(currentDate.getDate() + 1);
    }

    if (schedulesToCreate.length === 0) {
        throw new AppError(400, "NO_MATCHING_DATES", "Không có ngày nào phù hợp với quy tắc chu kỳ trong khoảng thời gian này.");
    }

    // Insert all
    const result = await prisma.schedule.createMany({
        data: schedulesToCreate
    });

    return {
        message: `Đã tạo thành công ${result.count} buổi học`,
        count: result.count
    };
};

export const getAvailableClasses = async (academicYear: string, semester: number, courseId?: string) => {
    const where: any = {
        academicYear,
        semester
    };
    if (courseId) where.courseId = courseId;
    
    return prisma.class.findMany({
        where,
        include: {
            course: true,
            teacher: {
                include: {
                    user: { select: { username: true, profile: { select: { fullName: true } } } }
                }
            },
            practiceGroups: {
                orderBy: { groupNumber: "asc" },
                include: {
                    _count: { select: { students: { where: { registrationStatus: "ENROLLED" } } } }
                }
            },
            schedules: {
                orderBy: { date: 'asc' }
            },
            _count: {
                select: { students: true }
            }
        }
    });
};

export const enrollClass = async (studentId: string, classId: string) => {
    // 1. Check if class exists
    const targetClass = await prisma.class.findUnique({
        where: { id: classId },
        include: { schedules: true }
    });
    if (!targetClass) throw new Error("Không tìm thấy Lớp học phần");

    // 2. Check if student already enrolled
    const existingEnrollment = await prisma.classStudent.findUnique({
        where: {
            classId_studentId: { classId, studentId }
        }
    });
    if (existingEnrollment) throw new Error("Bạn đã đăng ký lớp học này rồi");

    // 3. Check for schedule overlaps
    // Get all current classes for this student in the same semester
    const currentClasses = await prisma.classStudent.findMany({
        where: {
            studentId,
            class: {
                academicYear: targetClass.academicYear,
                semester: targetClass.semester
            }
        },
        include: {
            class: {
                include: { schedules: true }
            }
        }
    });

    // Map busy slots (Date | Shift)
    const busySlots = new Set<string>();
    for (const enrollment of currentClasses) {
        for (const schedule of enrollment.class.schedules) {
            busySlots.add(`${schedule.date.toISOString().split('T')[0]}|${schedule.shift}`);
        }
    }

    // Check target class schedules
    for (const targetSchedule of targetClass.schedules) {
        const slotKey = `${targetSchedule.date.toISOString().split('T')[0]}|${targetSchedule.shift}`;
        if (busySlots.has(slotKey)) {
            throw new Error(`Phát hiện trùng lịch học: Ngày ${targetSchedule.date.toISOString().split('T')[0]} - ${targetSchedule.shift}`);
        }
    }

    // 4. Enroll
    return prisma.classStudent.create({
        data: {
            classId,
            studentId
        }
    });
};

export const unenrollClass = async (studentId: string, classId: string) => {
    const existingEnrollment = await prisma.classStudent.findUnique({
        where: {
            classId_studentId: { classId, studentId }
        }
    });
    if (!existingEnrollment) throw new Error("Bạn chưa đăng ký lớp này");

    return prisma.classStudent.delete({
        where: {
            classId_studentId: { classId, studentId }
        }
    });
};

export const updateHomeroomAdvisor = async (id: string, advisorId: string) => {
    return prisma.homeroomClass.update({
        where: { id },
        data: { advisorId },
        include: {
            major: true,
            advisor: {
                include: { user: { include: { profile: true } } }
            }
        }
    });
};

export const autoAssignAdvisorsToAllHomerooms = async () => {
    const homerooms = await prisma.homeroomClass.findMany({
        orderBy: { code: 'asc' }
    });
    const teachers = await prisma.teacher.findMany({
        include: { user: { include: { profile: true } } }
    });
    if (teachers.length === 0) throw new Error("Chưa có giảng viên nào trong hệ thống");

    let updatedCount = 0;
    for (let i = 0; i < homerooms.length; i++) {
        const teacher = teachers[i % teachers.length];
        await prisma.homeroomClass.update({
            where: { id: homerooms[i].id },
            data: { advisorId: teacher.id }
        });
        updatedCount++;
    }
    return { success: true, updatedCount };
};

export const updateClassTeacher = async (id: string, teacherId: string, forceOverride: boolean = false) => {
    const existing = await prisma.class.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    if (existing.assignmentStatus === "APPROVED" && !forceOverride) {
        throw new AppError(
            400,
            "APPROVED_CLASS_PROTECTED",
            "Lớp học phần đã được duyệt chính thức (APPROVED). Truyền forceOverride=true để ghi đè."
        );
    }

    return prisma.class.update({
        where: { id },
        data: {
            teacherId,
            assignmentStatus: existing.assignmentStatus === "APPROVED" && forceOverride ? "APPROVED" : "DRAFT",
            rejectionReason: null,
        },
        include: {
            course: true,
            department: true,
            teacher: {
                include: { user: { include: { profile: true } } }
            }
        }
    });
};

const formatScheduleSlotKey = (date: Date, shift: string) =>
    `${date.toISOString().split("T")[0]}|${shift}`;

export const autoAssignTeachersToAllClasses = async (options?: {
    academicYear?: string;
    semester?: number;
    departmentId?: string;
    statusAfterAssign?: "DRAFT" | "APPROVED";
}) => {
    const statusAfterAssign = options?.statusAfterAssign ?? "DRAFT";

    const targetWhere: any = {
        OR: [
            { teacherId: null },
            { assignmentStatus: { in: ["UNASSIGNED", "REJECTED"] } }
        ]
    };
    if (options?.academicYear) targetWhere.academicYear = options.academicYear;
    if (options?.semester !== undefined && !isNaN(options.semester)) targetWhere.semester = options.semester;
    if (options?.departmentId) {
        targetWhere.AND = [
            {
                OR: [
                    { departmentId: options.departmentId },
                    { departmentId: null, course: { departmentId: options.departmentId } }
                ]
            }
        ];
    }

    const [targetClasses, activeTeachers, committedClasses] = await Promise.all([
        prisma.class.findMany({
            where: targetWhere,
            include: {
                course: true,
                schedules: true,
            },
            orderBy: { code: "asc" }
        }),
        prisma.teacher.findMany({
            where: { status: "ACTIVE" },
            include: {
                user: { include: { profile: true } },
                qualifiedCourses: true,
            },
            orderBy: { teacherCode: "asc" }
        }),
        prisma.class.findMany({
            where: {
                teacherId: { not: null },
                assignmentStatus: { in: ["DRAFT", "PENDING_DEAN", "APPROVED"] },
                ...(options?.academicYear ? { academicYear: options.academicYear } : {}),
                ...(options?.semester !== undefined && !isNaN(options.semester) ? { semester: options.semester } : {}),
            },
            include: {
                course: true,
                schedules: true,
            }
        })
    ]);

    if (activeTeachers.length === 0) {
        throw new Error("Chưa có giảng viên đang hoạt động nào trong hệ thống");
    }

    // Track teaching hours and busy schedule slots per (teacherId, academicYear, semester)
    const hoursMap = new Map<string, number>();
    const busySlotsMap = new Map<string, Set<string>>();

    const termKey = (teacherId: string, year: string, sem: number) => `${teacherId}::${year}::${sem}`;

    for (const c of committedClasses) {
        if (!c.teacherId) continue;
        const key = termKey(c.teacherId, c.academicYear, c.semester);
        hoursMap.set(key, (hoursMap.get(key) ?? 0) + c.course.credits * HOURS_PER_CREDIT);
        if (!busySlotsMap.has(key)) busySlotsMap.set(key, new Set());
        const slotSet = busySlotsMap.get(key)!;
        for (const s of c.schedules) {
            slotSet.add(formatScheduleSlotKey(s.date, s.shift));
        }
    }

    const assignedClasses: any[] = [];
    const failedClasses: any[] = [];

    for (const cls of targetClasses) {
        const targetDeptId = cls.departmentId ?? cls.course.departmentId ?? null;
        const clsHours = cls.course.credits * HOURS_PER_CREDIT;

        // 1. Filter by department or qualifiedCourses
        const specialistCandidates = activeTeachers.filter((t) => {
            const matchDept = targetDeptId !== null && t.departmentId === targetDeptId;
            const matchCourse = t.qualifiedCourses.some((qc) => qc.courseId === cls.courseId);
            return matchDept || matchCourse;
        });

        if (specialistCandidates.length === 0) {
            failedClasses.push({
                classId: cls.id,
                classCode: cls.code,
                courseCode: cls.course.code,
                courseName: cls.course.name,
                reason: "Thiếu giảng viên đúng Bộ môn hoặc chuyên môn giảng dạy môn học này",
            });
            continue;
        }

        // 2. Filter by schedule conflict
        const clsSlotKeys = cls.schedules.map((s) => formatScheduleSlotKey(s.date, s.shift));
        const nonConflictCandidates = specialistCandidates.filter((t) => {
            const key = termKey(t.id, cls.academicYear, cls.semester);
            const busySlots = busySlotsMap.get(key);
            if (!busySlots || clsSlotKeys.length === 0) return true;
            return !clsSlotKeys.some((slot) => busySlots.has(slot));
        });

        if (nonConflictCandidates.length === 0) {
            failedClasses.push({
                classId: cls.id,
                classCode: cls.code,
                courseCode: cls.course.code,
                courseName: cls.course.name,
                reason: "Tất cả giảng viên chuyên môn đều bị trùng ca dạy",
            });
            continue;
        }

        // 3. Filter by maxTeachingHours
        const withinHoursCandidates = nonConflictCandidates.filter((t) => {
            const key = termKey(t.id, cls.academicYear, cls.semester);
            const currentHours = hoursMap.get(key) ?? 0;
            return currentHours + clsHours <= t.maxTeachingHours;
        });

        if (withinHoursCandidates.length === 0) {
            failedClasses.push({
                classId: cls.id,
                classCode: cls.code,
                courseCode: cls.course.code,
                courseName: cls.course.name,
                reason: "Tất cả giảng viên hợp lệ đều đã đạt/vượt định mức giờ chuẩn (maxTeachingHours)",
            });
            continue;
        }

        // 4. Prioritize FULL_TIME before VISITING, then load balance by lowest currentHours
        withinHoursCandidates.sort((a, b) => {
            const contractPriorityA = a.contractType === "FULL_TIME" ? 0 : 1;
            const contractPriorityB = b.contractType === "FULL_TIME" ? 0 : 1;
            if (contractPriorityA !== contractPriorityB) {
                return contractPriorityA - contractPriorityB;
            }
            const hoursA = hoursMap.get(termKey(a.id, cls.academicYear, cls.semester)) ?? 0;
            const hoursB = hoursMap.get(termKey(b.id, cls.academicYear, cls.semester)) ?? 0;
            if (hoursA !== hoursB) return hoursA - hoursB;
            return a.teacherCode.localeCompare(b.teacherCode);
        });

        const chosen = withinHoursCandidates[0];
        const chosenKey = termKey(chosen.id, cls.academicYear, cls.semester);

        await prisma.class.update({
            where: { id: cls.id },
            data: {
                teacherId: chosen.id,
                departmentId: targetDeptId,
                assignmentStatus: statusAfterAssign,
                rejectionReason: null,
            }
        });

        // Update in-memory tracking
        hoursMap.set(chosenKey, (hoursMap.get(chosenKey) ?? 0) + clsHours);
        if (!busySlotsMap.has(chosenKey)) busySlotsMap.set(chosenKey, new Set());
        const chosenSlots = busySlotsMap.get(chosenKey)!;
        for (const slot of clsSlotKeys) chosenSlots.add(slot);

        assignedClasses.push({
            classId: cls.id,
            classCode: cls.code,
            courseName: cls.course.name,
            teacherId: chosen.id,
            teacherCode: chosen.teacherCode,
            teacherName: chosen.user.profile?.fullName,
            contractType: chosen.contractType,
            addedHours: clsHours,
            newTotalHours: hoursMap.get(chosenKey),
            assignmentStatus: statusAfterAssign,
        });
    }

    return {
        success: true,
        totalProcessed: targetClasses.length,
        updatedCount: assignedClasses.length,
        assignedCount: assignedClasses.length,
        unassignedCount: failedClasses.length,
        assignedClasses,
        failedClasses,
    };
};

// =============================================================================
// TẦNG 2a — TRƯỞNG BỘ MÔN (HEAD_OF_DEPARTMENT)
// =============================================================================

export const getDepartmentClasses = async (
    departmentId: string,
    query?: { academicYear?: string; semester?: number; assignmentStatus?: string }
) => {
    const where: any = {
        OR: [
            { departmentId },
            { departmentId: null, course: { departmentId } }
        ]
    };
    if (query?.academicYear) where.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) where.semester = query.semester;
    if (query?.assignmentStatus) where.assignmentStatus = query.assignmentStatus;

    return prisma.class.findMany({
        where,
        include: {
            course: true,
            department: true,
            teacher: { include: { user: { include: { profile: true } } } },
            schedules: { orderBy: { date: "asc" } },
            _count: { select: { students: true } }
        },
        orderBy: { code: "asc" }
    });
};

export const assignTeacherToDepartmentClass = async (
    departmentId: string,
    classId: string,
    teacherId: string,
    options?: { allowOverload?: boolean; strictQualifiedCheck?: boolean; strictConflictCheck?: boolean }
) => {
    const cls = await prisma.class.findUnique({
        where: { id: classId },
        include: { course: true, schedules: true }
    });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Lớp học phần không tồn tại");

    const effectiveDeptId = cls.departmentId ?? cls.course.departmentId;
    if (effectiveDeptId !== departmentId) {
        throw new AppError(403, "FORBIDDEN", "Lớp học phần này không thuộc Bộ môn của bạn");
    }

    if (cls.assignmentStatus === "APPROVED" || cls.assignmentStatus === "PENDING_DEAN") {
        throw new AppError(400, "APPROVED_CLASS_PROTECTED", `Không thể sửa phân công khi lớp đang ở trạng thái ${cls.assignmentStatus}`);
    }

    const teacher = await prisma.teacher.findUnique({
        where: { id: teacherId },
        include: {
            user: { include: { profile: true } },
            qualifiedCourses: true,
            classes: {
                where: {
                    id: { not: classId },
                    academicYear: cls.academicYear,
                    semester: cls.semester,
                    assignmentStatus: { not: "REJECTED" }
                },
                include: { course: true, schedules: true }
            }
        }
    });

    if (!teacher) throw new AppError(404, "TEACHER_NOT_FOUND", "Giảng viên không tồn tại");
    if (teacher.status !== "ACTIVE") throw new AppError(400, "TEACHER_INACTIVE", "Giảng viên hiện không ở trạng thái hoạt động");

    const hasQualifiedCourse = teacher.qualifiedCourses.some((qc) => qc.courseId === cls.courseId);
    const isQualified = hasQualifiedCourse || (!options?.strictQualifiedCheck && teacher.departmentId === departmentId);

    if (!isQualified) {
        throw new AppError(
            400,
            "TEACHER_NOT_QUALIFIED",
            "Giảng viên chưa được gán chuyên môn cho học phần này."
        );
    }

    // Check schedule conflicts
    const teacherBusySlots = new Map<string, string>();
    for (const tc of teacher.classes) {
        for (const s of tc.schedules) {
            teacherBusySlots.set(formatScheduleSlotKey(s.date, s.shift), tc.code);
        }
    }

    const conflictDetails: string[] = [];
    for (const s of cls.schedules) {
        const key = formatScheduleSlotKey(s.date, s.shift);
        const conflictClassCode = teacherBusySlots.get(key);
        if (conflictClassCode) {
            const msg = `Trùng lịch giảng dạy với lớp ${conflictClassCode} vào ngày ${s.date.toISOString().split("T")[0]} (${s.shift})`;
            conflictDetails.push(msg);
        }
    }

    if (conflictDetails.length > 0 && (options?.strictConflictCheck ?? true)) {
        throw new AppError(409, "SCHEDULE_CONFLICT", conflictDetails[0], { conflictDetails });
    }

    // Check teaching hours limit
    const currentHours = teacher.classes.reduce(
        (sum, c) => sum + c.course.credits * HOURS_PER_CREDIT,
        0
    );
    const clsHours = cls.course.credits * HOURS_PER_CREDIT;
    const newTotalHours = currentHours + clsHours;
    if (newTotalHours > teacher.maxTeachingHours && !options?.allowOverload) {
        throw new AppError(
            409,
            "TEACHER_WORKLOAD_EXCEEDED",
            `Tổng giờ dạy của giảng viên (${newTotalHours} tiết) vượt quá định mức chuẩn (${teacher.maxTeachingHours} tiết).`,
            { newTotalHours, maxTeachingHours: teacher.maxTeachingHours }
        );
    }
    const warning =
        newTotalHours > teacher.maxTeachingHours
            ? `Cảnh báo: Tổng giờ dạy của giảng viên (${newTotalHours} tiết) vượt quá định mức chuẩn (${teacher.maxTeachingHours} tiết)`
            : conflictDetails.length > 0
            ? conflictDetails[0]
            : null;

    const updated = await prisma.class.update({
        where: { id: classId },
        data: {
            teacherId,
            departmentId: effectiveDeptId,
            assignmentStatus: "DRAFT",
            rejectionReason: null,
        },
        include: {
            course: true,
            department: true,
            teacher: { include: { user: { include: { profile: true } } } }
        }
    });

    return { class: updated, newTotalHours, maxTeachingHours: teacher.maxTeachingHours, warning, conflictDetails };
};

export const bulkAssignDepartmentClasses = async (
    departmentId: string,
    assignments: { classId: string; teacherId: string }[]
) => {
    const results: any[] = [];
    const errors: any[] = [];

    for (const item of assignments) {
        try {
            const res = await assignTeacherToDepartmentClass(departmentId, item.classId, item.teacherId);
            results.push({ classId: item.classId, ...res });
        } catch (err: any) {
            errors.push({ classId: item.classId, teacherId: item.teacherId, message: err.message });
        }
    }

    return {
        successCount: results.length,
        failedCount: errors.length,
        results,
        errors,
    };
};

export const submitDepartmentApproval = async (
    departmentId: string,
    options?: { classIds?: string[]; academicYear?: string; semester?: number }
) => {
    const where: any = {
        OR: [
            { departmentId },
            { departmentId: null, course: { departmentId } }
        ],
        assignmentStatus: { in: ["DRAFT", "REJECTED"] },
        teacherId: { not: null },
    };

    if (options?.classIds && options.classIds.length > 0) {
        where.id = { in: options.classIds };
    }
    if (options?.academicYear) where.academicYear = options.academicYear;
    if (options?.semester !== undefined && !isNaN(options.semester)) where.semester = options.semester;

    const classesToSubmit = await prisma.class.findMany({ where, select: { id: true } });
    if (classesToSubmit.length === 0) {
        throw new Error("Không có lớp học phần hợp lệ (đã xếp GV ở trạng thái DRAFT/REJECTED) để trình Khoa duyệt");
    }

    const updated = await prisma.class.updateMany({
        where: { id: { in: classesToSubmit.map((c) => c.id) } },
        data: {
            departmentId,
            assignmentStatus: "PENDING_DEAN",
            rejectionReason: null,
        }
    });

    return {
        message: `Đã trình ${updated.count} lớp học phần lên Trưởng Khoa phê duyệt`,
        submittedCount: updated.count,
    };
};

export const withdrawDepartmentSubmission = async (departmentId: string, classIds: string[]) => {
    const targets = await prisma.class.findMany({
        where: {
            id: { in: classIds },
            assignmentStatus: "PENDING_DEAN",
            OR: [
                { departmentId },
                { departmentId: null, course: { departmentId } },
            ],
        },
        select: { id: true },
    });
    if (targets.length === 0) {
        throw new AppError(400, "NO_PENDING_CLASSES", "Không tìm thấy lớp nào ở trạng thái PENDING_DEAN thuộc Bộ môn.");
    }
    const updated = await prisma.class.updateMany({
        where: { id: { in: targets.map((c) => c.id) } },
        data: { assignmentStatus: "DRAFT" },
    });
    return {
        message: `Đã rút ${updated.count} lớp học phần về trạng thái DRAFT.`,
        withdrawnCount: updated.count,
    };
};

// =============================================================================
// TẦNG 2b — TRƯỞNG KHOA / PHÓ KHOA (DEAN / VICE_DEAN)
// =============================================================================

export const getFacultyTeachingPlans = async (
    facultyId: string | null,
    query?: { departmentId?: string; academicYear?: string; semester?: number; assignmentStatus?: string; status?: string }
) => {
    const where: any = {};
    if (facultyId) {
        where.OR = [
            { department: { facultyId } },
            { departmentId: null, course: { department: { facultyId } } }
        ];
    }

    if (query?.departmentId) {
        where.AND = [
            {
                OR: [
                    { departmentId: query.departmentId },
                    { departmentId: null, course: { departmentId: query.departmentId } }
                ]
            }
        ];
    }
    if (query?.academicYear) where.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) where.semester = query.semester;
    const statusFilter = query?.assignmentStatus || query?.status;
    if (statusFilter) where.assignmentStatus = statusFilter;

    const classes = await prisma.class.findMany({
        where,
        include: {
            course: { include: { department: true } },
            department: true,
            teacher: {
                include: {
                    user: { include: { profile: true } },
                    qualifiedCourses: { select: { courseId: true } },
                }
            },
            approvedBy: { include: { user: { include: { profile: true } } } },
            schedules: { orderBy: { date: "asc" } },
            _count: { select: { students: true } }
        },
        orderBy: [{ department: { code: "asc" } }, { code: "asc" }]
    });

    // Build per-(teacherId, academicYear, semester) workload and slot conflict lookup
    const teacherIds = Array.from(new Set(classes.map((c) => c.teacherId).filter((id): id is string => Boolean(id))));
    const allTeacherClasses = teacherIds.length > 0
        ? await prisma.class.findMany({
              where: { teacherId: { in: teacherIds }, assignmentStatus: { not: "REJECTED" } },
              include: { course: true, schedules: { where: { status: { not: "SUSPENDED" } } } },
          })
        : [];

    const summaryByStatus: Record<string, number> = {
        UNASSIGNED: 0,
        DRAFT: 0,
        PENDING_DEAN: 0,
        APPROVED: 0,
        REJECTED: 0,
    };

    const enrichedClasses = classes.map((cls) => {
        summaryByStatus[cls.assignmentStatus] = (summaryByStatus[cls.assignmentStatus] ?? 0) + 1;

        let teacherUsedHours = 0;
        let teacherMaxHours = cls.teacher?.maxTeachingHours ?? 270;
        let isTeacherOverloaded = false;
        let isQualified = true;
        const conflictDetails: string[] = [];

        if (cls.teacherId && cls.teacher) {
            const termTeacherClasses = allTeacherClasses.filter(
                (tc) => tc.teacherId === cls.teacherId && tc.academicYear === cls.academicYear && tc.semester === cls.semester
            );
            teacherUsedHours = termTeacherClasses.reduce((s, tc) => s + tc.course.credits * HOURS_PER_CREDIT, 0);
            isTeacherOverloaded = teacherUsedHours > teacherMaxHours;
            isQualified =
                cls.teacher.departmentId === (cls.departmentId ?? cls.course.departmentId) ||
                cls.teacher.qualifiedCourses.some((qc) => qc.courseId === cls.courseId);

            const otherSlotMap = new Map<string, string>();
            for (const otc of termTeacherClasses) {
                if (otc.id === cls.id) continue;
                for (const s of otc.schedules) {
                    otherSlotMap.set(formatScheduleSlotKey(s.date, s.shift), otc.code);
                }
            }
            for (const s of cls.schedules) {
                const hit = otherSlotMap.get(formatScheduleSlotKey(s.date, s.shift));
                if (hit) {
                    conflictDetails.push(`Trùng lịch với lớp ${hit} (${s.date.toISOString().split("T")[0]} - ${s.shift})`);
                }
            }
        }

        return {
            ...cls,
            teacherUsedHours,
            teacherMaxHours,
            isTeacherOverloaded,
            isQualified,
            hasScheduleConflict: conflictDetails.length > 0,
            conflictDetails,
        };
    });

    return {
        totalClasses: classes.length,
        summaryByStatus,
        classes: enrichedClasses,
    };
};

export const revokeFacultyTeachingPlans = async (
    facultyId: string | null,
    classIds: string[],
    reason: string
) => {
    const where: any = {
        id: { in: classIds },
        assignmentStatus: "APPROVED",
    };
    if (facultyId) {
        where.OR = [
            { department: { facultyId } },
            { departmentId: null, course: { department: { facultyId } } },
        ];
    }

    const targets = await prisma.class.findMany({
        where,
        include: { grades: { where: { gradeStatus: { in: ["LOCKED", "PUBLISHED"] } }, take: 1 } },
    });
    if (targets.length === 0) {
        throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp APPROVED hợp lệ để thu hồi.");
    }
    const blocked = targets.find((c) => c.grades.length > 0);
    if (blocked) {
        throw new AppError(
            409,
            "GRADEBOOK_LOCKED",
            `Không thể thu hồi lớp ${blocked.code} vì bảng điểm đã khóa hoặc đã công bố.`
        );
    }

    const updated = await prisma.class.updateMany({
        where: { id: { in: targets.map((c) => c.id) } },
        data: {
            assignmentStatus: "REJECTED",
            rejectionReason: reason,
            approvedById: null,
            approvedAt: null,
        },
    });
    return {
        message: `Đã thu hồi ${updated.count} lớp học phần về trạng thái REJECTED.`,
        revokedCount: updated.count,
    };
};

export const approveFacultyTeachingPlans = async (
    facultyId: string,
    approverTeacherId: string,
    options?: { classIds?: string[]; departmentId?: string; academicYear?: string; semester?: number }
) => {
    const where: any = {
        assignmentStatus: "PENDING_DEAN",
        teacherId: { not: null },
        OR: [
            { department: { facultyId } },
            { departmentId: null, course: { department: { facultyId } } }
        ]
    };

    if (options?.classIds && options.classIds.length > 0) {
        where.id = { in: options.classIds };
    }
    if (options?.departmentId) {
        where.AND = [
            {
                OR: [
                    { departmentId: options.departmentId },
                    { departmentId: null, course: { departmentId: options.departmentId } }
                ]
            }
        ];
    }
    if (options?.academicYear) where.academicYear = options.academicYear;
    if (options?.semester !== undefined && !isNaN(options.semester)) where.semester = options.semester;

    const targetClasses = await prisma.class.findMany({ where, select: { id: true } });
    if (targetClasses.length === 0) {
        throw new Error("Không tìm thấy lớp học phần đang chờ duyệt (PENDING_DEAN) thuộc Khoa của bạn");
    }

    const result = await prisma.class.updateMany({
        where: { id: { in: targetClasses.map((c) => c.id) } },
        data: {
            assignmentStatus: "APPROVED",
            approvedById: approverTeacherId,
            approvedAt: new Date(),
            rejectionReason: null,
        }
    });

    return {
        message: `Đã phê duyệt chính thức ${result.count} lớp học phần`,
        approvedCount: result.count,
    };
};

export const rejectFacultyTeachingPlans = async (
    facultyId: string,
    classIds: string[],
    reason: string
) => {
    const targetClasses = await prisma.class.findMany({
        where: {
            id: { in: classIds },
            OR: [
                { department: { facultyId } },
                { departmentId: null, course: { department: { facultyId } } }
            ]
        },
        select: { id: true }
    });

    if (targetClasses.length === 0) {
        throw new Error("Không tìm thấy lớp học phần hợp lệ thuộc Khoa của bạn để trả lại");
    }

    const result = await prisma.class.updateMany({
        where: { id: { in: targetClasses.map((c) => c.id) } },
        data: {
            assignmentStatus: "REJECTED",
            rejectionReason: reason,
            approvedById: null,
            approvedAt: null,
        }
    });

    return {
        message: `Đã trả lại ${result.count} lớp học phần về Bộ môn kèm lý do`,
        rejectedCount: result.count,
    };
};

// =============================================================================
// PHASE 5 — THỐNG KÊ DASHBOARD THẬT (ADMIN & TEACHER)
// =============================================================================

export const getAdminDashboardStats = async () => {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const [
        totalStudents,
        totalTeachers,
        totalCourses,
        totalClasses,
        classStatusGroups,
        monthAttendanceTotal,
        monthAttendancePresent,
        unpaidInvoicesCount,
    ] = await Promise.all([
        prisma.student.count(),
        prisma.teacher.count(),
        prisma.course.count(),
        prisma.class.count(),
        prisma.class.groupBy({
            by: ["assignmentStatus"],
            _count: { assignmentStatus: true },
        }),
        prisma.attendance.count({
            where: { schedule: { date: { gte: startOfMonth, lte: endOfMonth } } },
        }),
        prisma.attendance.count({
            where: {
                status: { in: ["PRESENT", "LATE"] },
                schedule: { date: { gte: startOfMonth, lte: endOfMonth } },
            },
        }),
        prisma.invoice.count({
            where: { status: { in: ["UNPAID", "PARTIAL"] } },
        }),
    ]);

    const classesByAssignmentStatus: Record<string, number> = {
        UNASSIGNED: 0,
        DRAFT: 0,
        PENDING_DEAN: 0,
        APPROVED: 0,
        REJECTED: 0,
    };
    for (const g of classStatusGroups) {
        classesByAssignmentStatus[g.assignmentStatus] = g._count.assignmentStatus;
    }

    const attendanceRateThisMonth =
        monthAttendanceTotal > 0
            ? Math.round((monthAttendancePresent / monthAttendanceTotal) * 1000) / 10
            : 0;

    return {
        totalStudents,
        totalTeachers,
        totalCourses,
        totalClasses,
        classesByAssignmentStatus,
        attendanceRateThisMonth,
        unpaidInvoicesCount,
    };
};

export const getTeacherDashboardStats = async (teacherId: string) => {
    const teacher = await prisma.teacher.findUnique({
        where: { id: teacherId },
        include: {
            department: { select: { name: true } },
            classes: {
                where: { assignmentStatus: { not: "REJECTED" } },
                include: {
                    course: { select: { code: true, name: true, credits: true } },
                    schedules: {
                        where: { status: { in: ["ACTIVE", "MAKEUP"] } },
                        include: { _count: { select: { attendances: true } } },
                    },
                },
            },
        },
    });

    if (!teacher) {
        throw new AppError(404, "TEACHER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên.");
    }

    const assignedHours = teacher.classes.reduce(
        (sum, c) => sum + c.course.credits * HOURS_PER_CREDIT,
        0
    );

    const todayStr = new Date().toISOString().split("T")[0];
    const todayEnd = new Date(`${todayStr}T23:59:59.999Z`);
    const todaySchedules: any[] = [];
    let pendingAttendanceSessionsCount = 0;

    for (const cls of teacher.classes) {
        if (cls.assignmentStatus !== "APPROVED") continue;
        for (const sc of cls.schedules) {
            const scDateStr = sc.date.toISOString().split("T")[0];
            if (scDateStr === todayStr) {
                todaySchedules.push({
                    id: sc.id,
                    classId: cls.id,
                    classCode: cls.code,
                    courseName: cls.course.name,
                    date: sc.date,
                    shift: sc.shift,
                    room: sc.room,
                    type: sc.type,
                    attendanceMarked: sc._count.attendances > 0,
                });
            }
            if (sc.date <= todayEnd && sc._count.attendances === 0) {
                pendingAttendanceSessionsCount++;
            }
        }
    }

    return {
        teacherCode: teacher.teacherCode,
        departmentName: teacher.department?.name || null,
        assignedClassesCount: teacher.classes.length,
        assignedHours,
        maxTeachingHours: teacher.maxTeachingHours,
        todaySchedules,
        pendingAttendanceSessionsCount,
    };
};

// =============================================================================
// CURRICULUM (KHUNG CHƯƠNG TRÌNH ĐÀO TẠO)
// =============================================================================

export const getCurriculums = async (query?: { majorId?: string; cohort?: string }) => {
    const where: any = {};
    if (query?.majorId) where.majorId = query.majorId;
    if (query?.cohort) {
        const c = query.cohort.trim();
        const alt = c.startsWith("K") ? c.substring(1) : `K${c}`;
        where.cohort = { in: [c, alt] };
    }

    const curriculums = await prisma.curriculum.findMany({
        where,
        include: {
            major: { include: { faculty: true } },
            courses: {
                include: {
                    course: { include: { department: true } },
                },
                orderBy: [{ semester: "asc" }, { course: { code: "asc" } }],
            },
        },
        orderBy: [{ major: { code: "asc" } }, { cohort: "asc" }],
    });

    return curriculums.map((curr) => ({
        ...curr,
        totalCredits: curr.courses.reduce((sum, cc) => sum + cc.course.credits, 0),
        totalCourses: curr.courses.length,
    }));
};

export const getMyCurriculum = async (studentId: string) => {
    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
            major: true,
            homeroomClass: true,
            grades: {
                where: { gradeStatus: "PUBLISHED", isPassed: true },
                include: { class: { include: { course: true } } },
            },
        },
    });

    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy hồ sơ sinh viên.");
    if (!student.majorId) {
        return { student, curriculum: null, earnedCredits: 0, passedCourseIds: [] };
    }

    const cohortCandidates = student.cohort
        ? [student.cohort, student.cohort.startsWith("K") ? student.cohort.substring(1) : `K${student.cohort}`]
        : [];

    const curriculum = await prisma.curriculum.findFirst({
        where: {
            majorId: student.majorId,
            ...(cohortCandidates.length > 0 ? { cohort: { in: cohortCandidates } } : {}),
        },
        include: {
            major: { include: { faculty: true } },
            courses: {
                include: { course: { include: { department: true } } },
                orderBy: [{ semester: "asc" }, { course: { code: "asc" } }],
            },
        },
    });

    const passedCourseIds = Array.from(new Set(student.grades.map((g) => g.class.courseId)));
    const earnedCredits = student.grades.reduce((sum, g) => sum + g.class.course.credits, 0);

    return {
        student: {
            id: student.id,
            studentCode: student.studentCode,
            cohort: student.cohort,
            major: student.major,
            homeroomClass: student.homeroomClass,
        },
        curriculum: curriculum
            ? {
                  ...curriculum,
                  totalCredits: curriculum.courses.reduce((sum, cc) => sum + cc.course.credits, 0),
                  totalCourses: curriculum.courses.length,
              }
            : null,
        earnedCredits,
        passedCourseIds,
    };
};

export const upsertCurriculum = async (data: {
    majorId: string;
    cohort: string;
    name: string;
    allowOverwrite?: boolean;
    courses: { courseId: string; semester: number; isRequired: boolean; electiveGroupName?: string }[];
    electiveGroups?: { name: string; minCredits: number; courseIds: string[] }[];
}) => {
    return prisma.$transaction(async (tx) => {
        const existing = await tx.curriculum.findUnique({
            where: { majorId_cohort: { majorId: data.majorId, cohort: data.cohort } },
        });
        if (existing && !data.allowOverwrite) {
            throw new AppError(
                409,
                "CURRICULUM_ALREADY_EXISTS",
                "Khung chương trình cho Ngành và Khóa này đã tồn tại. Truyền allowOverwrite=true để ghi đè."
            );
        }

        const curr = existing
            ? await tx.curriculum.update({
                  where: { id: existing.id },
                  data: { name: data.name },
              })
            : await tx.curriculum.create({
                  data: {
                      majorId: data.majorId,
                      cohort: data.cohort,
                      name: data.name,
                  },
              });

        await tx.curriculumCourse.deleteMany({ where: { curriculumId: curr.id } });
        await tx.curriculumElectiveGroup.deleteMany({ where: { curriculumId: curr.id } });

        const groupByCourseId = new Map<string, string>();
        if (data.electiveGroups && data.electiveGroups.length > 0) {
            for (const eg of data.electiveGroups) {
                const createdGroup = await tx.curriculumElectiveGroup.create({
                    data: {
                        curriculumId: curr.id,
                        name: eg.name,
                        minCredits: eg.minCredits,
                    },
                });
                for (const cid of eg.courseIds) {
                    groupByCourseId.set(cid, createdGroup.id);
                }
            }
        }

        await tx.curriculumCourse.createMany({
            data: data.courses.map((c) => ({
                curriculumId: curr.id,
                courseId: c.courseId,
                semester: c.semester,
                isRequired: c.isRequired,
                electiveGroupId: groupByCourseId.get(c.courseId) ?? null,
            })),
        });

        return tx.curriculum.findUnique({
            where: { id: curr.id },
            include: {
                major: true,
                electiveGroups: true,
                courses: { include: { course: true, electiveGroup: true }, orderBy: { semester: "asc" } },
            },
        });
    });
};
