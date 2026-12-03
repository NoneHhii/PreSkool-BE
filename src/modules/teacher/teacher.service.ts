import prisma from "../../config/prisma";
import { AttendanceStatus } from "@prisma/client";
import { AppError } from "../../utils/errors.ts";
import { SAFE_USER_SELECT } from "../../utils/prisma-select.ts";

export const getMySchedule = async (
    teacherId: string,
    startDate?: string,
    endDate?: string,
    includeTentative: boolean = false
) => {
    const approvalFilter = includeTentative ? {} : { assignmentStatus: "APPROVED" as const };

    const where: any = {
        OR: [
            { class: { teacherId, ...approvalFilter } },
            { practiceGroup: { teacherId }, class: approvalFilter },
        ],
    };

    if (startDate && endDate) {
        where.date = {
            gte: new Date(startDate),
            lte: new Date(endDate)
        };
    }

    const schedules = await prisma.schedule.findMany({
        where,
        include: {
            practiceGroup: true,
            class: { include: { course: true, department: true } },
        },
        orderBy: { date: 'asc' }
    });

    return schedules.map((s) => ({
        ...s,
        sessionType: s.sessionType || (s.practiceGroupId ? "PRACTICE" : "THEORY"),
        isOfficial: s.class.assignmentStatus === "APPROVED",
        scheduleLabel: s.class.assignmentStatus === "APPROVED" ? "Chính thức" : "Dự kiến",
    }));
};

export const getAssignedClasses = async (teacherId: string) => {
    return prisma.class.findMany({
        where: { teacherId },
        include: { course: true, _count: { select: { students: true } } }
    });
};

export const getClassRoster = async (classId: string) => {
    return prisma.classStudent.findMany({
        where: { classId, registrationStatus: "ENROLLED" },
        include: { student: { include: { user: { select: SAFE_USER_SELECT }, homeroomClass: true } } }
    });
};

