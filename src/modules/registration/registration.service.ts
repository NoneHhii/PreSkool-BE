import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";
import { syncStudentTeamMembership } from "../teams/teams.service.ts";

const syncStudentTeamSafe = async (classId: string, studentId: string, action: "ADD" | "REMOVE") => {
    try {
        const student = await prisma.student.findUnique({ where: { id: studentId }, select: { userId: true } });
        if (student?.userId) {
            await syncStudentTeamMembership(classId, student.userId, action);
        }
    } catch {
        // Non-blocking side effect for Teams auto-membership
    }
};

export type ComputedPeriodStatus = "UPCOMING" | "OPEN" | "CLOSED";

export const computePeriodStatus = (period: {
    startTime: Date;
    endTime: Date;
    manualStatus?: string | null;
}): ComputedPeriodStatus => {
    if (period.manualStatus === "CLOSED") return "CLOSED";
    if (period.manualStatus === "OPEN") return "OPEN";
    const now = new Date();
    if (now < period.startTime) return "UPCOMING";
    if (now > period.endTime) return "CLOSED";
    return "OPEN";
};

export const createRegistrationPeriod = async (data: {
    name: string;
    academicYear: string;
    semester: number;
    startTime: string;
    endTime: string;
    minCredits: number;
    maxCredits: number;
    type: "NORMAL" | "RETAKE" | "ADJUSTMENT";
}) => {
    const start = new Date(data.startTime);
    const end = new Date(data.endTime);

    if (start >= end) {
        throw new AppError(400, "INVALID_TIME_RANGE", "Thời gian bắt đầu phải nhỏ hơn thời gian kết thúc.");
    }
    if (data.minCredits < 0 || data.minCredits > data.maxCredits) {
        throw new AppError(400, "INVALID_CREDITS_RANGE", "Số tín chỉ tối thiểu phải >= 0 và <= số tín chỉ tối đa.");
    }

    const overlapping = await prisma.registrationPeriod.findFirst({
        where: {
            academicYear: data.academicYear,
            semester: data.semester,
            NOT: { manualStatus: "CLOSED" },
            startTime: { lte: end },
            endTime: { gte: start },
        },
    });

    if (overlapping) {
        throw new AppError(
            409,
            "PERIOD_OVERLAP",
            `Đã tồn tại đợt đăng ký "${overlapping.name}" bị trùng thời gian trong học kỳ ${data.semester} năm học ${data.academicYear}.`
        );
    }

    const created = await prisma.registrationPeriod.create({
        data: {
            name: data.name,
            academicYear: data.academicYear,
            semester: data.semester,
            startTime: start,
            endTime: end,
            minCredits: data.minCredits,
            maxCredits: data.maxCredits,
            type: data.type,
        },
    });

    return {
        ...created,
        status: computePeriodStatus(created),
    };
};

export const getRegistrationPeriods = async () => {
    const periods = await prisma.registrationPeriod.findMany({
        orderBy: { startTime: "desc" },
    });
    return periods.map((p) => ({
        ...p,
        status: computePeriodStatus(p),
    }));
};

export const updateRegistrationPeriod = async (
    id: string,
    data: { name?: string; startTime?: string; endTime?: string; minCredits?: number; maxCredits?: number; type?: any }
) => {
    const existing = await prisma.registrationPeriod.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "PERIOD_NOT_FOUND", "Không tìm thấy đợt đăng ký học phần.");

    const updated = await prisma.registrationPeriod.update({
        where: { id },
        data: {
            ...data,
            ...(data.startTime ? { startTime: new Date(data.startTime) } : {}),
            ...(data.endTime ? { endTime: new Date(data.endTime) } : {}),
        },
    });
    return { ...updated, status: computePeriodStatus(updated) };
};

export const deleteRegistrationPeriod = async (id: string) => {
    const existing = await prisma.registrationPeriod.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "PERIOD_NOT_FOUND", "Không tìm thấy đợt đăng ký học phần.");
    const status = computePeriodStatus(existing);
    if (status !== "UPCOMING") {
        throw new AppError(400, "PERIOD_NOT_UPCOMING", "Chỉ được phép xóa đợt đăng ký chưa bắt đầu (UPCOMING).");
    }
    return prisma.registrationPeriod.delete({ where: { id } });
};

export const updatePeriodStatus = async (id: string, status: "OPEN" | "CLOSED") => {
    const existing = await prisma.registrationPeriod.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError(404, "PERIOD_NOT_FOUND", "Không tìm thấy đợt đăng ký học phần.");
    }

    const updated = await prisma.registrationPeriod.update({
        where: { id },
        data: { manualStatus: status },
    });

    return {
        ...updated,
        status: computePeriodStatus(updated),
    };
};

export const getActiveRegistrationPeriod = async (academicYear?: string, semester?: number) => {
    const periods = await prisma.registrationPeriod.findMany({
        where: {
            ...(academicYear ? { academicYear } : {}),
            ...(semester !== undefined ? { semester } : {}),
        },
        orderBy: { startTime: "desc" },
    });

    return periods.find((p) => computePeriodStatus(p) === "OPEN") || null;
};

