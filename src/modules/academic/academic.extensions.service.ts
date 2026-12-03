import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";

// =============================================================================
// 1. ACADEMIC TERMS (HỌC KỲ TOÀN CỤC)
// =============================================================================

export const getTerms = async () => {
    return prisma.academicTerm.findMany({
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }],
    });
};

export const getCurrentTerm = async () => {
    const current = await prisma.academicTerm.findFirst({
        where: { isCurrent: true },
    });
    if (current) return current;
    return prisma.academicTerm.findFirst({
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }],
    });
};

export const createTerm = async (data: {
    academicYear: string;
    semester: number;
    name?: string;
    startDate: string;
    endDate: string;
    phase?: any;
    isCurrent?: boolean;
}) => {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    if (end <= start) {
        throw new AppError(400, "INVALID_DATE_RANGE", "Ngày kết thúc học kỳ phải sau ngày bắt đầu.");
    }

    const code = `${data.academicYear}-HK${data.semester}`;
    const name = data.name || `Học kỳ ${data.semester} (${data.academicYear})`;

    return prisma.$transaction(async (tx) => {
        if (data.isCurrent) {
            await tx.academicTerm.updateMany({
                where: { isCurrent: true },
                data: { isCurrent: false },
            });
        }
        return tx.academicTerm.create({
            data: {
                code,
                academicYear: data.academicYear,
                semester: data.semester,
                name,
                startDate: start,
                endDate: end,
                phase: data.phase ?? "PLANNING",
                isCurrent: data.isCurrent ?? false,
            },
        });
    });
};

export const activateTerm = async (termId: string, phase?: any) => {
    const existing = await prisma.academicTerm.findUnique({ where: { id: termId } });
    if (!existing) throw new AppError(404, "TERM_NOT_FOUND", "Không tìm thấy học kỳ.");

    return prisma.$transaction(async (tx) => {
        await tx.academicTerm.updateMany({
            where: { isCurrent: true, id: { not: termId } },
            data: { isCurrent: false },
        });
        return tx.academicTerm.update({
            where: { id: termId },
            data: {
                isCurrent: true,
                ...(phase ? { phase } : {}),
            },
        });
    });
};

// =============================================================================
// 2. ROOMS (PHÒNG HỌC)
// =============================================================================

export const getRooms = async (query?: { roomType?: string; minCapacity?: number; isActive?: boolean }) => {
    const where: any = {};
    if (query?.roomType) where.roomType = query.roomType;
    if (query?.minCapacity !== undefined && !isNaN(query.minCapacity)) {
        where.capacity = { gte: query.minCapacity };
    }
    if (query?.isActive !== undefined) where.isActive = query.isActive;

    return prisma.room.findMany({
        where,
        orderBy: { code: "asc" },
    });
};

export const createRoom = async (data: {
    code: string;
    name: string;
    building?: string;
    capacity?: number;
    roomType?: any;
    isActive?: boolean;
}) => {
    const dup = await prisma.room.findUnique({ where: { code: data.code } });
    if (dup) throw new AppError(409, "ROOM_ALREADY_EXISTS", `Mã phòng "${data.code}" đã tồn tại.`);
    return prisma.room.create({ data });
};