export const createRescheduleRequest = async (teacherId: string, data: any) => {
    const schedule = await prisma.schedule.findUnique({
        where: { id: data.scheduleId },
        include: {
            practiceGroup: { select: { id: true, teacherId: true } },
            class: true,
        },
    });
    if (!schedule) {
        throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học cần dời lịch.");
    }
    if (schedule.class.teacherId !== teacherId && schedule.practiceGroup?.teacherId !== teacherId) {
        throw new AppError(403, "NOT_CLASS_TEACHER", "Bạn không phải giảng viên phụ trách buổi học này.");
    }

    const targetDate = data.newDate ? new Date(data.newDate) : schedule.date;
    if (Number.isNaN(targetDate.getTime())) {
        throw new AppError(400, "INVALID_DATE", "Ngày dời lịch không hợp lệ.");
    }
    const targetShift = data.newShift ?? schedule.shift;
    const targetRoom = data.newRoom ?? schedule.room;

    // Preliminary conflict check on target date/shift for room or teacher
    if (data.newDate || data.newShift || data.newRoom) {
        const dayStart = new Date(targetDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(targetDate);
        dayEnd.setHours(23, 59, 59, 999);

        const conflicts = await prisma.schedule.findMany({
            where: {
                id: { not: schedule.id },
                status: "ACTIVE",
                date: { gte: dayStart, lte: dayEnd },
                shift: targetShift,
                OR: [
                    ...(targetRoom ? [{ room: targetRoom }] : []),
                    { class: { teacherId } },
                    { practiceGroup: { teacherId } },
                ],
            },
            include: {
                class: { select: { code: true } },
            },
        });

        const realConflicts = conflicts.filter((c) => {
            if (targetRoom && c.room && c.room.toLowerCase() === targetRoom.toLowerCase()) return true;
            return true;
        });

        if (realConflicts.length > 0) {
            const first = realConflicts[0];
            throw new AppError(
                409,
                "RESCHEDULE_CONFLICT",
                `Lịch đề xuất trùng phòng hoặc trùng giảng viên vào ca ${targetShift} với lớp ${first.class.code}.`,
                {
                    conflictingScheduleId: first.id,
                    conflictingClassCode: first.class.code,
                    targetDate: targetDate.toISOString(),
                    targetShift,
                    targetRoom,
                }
            );
        }
    }

    return prisma.rescheduleRequest.create({
        data: {
            teacherId,
            scheduleId: data.scheduleId,
            newDate: data.newDate ? targetDate : null,
            newShift: data.newShift,
            newRoom: data.newRoom,
            reason: data.reason,
            status: "PENDING",
        },
        include: {
            schedule: {
                include: { class: { select: { id: true, code: true, course: { select: { name: true } } } } },
            },
        },
    });
};

export const getMyRescheduleRequests = async (teacherId: string) => {
    return prisma.rescheduleRequest.findMany({
        where: { teacherId },
        include: {
            schedule: {
                include: { class: { include: { course: true } } },
            },
        },
        orderBy: { createdAt: "desc" },
    });
};

export const rollCall = async (scheduleId: string, attendances: { studentId: string, status: AttendanceStatus, notes?: string }[], teacherId?: string) => {
    const schedule = await prisma.schedule.findUnique({
        where: { id: scheduleId },
        include: {
            practiceGroup: { select: { teacherId: true } },
            class: {
                include: {
                    students: { where: { registrationStatus: "ENROLLED" }, select: { studentId: true, practiceGroupId: true } }
                }
            }
        }
    });
    if (!schedule) throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học.");
    if (schedule.attendanceLocked) throw new AppError(423, "ATTENDANCE_LOCKED", "Buổi học này đã bị khóa điểm danh.");
    if (schedule.status === "SUSPENDED") throw new AppError(400, "SCHEDULE_SUSPENDED", "Buổi học đang tạm ngưng, không thể điểm danh.");
    if (schedule.class.assignmentStatus !== "APPROVED") throw new AppError(400, "CLASS_NOT_APPROVED", "Lớp học phần chưa được Khoa duyệt chính thức.");
    if (
        teacherId &&
        schedule.class.teacherId !== teacherId &&
        schedule.practiceGroup?.teacherId !== teacherId
    ) {
        throw new AppError(403, "NOT_CLASS_TEACHER", "Bạn không phải giảng viên phụ trách buổi học này.");
    }

    const eligibleStudents = schedule.practiceGroupId
        ? schedule.class.students.filter((s) => s.practiceGroupId === schedule.practiceGroupId)
        : schedule.class.students;
    const enrolledSet = new Set(eligibleStudents.map((s) => s.studentId));
    for (const att of attendances) {
        if (!enrolledSet.has(att.studentId)) {
            throw new AppError(400, "STUDENT_NOT_IN_ROSTER", `Sinh viên ${att.studentId} không thuộc danh sách buổi học/nhóm thực hành này.`);
        }
    }

    return prisma.$transaction(async (tx) => {
        const results = [];
        for (const att of attendances) {
            const recorded = await tx.attendance.upsert({
                where: { scheduleId_studentId: { scheduleId, studentId: att.studentId } },
                update: { status: att.status, notes: att.notes },
                create: {
                    scheduleId,
                    studentId: att.studentId,
                    status: att.status,
                    notes: att.notes
                }
            });
            results.push(recorded);
        }
        return results;
    });
};

export const saveTeachingLog = async (scheduleId: string, content: string, remarks?: string) => {
    return prisma.teachingLog.upsert({
        where: { scheduleId },
        update: { content, remarks },
        create: { scheduleId, content, remarks }
    });
};

export const getStudentAbsenceStats = async (classId: string) => {
    // Total schedules in this class
    const totalSchedules = await prisma.schedule.count({ where: { classId } });
    if (totalSchedules === 0) return [];

    // Get all absent attendances
    const absences = await prisma.attendance.groupBy({
        by: ['studentId'],
        where: { schedule: { classId }, status: { in: ["ABSENT", "EXCUSED"] } },
        _count: { status: true }
    });

    return absences.map(abs => {
        const percentage = (abs._count.status / totalSchedules) * 100;
        return {
            studentId: abs.studentId,
            totalAbsences: abs._count.status,
            percentage,
            isBanned: percentage >= 20 // Cấm thi nếu vắng >= 20%
        };
    });
};