const checkTuitionDebtBlock = async (
    studentId: string,
    targetAcademicYear: string,
    targetSemester: number
): Promise<{ blocked: boolean; reason: string | null }> => {
    const now = new Date();
    const overdueInvoices = await prisma.invoice.findMany({
        where: {
            studentId,
            status: { in: ["UNPAID", "PARTIAL"] },
            dueDate: { lt: now },
            NOT: {
                AND: [
                    { academicYear: targetAcademicYear },
                    { semester: targetSemester },
                ],
            },
        },
    });

    if (overdueInvoices.length > 0) {
        return {
            blocked: true,
            reason: `Bạn đang có ${overdueInvoices.length} hóa đơn học phí kỳ trước quá hạn chưa thanh toán.`,
        };
    }

    return { blocked: false, reason: null };
};

const DAY_NAMES = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

const buildSchedulePatterns = (
    schedules: Array<{ date: Date; shift: string; room: string; type: string; sessionType?: string }>
) => {
    const patternMap = new Map<
        string,
        { dayOfWeek: number; shift: string; room: string; type: string; sessionType: string }
    >();
    for (const sc of schedules) {
        const dow = sc.date.getDay();
        const sessionType = sc.sessionType || "THEORY";
        const key = `${dow}|${sc.shift}|${sc.room}|${sc.type}|${sessionType}`;
        if (!patternMap.has(key)) {
            patternMap.set(key, {
                dayOfWeek: dow,
                shift: sc.shift,
                room: sc.room,
                type: sc.type,
                sessionType,
            });
        }
    }
    const patterns = Array.from(patternMap.values());
    const summary =
        patterns.length > 0
            ? patterns.map((p) => `${DAY_NAMES[p.dayOfWeek]} (${p.shift}) - Phòng ${p.room}`).join("; ")
            : "Chưa xếp lịch";
    return { patterns, summary };
};

const findFirstScheduleConflict = (
    schedules: Array<{ date: Date; shift: string }>,
    busySlots: Map<string, string>
): string | null => {
    for (const sc of schedules) {
        const dateKey = sc.date.toISOString().split("T")[0];
        const slotKey = `${dateKey}|${sc.shift}`;
        const conflictCode = busySlots.get(slotKey);
        if (conflictCode) {
            return `Trùng lịch học với lớp ${conflictCode} (${dateKey} - ${sc.shift}).`;
        }
    }
    return null;
};