export const updateRoom = async (id: string, data: any) => {
    const room = await prisma.room.findUnique({ where: { id } });
    if (!room) throw new AppError(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng học.");
    return prisma.room.update({ where: { id }, data });
};

export const deleteRoom = async (id: string) => {
    const room = await prisma.room.findUnique({ where: { id } });
    if (!room) throw new AppError(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng học.");

    const activeSchedules = await prisma.schedule.count({
        where: {
            OR: [{ room: room.code }, { room: room.name }],
            status: { in: ["ACTIVE", "MAKEUP"] },
        },
    });
    if (activeSchedules > 0) {
        throw new AppError(
            409,
            "ROOM_IN_USE",
            `Phòng ${room.code} đang được sử dụng trong ${activeSchedules} buổi học/thi.`
        );
    }
    return prisma.room.delete({ where: { id } });
};

// =============================================================================
// 3. ORG, COURSE, CURRICULUM, CLASS CRUD EXTENSIONS
// =============================================================================

export const updateFaculty = async (id: string, data: { code?: string; name?: string; description?: string | null }) => {
    const fac = await prisma.faculty.findUnique({ where: { id } });
    if (!fac) throw new AppError(404, "FACULTY_NOT_FOUND", "Không tìm thấy Khoa.");
    return prisma.faculty.update({ where: { id }, data });
};

export const deleteFaculty = async (id: string) => {
    const fac = await prisma.faculty.findUnique({
        where: { id },
        include: { _count: { select: { departments: true, majors: true, teachers: true } } },
    });
    if (!fac) throw new AppError(404, "FACULTY_NOT_FOUND", "Không tìm thấy Khoa.");
    if (fac._count.departments > 0 || fac._count.majors > 0 || fac._count.teachers > 0) {
        throw new AppError(409, "FACULTY_IN_USE", "Không thể xóa Khoa khi vẫn còn Bộ môn, Ngành hoặc Giảng viên.");
    }
    return prisma.faculty.delete({ where: { id } });
};

export const updateMajor = async (id: string, data: { code?: string; name?: string; facultyId?: string }) => {
    const major = await prisma.major.findUnique({ where: { id } });
    if (!major) throw new AppError(404, "MAJOR_NOT_FOUND", "Không tìm thấy Ngành đào tạo.");
    return prisma.major.update({ where: { id }, data, include: { faculty: true } });
};

export const deleteMajor = async (id: string) => {
    const major = await prisma.major.findUnique({
        where: { id },
        include: { _count: { select: { students: true, curriculums: true, homeroomClasses: true } } },
    });
    if (!major) throw new AppError(404, "MAJOR_NOT_FOUND", "Không tìm thấy Ngành đào tạo.");
    if (major._count.students > 0 || major._count.curriculums > 0 || major._count.homeroomClasses > 0) {
        throw new AppError(409, "MAJOR_IN_USE", "Không thể xóa Ngành khi đã có Sinh viên, Lớp hành chính hoặc CTĐT.");
    }
    return prisma.major.delete({ where: { id } });
};

export const updateHomeroomClass = async (
    id: string,
    data: { code?: string; name?: string; cohort?: string; majorId?: string; advisorId?: string | null }
) => {
    const hc = await prisma.homeroomClass.findUnique({ where: { id } });
    if (!hc) throw new AppError(404, "HOMEROOM_NOT_FOUND", "Không tìm thấy lớp hành chính.");
    return prisma.homeroomClass.update({
        where: { id },
        data,
        include: {
            major: true,
            advisor: { include: { user: { include: { profile: true } } } },
        },
    });
};

export const deleteHomeroomClass = async (id: string) => {
    const hc = await prisma.homeroomClass.findUnique({
        where: { id },
        include: { _count: { select: { students: true } } },
    });
    if (!hc) throw new AppError(404, "HOMEROOM_NOT_FOUND", "Không tìm thấy lớp hành chính.");
    if (hc._count.students > 0) {
        throw new AppError(409, "HOMEROOM_IN_USE", "Không thể xóa lớp hành chính khi vẫn còn sinh viên.");
    }
    return prisma.homeroomClass.delete({ where: { id } });
};

export const deleteCourse = async (id: string) => {
    const course = await prisma.course.findUnique({
        where: { id },
        include: { _count: { select: { classes: true, curriculumCourses: true } } },
    });
    if (!course) throw new AppError(404, "COURSE_NOT_FOUND", "Không tìm thấy môn học.");
    if (course._count.classes > 0 || course._count.curriculumCourses > 0) {
        throw new AppError(409, "COURSE_IN_USE", "Không thể xóa môn học đã gắn vào CTĐT hoặc Lớp học phần.");
    }
    return prisma.course.delete({ where: { id } });
};

export const cloneCurriculum = async (
    sourceId: string,
    data: { targetMajorId?: string; targetCohort: string; name: string }
) => {
    const source = await prisma.curriculum.findUnique({
        where: { id: sourceId },
        include: { courses: true, electiveGroups: { include: { courses: true } } },
    });
    if (!source) throw new AppError(404, "CURRICULUM_NOT_FOUND", "Không tìm thấy CTĐT nguồn.");

    const majorId = data.targetMajorId ?? source.majorId;
    const dup = await prisma.curriculum.findUnique({
        where: { majorId_cohort: { majorId, cohort: data.targetCohort } },
    });
    if (dup) {
        throw new AppError(409, "CURRICULUM_ALREADY_EXISTS", "CTĐT đích đã tồn tại cho Ngành và Khóa này.");
    }

    return prisma.$transaction(async (tx) => {
        const cloned = await tx.curriculum.create({
            data: { majorId, cohort: data.targetCohort, name: data.name },
        });

        const groupIdMap = new Map<string, string>();
        for (const eg of source.electiveGroups) {
            const newEg = await tx.curriculumElectiveGroup.create({
                data: {
                    curriculumId: cloned.id,
                    name: eg.name,
                    minCredits: eg.minCredits,
                },
            });
            groupIdMap.set(eg.id, newEg.id);
        }

        if (source.courses.length > 0) {
            await tx.curriculumCourse.createMany({
                data: source.courses.map((cc) => ({
                    curriculumId: cloned.id,
                    courseId: cc.courseId,
                    semester: cc.semester,
                    isRequired: cc.isRequired,
                    electiveGroupId: cc.electiveGroupId ? groupIdMap.get(cc.electiveGroupId) ?? null : null,
                })),
            });
        }

        return tx.curriculum.findUnique({
            where: { id: cloned.id },
            include: {
                major: true,
                electiveGroups: true,
                courses: { include: { course: true }, orderBy: { semester: "asc" } },
            },
        });
    });
};

export const deleteCurriculum = async (id: string) => {
    const curr = await prisma.curriculum.findUnique({ where: { id } });
    if (!curr) throw new AppError(404, "CURRICULUM_NOT_FOUND", "Không tìm thấy CTĐT.");
    return prisma.curriculum.delete({ where: { id } });
};

export const updateClass = async (
    id: string,
    data: {
        code?: string;
        teacherId?: string | null;
        departmentId?: string | null;
        minCapacity?: number;
        maxCapacity?: number;
        status?: any;
        forceOverride?: boolean;
    }
) => {
    const cls = await prisma.class.findUnique({
        where: { id },
        include: { _count: { select: { students: { where: { registrationStatus: "ENROLLED" } } } } },
    });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    if (data.maxCapacity !== undefined && data.maxCapacity < cls._count.students) {
        throw new AppError(
            400,
            "CAPACITY_BELOW_ENROLLED",
            `Không thể giảm sĩ số tối đa (${data.maxCapacity}) xuống thấp hơn số SV đã đăng ký (${cls._count.students}).`
        );
    }
    if (
        data.teacherId !== undefined &&
        data.teacherId !== cls.teacherId &&
        cls.assignmentStatus === "APPROVED" &&
        !data.forceOverride
    ) {
        throw new AppError(
            400,
            "APPROVED_CLASS_PROTECTED",
            "Lớp học phần đã được duyệt chính thức (APPROVED). Cần forceOverride=true để thay đổi giảng viên."
        );
    }

    const { forceOverride: _ignore, ...updateData } = data;
    return prisma.class.update({
        where: { id },
        data: updateData,
        include: { course: true, department: true, teacher: true, practiceGroups: true },
    });
};

export const deleteClass = async (id: string) => {
    const cls = await prisma.class.findUnique({
        where: { id },
        include: { _count: { select: { students: true, grades: true, exams: true } } },
    });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    if (cls._count.students > 0 || cls._count.grades > 0 || cls._count.exams > 0) {
        throw new AppError(
            409,
            "CLASS_IN_USE",
            "Không thể xóa lớp học phần đã có sinh viên ghi danh, điểm số hoặc lịch thi."
        );
    }
    return prisma.$transaction(async (tx) => {
        await tx.schedule.deleteMany({ where: { classId: id } });
        await tx.classPracticeGroup.deleteMany({ where: { classId: id } });
        return tx.class.delete({ where: { id } });
    });
};

export const cancelLowEnrollmentClasses = async (data: {
    academicYear: string;
    semester: number;
    dryRun?: boolean;
}) => {
    const classes = await prisma.class.findMany({
        where: {
            academicYear: data.academicYear,
            semester: data.semester,
            status: { in: ["PENDING", "OPEN", "CONFIRMED"] },
        },
        include: {
            course: true,
            students: {
                where: { registrationStatus: "ENROLLED" },
                include: { student: { include: { user: true } } },
            },
        },
    });

    const lowClasses = classes.filter((c) => c.students.length < c.minCapacity);
    const affected = lowClasses.map((c) => ({
        classId: c.id,
        classCode: c.code,
        courseName: c.course.name,
        enrolledCount: c.students.length,
        minCapacity: c.minCapacity,
        affectedStudentIds: c.students.map((s) => s.studentId),
    }));

    if (!data.dryRun && lowClasses.length > 0) {
        const classIds = lowClasses.map((c) => c.id);
        await prisma.$transaction(async (tx) => {
            await tx.class.updateMany({
                where: { id: { in: classIds } },
                data: { status: "CANCELLED" },
            });
            await tx.classStudent.updateMany({
                where: { classId: { in: classIds }, registrationStatus: "ENROLLED" },
                data: { registrationStatus: "CANCELLED" },
            });
            const notifRows: Array<{ userId: string; source: string; title: string; content: string; refId: string }> = [];
            for (const c of lowClasses) {
                for (const st of c.students) {
                    notifRows.push({
                        userId: st.student.userId,
                        source: "ACADEMIC",
                        title: `Hủy lớp học phần ${c.code}`,
                        content: `Lớp ${c.course.name} (${c.code}) bị hủy do không đạt sĩ số tối thiểu (${c.students.length}/${c.minCapacity}).`,
                        refId: c.id,
                    });
                }
            }
            if (notifRows.length > 0) {
                await tx.unifiedNotification.createMany({ data: notifRows });
            }
        });
    }

    return {
        dryRun: Boolean(data.dryRun),
        cancelledClassesCount: lowClasses.length,
        affectedClasses: affected,
    };
};

export const updatePracticeGroup = async (
    classId: string,
    groupId: string,
    data: { teacherId?: string | null; maxCapacity?: number; name?: string }
) => {
    const pg = await prisma.classPracticeGroup.findUnique({ where: { id: groupId } });
    if (!pg || pg.classId !== classId) {
        throw new AppError(404, "INVALID_PRACTICE_GROUP", "Không tìm thấy nhóm thực hành thuộc lớp này.");
    }
    return prisma.classPracticeGroup.update({
        where: { id: groupId },
        data,
        include: { teacher: { include: { user: { include: { profile: true } } } } },
    });
};

// =============================================================================
// 4. ATTENDANCE LOCK / UNLOCK (P1)
// =============================================================================

export const lockAttendanceSession = async (
    scheduleId: string,
    user: { userId: string; role: string; teacherId?: string }
) => {
    const sc = await prisma.schedule.findUnique({
        where: { id: scheduleId },
        include: { class: true, practiceGroup: true },
    });
    if (!sc) throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học.");
    if (
        user.role === "TEACHER" &&
        sc.class.teacherId !== user.teacherId &&
        sc.practiceGroup?.teacherId !== user.teacherId
    ) {
        throw new AppError(403, "FORBIDDEN", "Bạn không phải giảng viên phụ trách buổi học này.");
    }
    return prisma.schedule.update({
        where: { id: scheduleId },
        data: {
            attendanceLocked: true,
            attendanceLockedBy: user.userId,
            attendanceLockedAt: new Date(),
        },
    });
};

export const unlockAttendanceSession = async (scheduleId: string) => {
    const sc = await prisma.schedule.findUnique({ where: { id: scheduleId } });
    if (!sc) throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học.");
    return prisma.schedule.update({
        where: { id: scheduleId },
        data: {
            attendanceLocked: false,
            attendanceLockedBy: null,
            attendanceLockedAt: null,
        },
    });
};

// =============================================================================
// 5. RESCHEDULE REQUEST REVIEW WORKFLOW (P2)
// =============================================================================

export const getRescheduleRequests = async (
    user: { role: string; teacherId?: string; teacher?: { position: string; effectivePositions?: string[] } },
    query?: { status?: string }
) => {
    const where: any = {};
    if (query?.status) where.status = query.status;
    const positions = user.teacher?.effectivePositions ?? (user.teacher?.position ? [user.teacher.position] : []);
    if (user.role === "TEACHER" && !positions.some((p) => p === "DEAN" || p === "VICE_DEAN")) {
        where.teacherId = user.teacherId;
    }

    const list = await prisma.rescheduleRequest.findMany({
        where,
        include: {
            schedule: { include: { class: { include: { course: true } } } },
            teacher: { include: { user: { include: { profile: true } } } },
        },
        orderBy: { createdAt: "desc" },
    });

    const enriched = await Promise.all(
        list.map(async (item) => {
            let hasConflict = false;
            if (item.status === "PENDING" && item.newDate && item.newShift) {
                const roomName = item.newRoom || item.schedule.room;
                const conflict = await prisma.schedule.findFirst({
                    where: {
                        id: { not: item.scheduleId },
                        date: item.newDate,
                        shift: item.newShift,
                        status: { not: "SUSPENDED" },
                        OR: [
                            { room: roomName },
                            { class: { teacherId: item.teacherId }, practiceGroupId: null },
                            { practiceGroup: { teacherId: item.teacherId } },
                        ],
                    },
                    select: { id: true },
                });
                hasConflict = Boolean(conflict);
            }
            return { ...item, hasConflict };
        })
    );

    return enriched;
};

export const reviewRescheduleRequest = async (
    requestId: string,
    reviewerUserId: string,
    data: { status: "APPROVED" | "REJECTED"; newRoom?: string; reviewNote?: string }
) => {
    const reqRecord = await prisma.rescheduleRequest.findUnique({
        where: { id: requestId },
        include: {
            schedule: {
                include: {
                    class: {
                        include: {
                            course: true,
                            students: {
                                where: { registrationStatus: "ENROLLED" },
                                include: { student: true },
                            },
                        },
                    },
                },
            },
            teacher: true,
        },
    });
    if (!reqRecord) throw new AppError(404, "REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu dời lịch.");
    if (reqRecord.status !== "PENDING") {
        throw new AppError(409, "REQUEST_ALREADY_PROCESSED", "Yêu cầu dời lịch này đã được xử lý.");
    }

    if (data.status === "REJECTED") {
        const updated = await prisma.rescheduleRequest.update({
            where: { id: requestId },
            data: {
                status: "REJECTED",
                reviewedById: reviewerUserId,
                reviewNote: data.reviewNote,
                reviewedAt: new Date(),
            },
        });
        await prisma.unifiedNotification.create({
            data: {
                userId: reqRecord.teacher.userId,
                source: "ACADEMIC",
                title: "Yêu cầu dời lịch bị từ chối",
                content: `Yêu cầu dời lịch lớp ${reqRecord.schedule.class.code} bị từ chối${data.reviewNote ? `: ${data.reviewNote}` : "."}`,
                refId: reqRecord.id,
            },
        });
        return updated;
    }

    const newDate = reqRecord.newDate;
    const newShift = reqRecord.newShift;
    const newRoom = data.newRoom || reqRecord.newRoom || reqRecord.schedule.room;
    if (!newDate || !newShift) {
        throw new AppError(400, "MISSING_NEW_SCHEDULE", "Yêu cầu dời lịch chưa có ngày hoặc ca học mới.");
    }

    return prisma.$transaction(async (tx) => {
        const conflict = await tx.schedule.findFirst({
            where: {
                id: { not: reqRecord.scheduleId },
                date: newDate,
                shift: newShift,
                status: { not: "SUSPENDED" },
                OR: [
                    { room: newRoom },
                    { class: { teacherId: reqRecord.teacherId }, practiceGroupId: null },
                    { practiceGroup: { teacherId: reqRecord.teacherId } },
                ],
            },
        });
        if (conflict) {
            throw new AppError(
                409,
                "RESCHEDULE_CONFLICT",
                `Không thể duyệt dời lịch do trùng lịch phòng ${newRoom} hoặc giảng viên vào ${newDate.toISOString().split("T")[0]} (${newShift}).`
            );
        }

        await tx.schedule.update({
            where: { id: reqRecord.scheduleId },
            data: { status: "RESCHEDULED" },
        });

        const makeupSchedule = await tx.schedule.create({
            data: {
                classId: reqRecord.schedule.classId,
                sessionType: reqRecord.schedule.sessionType,
                practiceGroupId: reqRecord.schedule.practiceGroupId,
                date: newDate,
                shift: newShift,
                room: newRoom,
                type: "MAKEUP",
                status: "ACTIVE",
            },
        });

        const updatedRequest = await tx.rescheduleRequest.update({
            where: { id: requestId },
            data: {
                status: "APPROVED",
                newRoom,
                reviewedById: reviewerUserId,
                reviewNote: data.reviewNote,
                reviewedAt: new Date(),
                makeupScheduleId: makeupSchedule.id,
            },
        });

        const dateText = newDate.toISOString().split("T")[0];
        const notifUsers = new Set<string>([reqRecord.teacher.userId]);
        for (const cs of reqRecord.schedule.class.students) {
            if (!reqRecord.schedule.practiceGroupId || cs.practiceGroupId === reqRecord.schedule.practiceGroupId) {
                notifUsers.add(cs.student.userId);
            }
        }
        await tx.unifiedNotification.createMany({
            data: Array.from(notifUsers).map((userId) => ({
                userId,
                source: "ACADEMIC",
                title: `Thay đổi lịch học lớp ${reqRecord.schedule.class.code}`,
                content: `Buổi học ${reqRecord.schedule.date.toISOString().split("T")[0]} (${reqRecord.schedule.shift}) được dời sang ${dateText} (${newShift}) tại phòng ${newRoom}.`,
                refId: makeupSchedule.id,
            })),
        });

        return { request: updatedRequest, makeupSchedule };
    });
};

// =============================================================================
// 6. ACADEMIC STANDING & GRADUATION AUDIT (P2)
// =============================================================================

export const evaluateAcademicStanding = async (
    data: { academicYear: string; semester: number },
    evaluatorUserId: string
) => {
    const students = await prisma.student.findMany({
        where: { status: "ACTIVE" },
        include: {
            grades: {
                where: { gradeStatus: "PUBLISHED", totalScore: { not: null } },
                include: { class: { include: { course: true } } },
            },
            standingRecords: {
                orderBy: [{ academicYear: "desc" }, { semester: "desc" }],
                take: 2,
            },
        },
    });

    const results: any[] = [];
    for (const student of students) {
        const termGrades = student.grades.filter(
            (g) => g.class.academicYear === data.academicYear && g.class.semester === data.semester
        );
        if (termGrades.length === 0) continue;

        let termWeighted = 0;
        let termCredits = 0;
        for (const g of termGrades) {
            const cr = g.class.course.credits;
            if (g.gpa4 !== null) {
                termWeighted += g.gpa4 * cr;
                termCredits += cr;
            }
        }
        const termGpa = termCredits > 0 ? Math.round((termWeighted / termCredits) * 100) / 100 : 0;

        let cumWeighted = 0;
        let cumCredits = 0;
        let earnedCredits = 0;
        let debtCredits = 0;
        for (const g of student.grades) {
            const cr = g.class.course.credits;
            if (g.gpa4 !== null) {
                cumWeighted += g.gpa4 * cr;
                cumCredits += cr;
            }
            if (g.isPassed) earnedCredits += cr;
            else if (g.letterGrade !== "W") debtCredits += cr;
        }
        const cumulativeGpa = cumCredits > 0 ? Math.round((cumWeighted / cumCredits) * 100) / 100 : 0;

        let standing: any = "GOOD_STANDING";
        let reason = "Đạt chuẩn kết quả học tập học kỳ.";
        const prevWarnings = student.standingRecords.filter((r) =>
            ["WARNING_LEVEL_1", "WARNING_LEVEL_2", "PROBATION"].includes(r.standing)
        ).length;

        if (termGpa < 0.8 || cumulativeGpa < 1.2 || debtCredits >= 24) {
            standing = prevWarnings >= 2 ? "FORCED_WITHDRAWAL" : "WARNING_LEVEL_2";
            reason = `GPA kỳ ${termGpa}, CPA ${cumulativeGpa}, nợ ${debtCredits} tín chỉ.`;
        } else if (termGpa < 1.2 || cumulativeGpa < 1.6 || debtCredits >= 12) {
            standing = "WARNING_LEVEL_1";
            reason = `GPA kỳ ${termGpa}, CPA ${cumulativeGpa}, nợ ${debtCredits} tín chỉ.`;
        }

        const record = await prisma.academicStandingRecord.upsert({
            where: {
                studentId_academicYear_semester: {
                    studentId: student.id,
                    academicYear: data.academicYear,
                    semester: data.semester,
                },
            },
            update: {
                termGpa,
                cumulativeGpa,
                termCredits,
                earnedCredits,
                debtCredits,
                standing,
                reason,
                evaluatedById: evaluatorUserId,
                evaluatedAt: new Date(),
            },
            create: {
                studentId: student.id,
                academicYear: data.academicYear,
                semester: data.semester,
                termGpa,
                cumulativeGpa,
                termCredits,
                earnedCredits,
                debtCredits,
                standing,
                reason,
                evaluatedById: evaluatorUserId,
            },
        });
        results.push(record);
    }

    return { evaluatedCount: results.length, records: results };
};

export const getAcademicStanding = async (
    user: { role: string; studentId?: string; teacherId?: string },
    query?: { academicYear?: string; semester?: number; studentId?: string }
) => {
    const where: any = {};
    if (query?.academicYear) where.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) where.semester = query.semester;

    if (user.role === "STUDENT") {
        where.studentId = user.studentId;
    } else if (user.role === "TEACHER") {
        where.student = { homeroomClass: { advisorId: user.teacherId } };
        if (query?.studentId) where.studentId = query.studentId;
    } else if (query?.studentId) {
        where.studentId = query.studentId;
    }

    return prisma.academicStandingRecord.findMany({
        where,
        include: {
            student: {
                include: {
                    user: { include: { profile: true } },
                    major: true,
                    homeroomClass: true,
                },
            },
        },
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }, { evaluatedAt: "desc" }],
    });
};

