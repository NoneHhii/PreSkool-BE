import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";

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
            course: true,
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
        orderBy: { code: "asc" },
    });

    let currentEnrolledCredits = 0;
    const enrolledClassIds = new Set<string>();
    const enrolledCourseIds = new Set<string>();
    const busySlots = new Map<string, string>(); // "YYYY-MM-DD|shift" -> class.code
    let debtStatus = { blocked: false, reason: null as string | null };

    if (user.role === "STUDENT" && user.studentId) {
        debtStatus = await checkTuitionDebtBlock(user.studentId, targetAcademicYear, targetSemester);

        const myEnrollments = await prisma.classStudent.findMany({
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
        });

        for (const enr of myEnrollments) {
            enrolledClassIds.add(enr.classId);
            enrolledCourseIds.add(enr.class.courseId);
            currentEnrolledCredits += enr.class.course.credits;
            for (const sc of enr.class.schedules) {
                busySlots.set(`${sc.date.toISOString().split("T")[0]}|${sc.shift}`, enr.class.code);
            }
        }
    }

    const periodIsOpen = activePeriod ? computePeriodStatus(activePeriod) === "OPEN" : false;
    const dayNames = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

    const formattedClasses = classes.map((cls) => {
        const enrolledCount = cls._count.students;
        const isEnrolled = enrolledClassIds.has(cls.id);

        // Deduplicate recurring weekly patterns (dayOfWeek + shift + room + type)
        const patternMap = new Map<string, { dayOfWeek: number; shift: string; room: string; type: string }>();
        for (const sc of cls.schedules) {
            const dow = sc.date.getDay();
            const key = `${dow}|${sc.shift}|${sc.room}|${sc.type}`;
            if (!patternMap.has(key)) {
                patternMap.set(key, {
                    dayOfWeek: dow,
                    shift: sc.shift,
                    room: sc.room,
                    type: sc.type,
                });
            }
        }
        const schedulePatterns = Array.from(patternMap.values());
        const scheduleSummary =
            schedulePatterns.length > 0
                ? schedulePatterns
                      .map((p) => `${dayNames[p.dayOfWeek]} (${p.shift}) - Phòng ${p.room}`)
                      .join("; ")
                : "Chưa xếp lịch";

        let canEnroll = true;
        let disabledReason: string | null = null;

        if (!isEnrolled && user.role === "STUDENT") {
            if (!periodIsOpen) {
                canEnroll = false;
                disabledReason = "Chưa mở hoặc đã đóng đợt đăng ký học phần.";
            } else if (debtStatus.blocked) {
                canEnroll = false;
                disabledReason = debtStatus.reason;
            } else if (enrolledCourseIds.has(cls.courseId)) {
                canEnroll = false;
                disabledReason = `Bạn đã đăng ký một lớp khác của môn ${cls.course.name} trong kỳ này.`;
            } else if (enrolledCount >= cls.maxCapacity) {
                canEnroll = false;
                disabledReason = `Lớp học phần ${cls.code} đã đủ sĩ số (${enrolledCount}/${cls.maxCapacity}).`;
            } else if (activePeriod && currentEnrolledCredits + cls.course.credits > activePeriod.maxCredits) {
                canEnroll = false;
                disabledReason = `Vượt quá số tín chỉ tối đa (${activePeriod.maxCredits} tín chỉ).`;
            } else {
                for (const sc of cls.schedules) {
                    const slotKey = `${sc.date.toISOString().split("T")[0]}|${sc.shift}`;
                    const conflictCode = busySlots.get(slotKey);
                    if (conflictCode) {
                        canEnroll = false;
                        disabledReason = `Trùng lịch học với lớp ${conflictCode} (${sc.date.toISOString().split("T")[0]} - ${sc.shift}).`;
                        break;
                    }
                }
            }
        }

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
            },
            teacher: cls.teacher
                ? {
                      id: cls.teacher.id,
                      fullName: cls.teacher.user.profile?.fullName || cls.teacher.teacherCode,
                  }
                : null,
            enrolledCount,
            maxCapacity: cls.maxCapacity,
            isEnrolled,
            scheduleSummary,
            schedules: schedulePatterns,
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
    });
    const classMap = new Map(classes.map((c) => [c.id, c]));

    let enrolledCount = 0;
    const skippedDetails: { studentCode: string; classCode: string; reason: string }[] = [];

    await prisma.$transaction(async (tx) => {
        for (const classId of classIds) {
            const cls = classMap.get(classId);
            if (!cls) continue;

            for (const student of students) {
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

                await tx.classStudent.upsert({
                    where: { classId_studentId: { classId, studentId: student.id } },
                    update: {
                        registrationStatus: "ENROLLED",
                        isManualOverride: true,
                    },
                    create: {
                        classId,
                        studentId: student.id,
                        registrationStatus: "ENROLLED",
                        isManualOverride: true,
                    },
                });
                enrolledCount++;
            }
        }
    });

    return {
        enrolledCount,
        skippedCount: skippedDetails.length,
        skippedDetails,
    };
};

export const enrollStudent = async (
    studentId: string,
    classId: string,
    isOverride: boolean = false
) => {
    return prisma.$transaction(async (tx) => {
        // Lock class row to prevent concurrent over-enrollment race condition
        await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;

        const targetClass = await tx.class.findUnique({
            where: { id: classId },
            include: {
                course: true,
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

            for (const enrolled of currentEnrolled) {
                for (const existingSchedule of enrolled.class.schedules) {
                    for (const newSchedule of targetClass.schedules) {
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
                isManualOverride: isOverride,
                enrolledAt: new Date(),
            },
            create: {
                classId,
                studentId,
                registrationStatus: "ENROLLED",
                isManualOverride: isOverride,
            },
        });

        return {
            classId,
            classCode: targetClass.code,
            enrolledCount: targetClass._count.students + 1,
            currentEnrolledCredits: currentCredits + targetClass.course.credits,
            enrollment,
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
        data: { registrationStatus: "WITHDRAWN" },
    });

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

    return {
        classId,
        classCode: targetClass.code,
        enrolledCount,
        currentEnrolledCredits,
    };
};