export const getAvailableClasses = async (
    user: { role: string; studentId?: string },
    query: { academicYear?: string; semester?: number; search?: string; courseId?: string }
) => {
    const activePeriod = await getActiveRegistrationPeriod(query.academicYear, query.semester);

    const targetAcademicYear = query.academicYear ?? activePeriod?.academicYear;
    const targetSemester = query.semester ?? activePeriod?.semester;

    if (!targetAcademicYear || targetSemester === undefined) {
        return {
            activePeriod: null,
            currentEnrolledCredits: 0,
            tuitionDebtBlocked: false,
            blockReason: null,
            classes: [],
        };
    }

    const classWhere: any = {
        academicYear: targetAcademicYear,
        semester: targetSemester,
        assignmentStatus: "APPROVED",
        status: { notIn: ["CLOSED", "CANCELLED"] },
    };
    if (query.courseId) classWhere.courseId = query.courseId;
    if (query.search) {
        classWhere.OR = [
            { code: { contains: query.search, mode: "insensitive" } },
            { course: { name: { contains: query.search, mode: "insensitive" } } },
            { course: { code: { contains: query.search, mode: "insensitive" } } },
        ];
    }

    const classes = await prisma.class.findMany({
        where: classWhere,
        include: {
            course: { include: { prerequisites: { select: { id: true, code: true, name: true } } } },
            teacher: {
                include: {
                    user: { include: { profile: true } },
                },
            },
            practiceGroups: {
                orderBy: { groupNumber: "asc" },
                include: {
                    teacher: {
                        include: {
                            user: { include: { profile: true } },
                        },
                    },
                    schedules: {
                        where: { status: { not: "SUSPENDED" } },
                        orderBy: { date: "asc" },
                    },
                    _count: {
                        select: {
                            students: { where: { registrationStatus: "ENROLLED" } },
                        },
                    },
                },
            },
            schedules: {
                where: { status: { not: "SUSPENDED" } },
                orderBy: { date: "asc" },
            },
            _count: {
                select: {
                    students: { where: { registrationStatus: "ENROLLED" } },
                },
            },
            students: {
                where: { registrationStatus: "WAITLISTED" },
                select: { studentId: true, waitlistPosition: true },
            },
        },
        orderBy: { code: "asc" },
    });

    let currentEnrolledCredits = 0;
    const enrolledClassIds = new Set<string>();
    const enrolledCourseIds = new Set<string>();
    const enrolledGroupByClassId = new Map<string, string | null>();
    const passedCourseIds = new Set<string>();
    const busySlots = new Map<string, string>(); // "YYYY-MM-DD|shift" -> class.code
    let debtStatus = { blocked: false, reason: null as string | null };

    if (user.role === "STUDENT" && user.studentId) {
        debtStatus = await checkTuitionDebtBlock(user.studentId, targetAcademicYear, targetSemester);

        const [myEnrollments, myPassedGrades] = await Promise.all([
            prisma.classStudent.findMany({
                where: {
                    studentId: user.studentId,
                    registrationStatus: "ENROLLED",
                    class: {
                        academicYear: targetAcademicYear,
                        semester: targetSemester,
                    },
                },
                include: {
                    class: {
                        include: {
                            course: true,
                            schedules: { where: { status: { not: "SUSPENDED" } } },
                        },
                    },
                },
            }),
            prisma.grade.findMany({
                where: { studentId: user.studentId, isPassed: true, gradeStatus: "PUBLISHED" },
                include: { class: { select: { courseId: true } } },
            }),
        ]);

        for (const g of myPassedGrades) {
            passedCourseIds.add(g.class.courseId);
        }

        for (const enr of myEnrollments) {
            enrolledClassIds.add(enr.classId);
            enrolledCourseIds.add(enr.class.courseId);
            enrolledGroupByClassId.set(enr.classId, enr.practiceGroupId);
            currentEnrolledCredits += enr.class.course.credits;
            for (const sc of enr.class.schedules) {
                if (!sc.practiceGroupId || sc.practiceGroupId === enr.practiceGroupId) {
                    busySlots.set(`${sc.date.toISOString().split("T")[0]}|${sc.shift}`, enr.class.code);
                }
            }
        }
    }

    const periodIsOpen = activePeriod ? computePeriodStatus(activePeriod) === "OPEN" : false;

    const formattedClasses = classes.map((cls) => {
        const enrolledCount = cls._count.students;
        const isEnrolled = enrolledClassIds.has(cls.id);
        const myPracticeGroupId = enrolledGroupByClassId.get(cls.id) ?? null;

        const theorySchedules = cls.schedules.filter((sc) => !sc.practiceGroupId);
        const { patterns: theoryPatterns, summary: theoryScheduleSummary } = buildSchedulePatterns(theorySchedules);

        let baseDisabledReason: string | null = null;
        if (!isEnrolled && user.role === "STUDENT") {
            if (!periodIsOpen) {
                baseDisabledReason = "Chưa mở hoặc đã đóng đợt đăng ký học phần.";
            } else if (debtStatus.blocked) {
                baseDisabledReason = debtStatus.reason;
            } else if (enrolledCourseIds.has(cls.courseId)) {
                baseDisabledReason = `Bạn đã đăng ký một lớp khác của môn ${cls.course.name} trong kỳ này.`;
            } else if (enrolledCount >= cls.maxCapacity) {
                baseDisabledReason = `Lớp học phần ${cls.code} đã đủ sĩ số (${enrolledCount}/${cls.maxCapacity}).`;
            } else if (activePeriod && currentEnrolledCredits + cls.course.credits > activePeriod.maxCredits) {
                baseDisabledReason = `Vượt quá số tín chỉ tối đa (${activePeriod.maxCredits} tín chỉ).`;
            } else {
                baseDisabledReason = findFirstScheduleConflict(theorySchedules, busySlots);
            }
        }

        const practiceGroups = cls.practiceGroups.map((pg) => {
            const pgEnrolledCount = pg._count.students;
            const { patterns: pgPatterns, summary: pgScheduleSummary } = buildSchedulePatterns(pg.schedules);
            let pgCanEnroll = true;
            let pgDisabledReason: string | null = null;

            if (isEnrolled) {
                if (myPracticeGroupId === pg.id) {
                    pgCanEnroll = false;
                    pgDisabledReason = "Nhóm thực hành bạn đang theo học.";
                } else if (!periodIsOpen) {
                    pgCanEnroll = false;
                    pgDisabledReason = "Đã đóng đợt đăng ký, không thể đổi nhóm.";
                } else if (pgEnrolledCount >= pg.maxCapacity) {
                    pgCanEnroll = false;
                    pgDisabledReason = `${pg.name} đã đủ sĩ số (${pgEnrolledCount}/${pg.maxCapacity}).`;
                } else {
                    const conflict = findFirstScheduleConflict(pg.schedules, busySlots);
                    if (conflict) {
                        pgCanEnroll = false;
                        pgDisabledReason = conflict;
                    }
                }
            } else if (user.role === "STUDENT") {
                if (baseDisabledReason) {
                    pgCanEnroll = false;
                    pgDisabledReason = baseDisabledReason;
                } else if (pgEnrolledCount >= pg.maxCapacity) {
                    pgCanEnroll = false;
                    pgDisabledReason = `${pg.name} đã đủ sĩ số (${pgEnrolledCount}/${pg.maxCapacity}).`;
                } else {
                    const conflict = findFirstScheduleConflict(pg.schedules, busySlots);
                    if (conflict) {
                        pgCanEnroll = false;
                        pgDisabledReason = conflict;
                    }
                }
            }

            return {
                id: pg.id,
                groupNumber: pg.groupNumber,
                code: pg.code,
                name: pg.name,
                enrolledCount: pgEnrolledCount,
                maxCapacity: pg.maxCapacity,
                isMyGroup: myPracticeGroupId === pg.id,
                teacher: pg.teacher
                    ? {
                          id: pg.teacher.id,
                          fullName: pg.teacher.user.profile?.fullName || pg.teacher.teacherCode,
                      }
                    : cls.teacher
                    ? {
                          id: cls.teacher.id,
                          fullName: cls.teacher.user.profile?.fullName || cls.teacher.teacherCode,
                      }
                    : null,
                scheduleSummary: pgScheduleSummary,
                schedules: pgPatterns,
                canEnroll: pgCanEnroll,
                disabledReason: pgDisabledReason,
            };
        });

        let canEnroll = true;
        let disabledReason: string | null = baseDisabledReason;

        if (!isEnrolled && user.role === "STUDENT") {
            if (baseDisabledReason) {
                canEnroll = false;
            } else if (practiceGroups.length > 0 && !practiceGroups.some((pg) => pg.canEnroll)) {
                canEnroll = false;
                disabledReason =
                    practiceGroups.find((pg) => pg.disabledReason)?.disabledReason ||
                    "Tất cả nhóm thực hành của lớp đều đã đầy hoặc trùng lịch.";
            }
        }

        const combinedScheduleSummary =
            practiceGroups.length > 0
                ? `LT: ${theoryScheduleSummary} | ${practiceGroups
                      .map((pg) => `${pg.code}: ${pg.scheduleSummary}`)
                      .join(" | ")}`
                : theoryScheduleSummary;

        const missingPrerequisites = cls.course.prerequisites
            .filter((p) => user.role === "STUDENT" && !passedCourseIds.has(p.id))
            .map((p) => `${p.code} - ${p.name}`);
        const prerequisitesMet = missingPrerequisites.length === 0;
        const myWaitlistEntry =
            user.role === "STUDENT" && user.studentId
                ? cls.students.find((w) => w.studentId === user.studentId)
                : null;

        return {
            id: cls.id,
            code: cls.code,
            academicYear: cls.academicYear,
            semester: cls.semester,
            course: {
                id: cls.course.id,
                code: cls.course.code,
                name: cls.course.name,
                credits: cls.course.credits,
                theoryCredits: cls.course.theoryCredits,
                practiceCredits: cls.course.practiceCredits,
            },
            teacher: cls.teacher
                ? {
                      id: cls.teacher.id,
                      fullName: cls.teacher.user.profile?.fullName || cls.teacher.teacherCode,
                  }
                : null,
            enrolledCount,
            minCapacity: cls.minCapacity,
            maxCapacity: cls.maxCapacity,
            classStatus: cls.status,
            waitlistCount: cls.students.length,
            isWaitlisted: Boolean(myWaitlistEntry),
            waitlistPosition: myWaitlistEntry?.waitlistPosition ?? null,
            prerequisitesMet,
            missingPrerequisites,
            isEnrolled,
            requiresPracticeGroup: practiceGroups.length > 0,
            myPracticeGroupId,
            theoryScheduleSummary,
            scheduleSummary: combinedScheduleSummary,
            schedules: theoryPatterns,
            practiceGroups,
            canEnroll,
            disabledReason,
        };
    });

    return {
        activePeriod: activePeriod
            ? {
                  id: activePeriod.id,
                  name: activePeriod.name,
                  academicYear: activePeriod.academicYear,
                  semester: activePeriod.semester,
                  minCredits: activePeriod.minCredits,
                  maxCredits: activePeriod.maxCredits,
                  startTime: activePeriod.startTime,
                  endTime: activePeriod.endTime,
                  status: computePeriodStatus(activePeriod),
              }
            : null,
        currentEnrolledCredits,
        tuitionDebtBlocked: debtStatus.blocked,
        blockReason: debtStatus.reason,
        classes: formattedClasses,
    };
};