export const getMyGraduationAudit = async (studentId: string) => {
    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
            major: true,
            grades: {
                where: { gradeStatus: "PUBLISHED", isPassed: true },
                include: { class: { include: { course: true } } },
            },
            invoices: {
                where: { status: { in: ["UNPAID", "PARTIAL"] } },
            },
            disciplineRecords: true,
        },
    });
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên.");

    const cohortCandidates = student.cohort
        ? [student.cohort, student.cohort.startsWith("K") ? student.cohort.substring(1) : `K${student.cohort}`]
        : [];
    const curriculum = student.majorId
        ? await prisma.curriculum.findFirst({
              where: {
                  majorId: student.majorId,
                  ...(cohortCandidates.length > 0 ? { cohort: { in: cohortCandidates } } : {}),
              },
              include: {
                  electiveGroups: { include: { courses: { include: { course: true } } } },
                  courses: { include: { course: true } },
              },
          })
        : null;

    const passedCourseIds = new Set(student.grades.map((g) => g.class.courseId));
    const earnedCredits = Array.from(passedCourseIds).reduce((sum, cid) => {
        const g = student.grades.find((x) => x.class.courseId === cid);
        return sum + (g?.class.course.credits || 0);
    }, 0);

    const requiredCourses = curriculum?.courses.filter((cc) => cc.isRequired) || [];
    const missingRequiredCourses = requiredCourses
        .filter((cc) => !passedCourseIds.has(cc.courseId))
        .map((cc) => ({
            courseId: cc.courseId,
            code: cc.course.code,
            name: cc.course.name,
            credits: cc.course.credits,
            semester: cc.semester,
        }));

    const electiveGroupProgress = (curriculum?.electiveGroups || []).map((eg) => {
        const groupEarned = eg.courses
            .filter((cc) => passedCourseIds.has(cc.courseId))
            .reduce((s, cc) => s + cc.course.credits, 0);
        return {
            id: eg.id,
            name: eg.name,
            minCredits: eg.minCredits,
            earnedCredits: groupEarned,
            isMet: groupEarned >= eg.minCredits,
        };
    });

    const requiredCredits = curriculum
        ? curriculum.courses.reduce((s, c) => s + c.course.credits, 0)
        : 0;
    const debtAmount = student.invoices.reduce(
        (s, inv) => s + Math.max(0, inv.totalAmount - inv.paidAmount),
        0
    );
    const hasBlockingDiscipline = student.disciplineRecords.some((d) =>
        ["SUSPENSION", "EXPULSION"].includes(d.level)
    );

    const isEligible =
        Boolean(curriculum) &&
        missingRequiredCourses.length === 0 &&
        electiveGroupProgress.every((eg) => eg.isMet) &&
        debtAmount === 0 &&
        !hasBlockingDiscipline;

    return {
        isEligible,
        earnedCredits,
        requiredCredits,
        electiveGroupProgress,
        missingRequiredCourses,
        debtAmount,
        hasBlockingDiscipline,
    };
};