export const autoEnrollBatch = async (homeroomClassId: string, classIds: string[]) => {
    const students = await prisma.student.findMany({
        where: { homeroomClassId, status: "ACTIVE" },
    });

    if (students.length === 0) {
        throw new AppError(404, "NO_ACTIVE_STUDENTS", "Không tìm thấy sinh viên đang hoạt động nào trong lớp hành chính này.");
    }

    const classes = await prisma.class.findMany({
        where: { id: { in: classIds } },
        include: { practiceGroups: { orderBy: { groupNumber: "asc" } } },
    });
    const classMap = new Map(classes.map((c) => [c.id, c]));

    let enrolledCount = 0;
    const skippedDetails: { studentCode: string; classCode: string; reason: string }[] = [];

    await prisma.$transaction(async (tx) => {
        for (const classId of classIds) {
            const cls = classMap.get(classId);
            if (!cls) continue;

            for (let idx = 0; idx < students.length; idx++) {
                const student = students[idx];
                const existing = await tx.classStudent.findUnique({
                    where: { classId_studentId: { classId, studentId: student.id } },
                });

                if (existing && existing.registrationStatus === "ENROLLED") {
                    skippedDetails.push({
                        studentCode: student.studentCode,
                        classCode: cls.code,
                        reason: "Đã ghi danh từ trước",
                    });
                    continue;
                }

                const assignedGroupId =
                    cls.practiceGroups.length > 0
                        ? cls.practiceGroups[idx % cls.practiceGroups.length].id
                        : null;

                await tx.classStudent.upsert({
                    where: { classId_studentId: { classId, studentId: student.id } },
                    update: {
                        registrationStatus: "ENROLLED",
                        practiceGroupId: assignedGroupId,
                        isManualOverride: true,
                    },
                    create: {
                        classId,
                        studentId: student.id,
                        practiceGroupId: assignedGroupId,
                        registrationStatus: "ENROLLED",
                        isManualOverride: true,
                    },
                });
                enrolledCount++;
            }
        }
    });

    for (const classId of classIds) {
        for (const student of students) {
            await syncStudentTeamMembership(classId, student.userId, "ADD").catch(() => undefined);
        }
    }

    return {
        enrolledCount,
        skippedCount: skippedDetails.length,
        skippedDetails,
    };
};

export const enrollStudent = async (
    studentId: string,
    classId: string,
    isOverride: boolean = false,
    practiceGroupId?: string
) => {
    const resultData = await prisma.$transaction(async (tx) => {
        // Lock class row to prevent concurrent over-enrollment race condition
        await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;

        const targetClass = await tx.class.findUnique({
            where: { id: classId },
            include: {
                course: true,
                practiceGroups: {
                    orderBy: { groupNumber: "asc" },
                    include: {
                        _count: { select: { students: { where: { registrationStatus: "ENROLLED" } } } },
                    },
                },
                schedules: { where: { status: { not: "SUSPENDED" } } },
                _count: { select: { students: { where: { registrationStatus: "ENROLLED" } } } },
            },
        });

        if (!targetClass) {
            throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
        }

        if (targetClass.status === "CLOSED" || targetClass.status === "CANCELLED") {
            if (!isOverride) {
                throw new AppError(400, "CLASS_NOT_OPEN", `Lớp học phần ${targetClass.code} đã đóng hoặc bị hủy.`);
            }
        }

        if (!isOverride && targetClass.assignmentStatus !== "APPROVED") {
            throw new AppError(
                400,
                "CLASS_NOT_OPEN",
                `Lớp học phần ${targetClass.code} chưa được Khoa phê duyệt mở chính thức.`
            );
        }

        const existingSameClass = await tx.classStudent.findUnique({
            where: { classId_studentId: { classId, studentId } },
        });
        if (existingSameClass && existingSameClass.registrationStatus === "ENROLLED") {
            throw new AppError(409, "ALREADY_ENROLLED_COURSE", `Bạn đã đăng ký lớp ${targetClass.code} rồi.`);
        }

        // Resolve Practice Group if this class is split into practice groups
        let selectedGroup: (typeof targetClass.practiceGroups)[number] | null = null;
        if (targetClass.practiceGroups.length > 0) {
            if (practiceGroupId) {
                selectedGroup = targetClass.practiceGroups.find((g) => g.id === practiceGroupId) || null;
                if (!selectedGroup) {
                    throw new AppError(
                        400,
                        "INVALID_PRACTICE_GROUP",
                        "Nhóm thực hành không hợp lệ hoặc không thuộc lớp học phần này."
                    );
                }
            } else if (isOverride) {
                selectedGroup = [...targetClass.practiceGroups].sort(
                    (a, b) => a._count.students - b._count.students
                )[0];
            } else {
                throw new AppError(
                    400,
                    "PRACTICE_GROUP_REQUIRED",
                    `Lớp ${targetClass.code} có ${targetClass.practiceGroups.length} nhóm thực hành. Vui lòng chọn Nhóm thực hành khi đăng ký.`
                );
            }

            // Lock selected practice group to guard group capacity under concurrency
            await tx.$queryRaw`SELECT id FROM "ClassPracticeGroup" WHERE id = ${selectedGroup.id} FOR UPDATE`;
            const freshGroupCount = await tx.classStudent.count({
                where: { practiceGroupId: selectedGroup.id, registrationStatus: "ENROLLED" },
            });
            if (!isOverride && freshGroupCount >= selectedGroup.maxCapacity) {
                throw new AppError(
                    409,
                    "PRACTICE_GROUP_FULL",
                    `${selectedGroup.name} của lớp ${targetClass.code} đã đủ sĩ số (${freshGroupCount}/${selectedGroup.maxCapacity}).`
                );
            }
        } else if (practiceGroupId) {
            throw new AppError(
                400,
                "INVALID_PRACTICE_GROUP",
                `Lớp học phần ${targetClass.code} không chia nhóm thực hành.`
            );
        }

        let currentCredits = 0;

        if (!isOverride) {
            const activePeriod = await getActiveRegistrationPeriod(
                targetClass.academicYear,
                targetClass.semester
            );
            if (!activePeriod) {
                throw new AppError(
                    400,
                    "PERIOD_CLOSED",
                    `Không có đợt đăng ký học phần đang mở cho HK${targetClass.semester} (${targetClass.academicYear}).`
                );
            }

            const debt = await checkTuitionDebtBlock(
                studentId,
                targetClass.academicYear,
                targetClass.semester
            );
            if (debt.blocked) {
                throw new AppError(403, "TUITION_DEBT_BLOCKED", debt.reason!);
            }

            if (targetClass._count.students >= targetClass.maxCapacity) {
                throw new AppError(
                    409,
                    "CLASS_FULL",
                    `Lớp học phần ${targetClass.code} đã đủ sĩ số (${targetClass._count.students}/${targetClass.maxCapacity}).`
                );
            }

            const currentEnrolled = await tx.classStudent.findMany({
                where: {
                    studentId,
                    registrationStatus: "ENROLLED",
                    class: {
                        academicYear: targetClass.academicYear,
                        semester: targetClass.semester,
                    },
                },
                include: {
                    class: {
                        include: {
                            course: true,
                            schedules: { where: { status: { not: "SUSPENDED" } } },
                        },
                    },
                },
            });

            for (const enrolled of currentEnrolled) {
                if (enrolled.class.courseId === targetClass.courseId) {
                    throw new AppError(
                        409,
                        "ALREADY_ENROLLED_COURSE",
                        `Bạn đã đăng ký học phần ${targetClass.course.name} ở lớp ${enrolled.class.code}.`
                    );
                }
                currentCredits += enrolled.class.course.credits;
            }

            if (currentCredits + targetClass.course.credits > activePeriod.maxCredits) {
                throw new AppError(
                    400,
                    "MAX_CREDITS_EXCEEDED",
                    `Đăng ký môn này (${targetClass.course.credits} TC) sẽ vượt quá giới hạn tối đa ${activePeriod.maxCredits} tín chỉ/học kỳ.`
                );
            }

            const targetRelevantSchedules = targetClass.schedules.filter(
                (sc) => !sc.practiceGroupId || sc.practiceGroupId === selectedGroup?.id
            );

            for (const enrolled of currentEnrolled) {
                const enrolledRelevantSchedules = enrolled.class.schedules.filter(
                    (sc) => !sc.practiceGroupId || sc.practiceGroupId === enrolled.practiceGroupId
                );
                for (const existingSchedule of enrolledRelevantSchedules) {
                    for (const newSchedule of targetRelevantSchedules) {
                        if (
                            existingSchedule.date.getTime() === newSchedule.date.getTime() &&
                            existingSchedule.shift === newSchedule.shift
                        ) {
                            throw new AppError(
                                409,
                                "SCHEDULE_CONFLICT",
                                `Trùng lịch học với lớp ${enrolled.class.code} vào ngày ${existingSchedule.date.toISOString().split("T")[0]} (${existingSchedule.shift}).`
                            );
                        }
                    }
                }
            }
        } else {
            const currentEnrolled = await tx.classStudent.findMany({
                where: {
                    studentId,
                    registrationStatus: "ENROLLED",
                    class: {
                        academicYear: targetClass.academicYear,
                        semester: targetClass.semester,
                    },
                },
                include: { class: { include: { course: true } } },
            });
            currentCredits = currentEnrolled.reduce((s, e) => s + e.class.course.credits, 0);
        }

        const enrollment = await tx.classStudent.upsert({
            where: { classId_studentId: { classId, studentId } },
            update: {
                registrationStatus: "ENROLLED",
                practiceGroupId: selectedGroup?.id ?? null,
                isManualOverride: isOverride,
                enrolledAt: new Date(),
            },
            create: {
                classId,
                studentId,
                practiceGroupId: selectedGroup?.id ?? null,
                registrationStatus: "ENROLLED",
                isManualOverride: isOverride,
            },
        });

        return {
            classId,
            classCode: targetClass.code,
            practiceGroupId: selectedGroup?.id ?? null,
            practiceGroupCode: selectedGroup?.code ?? null,
            enrolledCount: targetClass._count.students + 1,
            currentEnrolledCredits: currentCredits + targetClass.course.credits,
            enrollment,
        };
    });

    await syncStudentTeamSafe(classId, studentId, "ADD");
    return resultData;
};

export const switchPracticeGroup = async (
    studentId: string,
    classId: string,
    targetPracticeGroupId: string
) => {
    return prisma.$transaction(async (tx) => {
        const enrollment = await tx.classStudent.findUnique({
            where: { classId_studentId: { classId, studentId } },
            include: { class: true },
        });
        if (!enrollment || enrollment.registrationStatus !== "ENROLLED") {
            throw new AppError(400, "NOT_ENROLLED", "Bạn chưa đăng ký lớp học phần này.");
        }

        const activePeriod = await getActiveRegistrationPeriod(
            enrollment.class.academicYear,
            enrollment.class.semester
        );
        if (!activePeriod) {
            throw new AppError(
                400,
                "PERIOD_CLOSED",
                "Đợt đăng ký học phần đã đóng, không thể đổi nhóm thực hành."
            );
        }

        const targetGroup = await tx.classPracticeGroup.findUnique({
            where: { id: targetPracticeGroupId },
            include: { schedules: { where: { status: { not: "SUSPENDED" } } } },
        });
        if (!targetGroup || targetGroup.classId !== classId) {
            throw new AppError(
                400,
                "INVALID_PRACTICE_GROUP",
                "Nhóm thực hành không hợp lệ hoặc không thuộc lớp học phần này."
            );
        }

        if (enrollment.practiceGroupId === targetGroup.id) {
            throw new AppError(409, "SAME_PRACTICE_GROUP", `Bạn đang ở ${targetGroup.name} rồi.`);
        }

        await tx.$queryRaw`SELECT id FROM "ClassPracticeGroup" WHERE id = ${targetGroup.id} FOR UPDATE`;
        const freshCount = await tx.classStudent.count({
            where: { practiceGroupId: targetGroup.id, registrationStatus: "ENROLLED" },
        });
        if (freshCount >= targetGroup.maxCapacity) {
            throw new AppError(
                409,
                "PRACTICE_GROUP_CONFLICT",
                `${targetGroup.name} đã đủ sĩ số (${freshCount}/${targetGroup.maxCapacity}).`
            );
        }

        const otherEnrollments = await tx.classStudent.findMany({
            where: {
                studentId,
                registrationStatus: "ENROLLED",
                class: {
                    academicYear: enrollment.class.academicYear,
                    semester: enrollment.class.semester,
                },
            },
            include: {
                class: {
                    include: { schedules: { where: { status: { not: "SUSPENDED" } } } },
                },
            },
        });

        const busySlots = new Map<string, string>();
        for (const enr of otherEnrollments) {
            for (const sc of enr.class.schedules) {
                if (enr.classId === classId && sc.practiceGroupId) continue;
                if (!sc.practiceGroupId || sc.practiceGroupId === enr.practiceGroupId) {
                    busySlots.set(`${sc.date.toISOString().split("T")[0]}|${sc.shift}`, enr.class.code);
                }
            }
        }

        const conflict = findFirstScheduleConflict(targetGroup.schedules, busySlots);
        if (conflict) {
            throw new AppError(409, "PRACTICE_GROUP_CONFLICT", conflict);
        }

        await tx.classStudent.update({
            where: { id: enrollment.id },
            data: { practiceGroupId: targetGroup.id },
        });

        return {
            classId,
            classCode: enrollment.class.code,
            practiceGroupId: targetGroup.id,
            practiceGroupCode: targetGroup.code,
            practiceGroupName: targetGroup.name,
            enrolledCount: freshCount + 1,
        };
    });
};

export const unenrollStudent = async (
    studentId: string,
    classId: string,
    isOverride: boolean = false
) => {
    const targetClass = await prisma.class.findUnique({
        where: { id: classId },
        include: { course: true },
    });
    if (!targetClass) {
        throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    }

    if (!isOverride) {
        const period = await getActiveRegistrationPeriod(
            targetClass.academicYear,
            targetClass.semester
        );
        if (!period) {
            throw new AppError(
                400,
                "PERIOD_CLOSED",
                "Đợt đăng ký học phần đã đóng, không thể hủy môn."
            );
        }
    }

    const enrollment = await prisma.classStudent.findUnique({
        where: { classId_studentId: { classId, studentId } },
    });

    if (!enrollment || enrollment.registrationStatus !== "ENROLLED") {
        throw new AppError(400, "NOT_ENROLLED", "Bạn chưa đăng ký lớp học phần này.");
    }

    await prisma.classStudent.update({
        where: { id: enrollment.id },
        data: { registrationStatus: "WITHDRAWN", withdrawnAt: new Date(), practiceGroupId: null },
    });

    // Notify first waitlisted student if any
    const firstWaitlisted = await prisma.classStudent.findFirst({
        where: { classId, registrationStatus: "WAITLISTED" },
        orderBy: [{ waitlistPosition: "asc" }, { enrolledAt: "asc" }],
        include: { student: true },
    });
    if (firstWaitlisted) {
        await prisma.unifiedNotification.create({
            data: {
                userId: firstWaitlisted.student.userId,
                source: "ACADEMIC",
                title: `Lớp ${targetClass.code} vừa có chỗ trống`,
                content: `Lớp ${targetClass.course.name} (${targetClass.code}) vừa mở trống 1 chỗ. Bạn đang ở hàng chờ vị trí #${firstWaitlisted.waitlistPosition ?? 1}.`,
                refId: classId,
            },
        });
    }

    const [enrolledCount, remainingEnrollments] = await Promise.all([
        prisma.classStudent.count({ where: { classId, registrationStatus: "ENROLLED" } }),
        prisma.classStudent.findMany({
            where: {
                studentId,
                registrationStatus: "ENROLLED",
                class: {
                    academicYear: targetClass.academicYear,
                    semester: targetClass.semester,
                },
            },
            include: { class: { include: { course: true } } },
        }),
    ]);

    const currentEnrolledCredits = remainingEnrollments.reduce(
        (sum, e) => sum + e.class.course.credits,
        0
    );

    await syncStudentTeamSafe(classId, studentId, "REMOVE");

    return {
        classId,
        classCode: targetClass.code,
        enrolledCount,
        currentEnrolledCredits,
    };
};

export const withdrawCourseOfficial = async (
    studentId: string,
    classId: string,
    enforceMinCredits: boolean = false
) => {
    const targetClass = await prisma.class.findUnique({
        where: { id: classId },
        include: { course: true },
    });
    if (!targetClass) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    const enrollment = await prisma.classStudent.findUnique({
        where: { classId_studentId: { classId, studentId } },
    });
    if (!enrollment || enrollment.registrationStatus !== "ENROLLED") {
        throw new AppError(400, "NOT_ENROLLED", "Bạn chưa đăng ký lớp học phần này.");
    }

    if (enforceMinCredits) {
        const period = await getActiveRegistrationPeriod(targetClass.academicYear, targetClass.semester);
        if (period) {
            const currentEnrolled = await prisma.classStudent.findMany({
                where: {
                    studentId,
                    registrationStatus: "ENROLLED",
                    class: { academicYear: targetClass.academicYear, semester: targetClass.semester },
                },
                include: { class: { include: { course: true } } },
            });
            const remaining = currentEnrolled
                .filter((e) => e.classId !== classId)
                .reduce((s, e) => s + e.class.course.credits, 0);
            if (remaining < period.minCredits) {
                throw new AppError(
                    409,
                    "REGISTRATION_MIN_CREDITS_VIOLATION",
                    `Rút môn này sẽ làm tổng tín chỉ (${remaining}) thấp hơn mức tối thiểu (${period.minCredits} TC).`
                );
            }
        }
    }

    await prisma.$transaction(async (tx) => {
        await tx.classStudent.update({
            where: { id: enrollment.id },
            data: {
                registrationStatus: "WITHDRAWN",
                withdrawnAt: new Date(),
                practiceGroupId: null,
            },
        });

        await tx.grade.upsert({
            where: { classId_studentId: { classId, studentId } },
            update: { letterGrade: "W", isPassed: false, gradeStatus: "PUBLISHED", publishedAt: new Date() },
            create: {
                classId,
                studentId,
                letterGrade: "W",
                isPassed: false,
                gradeStatus: "PUBLISHED",
                publishedAt: new Date(),
            },
        });

        return { classId, classCode: targetClass.code, status: "WITHDRAWN", letterGrade: "W" };
    });

    await syncStudentTeamSafe(classId, studentId, "REMOVE");
    return { classId, classCode: targetClass.code, status: "WITHDRAWN", letterGrade: "W" };
};

export const joinWaitlist = async (studentId: string, classId: string) => {
    const cls = await prisma.class.findUnique({
        where: { id: classId },
        include: {
            _count: { select: { students: { where: { registrationStatus: "ENROLLED" } } } },
        },
    });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    const existing = await prisma.classStudent.findUnique({
        where: { classId_studentId: { classId, studentId } },
    });
    if (existing?.registrationStatus === "ENROLLED") {
        throw new AppError(409, "ALREADY_ENROLLED_COURSE", "Bạn đã đăng ký lớp này rồi.");
    }
    if (existing?.registrationStatus === "WAITLISTED") {
        return existing;
    }

    const maxPos = await prisma.classStudent.aggregate({
        where: { classId, registrationStatus: "WAITLISTED" },
        _max: { waitlistPosition: true },
    });
    const position = (maxPos._max.waitlistPosition ?? 0) + 1;

    return prisma.classStudent.upsert({
        where: { classId_studentId: { classId, studentId } },
        update: { registrationStatus: "WAITLISTED", waitlistPosition: position },
        create: {
            classId,
            studentId,
            registrationStatus: "WAITLISTED",
            waitlistPosition: position,
        },
    });
};

export const leaveWaitlist = async (studentId: string, classId: string) => {
    const existing = await prisma.classStudent.findUnique({
        where: { classId_studentId: { classId, studentId } },
    });
    if (!existing || existing.registrationStatus !== "WAITLISTED") {
        throw new AppError(400, "NOT_IN_WAITLIST", "Bạn không nằm trong danh sách chờ của lớp này.");
    }
    await prisma.classStudent.delete({ where: { id: existing.id } });
    return { classId, removed: true };
};
