import prisma from "../../config/prisma.ts";
import { RequestStatus } from "@prisma/client";
import { AppError } from "../../utils/errors.ts";

export const getAdvisedClasses = async (advisorId?: string, role?: string) => {
    return prisma.homeroomClass.findMany({
        where: role === "ADMIN" ? undefined : { advisorId },
        include: {
            major: true,
            advisor: { include: { user: { include: { profile: true } } } },
            _count: { select: { students: true } },
        },
        orderBy: { code: "asc" },
    });
};

export const getHomeroomStudentsStats = async (
    homeroomClassId: string,
    advisorId?: string,
    role?: string
) => {
    const homeroom = await prisma.homeroomClass.findUnique({ where: { id: homeroomClassId } });
    if (!homeroom) {
        throw new AppError(404, "HOMEROOM_NOT_FOUND", "Không tìm thấy lớp hành chính.");
    }
    if (role !== "ADMIN" && homeroom.advisorId !== advisorId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không phải cố vấn học tập của lớp này.");
    }

    const students = await prisma.student.findMany({
        where: { homeroomClassId },
        include: {
            user: { include: { profile: true } },
            grades: {
                where: { totalScore: { not: null } },
                include: { class: { include: { course: true } } },
            },
            trainingPoints: {
                orderBy: [{ academicYear: "desc" }, { semester: "desc" }],
                take: 1,
            },
        },
        orderBy: { studentCode: "asc" },
    });

    return students.map((student) => {
        let weightedGpa4 = 0;
        let totalCredits = 0;
        let accumulatedCredits = 0;

        for (const grade of student.grades) {
            const credits = grade.class.course.credits;
            if (grade.gpa4 !== null && grade.gpa4 !== undefined) {
                weightedGpa4 += grade.gpa4 * credits;
                totalCredits += credits;
            }
            if (grade.isPassed) {
                accumulatedCredits += credits;
            }
        }

        const gpa = totalCredits > 0 ? Math.round((weightedGpa4 / totalCredits) * 100) / 100 : 0;
        let academicStatus = "ACTIVE";
        if (totalCredits > 0) {
            if (gpa < 1.0) academicStatus = "WARNING_LEVEL_2";
            else if (gpa < 2.0) academicStatus = "WARNING_LEVEL_1";
        }

        const latestTp = student.trainingPoints[0] || null;

        return {
            studentId: student.id,
            studentCode: student.studentCode,
            fullName: student.user.profile?.fullName || student.studentCode,
            gpa,
            accumulatedCredits,
            totalCredits,
            academicStatus,
            needsWarning: academicStatus !== "ACTIVE",
            selfTrainingPoint: latestTp?.selfScore ?? null,
            advisorReviewed: latestTp ? latestTp.advisorScore !== null : false,
            approvedPoint: latestTp?.finalScore ?? null,
            latestTrainingPointId: latestTp?.id ?? null,
        };
    });
};

const computeTpClassification = (score: number) => {
    if (score >= 90) return "Xuất sắc";
    if (score >= 80) return "Tốt";
    if (score >= 65) return "Khá";
    if (score >= 50) return "Trung bình";
    if (score >= 35) return "Yếu";
    return "Kém";
};

export const reviewTrainingPoint = async (
    advisorId: string,
    payload: {
        trainingPointId?: string;
        studentId?: string;
        academicYear?: string;
        semester?: number;
        advisorScore: number;
    },
    role?: string
) => {
    let student: any = null;
    let existingPoint: any = null;

    if (payload.trainingPointId) {
        existingPoint = await prisma.trainingPoint.findUnique({
            where: { id: payload.trainingPointId },
            include: { student: { include: { homeroomClass: true } } },
        });
        if (!existingPoint) {
            throw new AppError(404, "TRAINING_POINT_NOT_FOUND", "Không tìm thấy phiếu điểm rèn luyện.");
        }
        student = existingPoint.student;
    } else if (payload.studentId && payload.academicYear && payload.semester !== undefined) {
        student = await prisma.student.findUnique({
            where: { id: payload.studentId },
            include: { homeroomClass: true },
        });
        if (!student) {
            throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên.");
        }
        existingPoint = await prisma.trainingPoint.findUnique({
            where: {
                studentId_academicYear_semester: {
                    studentId: payload.studentId,
                    academicYear: payload.academicYear,
                    semester: payload.semester,
                },
            },
        });
    } else {
        throw new AppError(400, "VALIDATION_ERROR", "Thiếu thông tin phiếu điểm rèn luyện cần duyệt.");
    }

    if (role !== "ADMIN" && student.homeroomClass?.advisorId !== advisorId) {
        throw new AppError(
            403,
            "ADVISOR_NOT_HOMEROOM_OWNER",
            "Bạn không phải giảng viên cố vấn lớp sinh hoạt của sinh viên này."
        );
    }

    const classification = computeTpClassification(payload.advisorScore);

    if (existingPoint) {
        return prisma.trainingPoint.update({
            where: { id: existingPoint.id },
            data: {
                advisorScore: payload.advisorScore,
                classification,
                status: existingPoint.status === "APPROVED" ? "APPROVED" : "ADVISOR_APPROVED",
            },
        });
    }

    return prisma.trainingPoint.create({
        data: {
            studentId: payload.studentId!,
            academicYear: payload.academicYear!,
            semester: payload.semester!,
            advisorScore: payload.advisorScore,
            classification,
            status: "ADVISOR_APPROVED",
        },
    });
};

export const reviewStudentRequest = async (
    advisorId: string,
    requestId: string,
    status: RequestStatus,
    note?: string,
    role?: string
) => {
    const request = await prisma.studentRequest.findUnique({
        where: { id: requestId },
        include: { student: { include: { homeroomClass: true } } },
    });

    if (!request) throw new AppError(404, "REQUEST_NOT_FOUND", "Không tìm thấy đơn yêu cầu.");
    if (role !== "ADMIN" && request.student.homeroomClass?.advisorId !== advisorId) {
        throw new AppError(
            403,
            "ADVISOR_NOT_HOMEROOM_OWNER",
            "Bạn không phải giảng viên cố vấn lớp sinh hoạt của sinh viên này."
        );
    }

    const nextStatus: RequestStatus = status === "APPROVED" ? "PROCESSING" : "REJECTED";

    return prisma.$transaction(async (tx) => {
        const updated = await tx.studentRequest.update({
            where: { id: requestId },
            data: {
                advisorApproved: status === "APPROVED",
                advisorFeedback: note ?? request.advisorFeedback,
                advisorId: advisorId || null,
                advisorReviewedAt: new Date(),
                status: nextStatus,
                feedback: note ?? request.feedback,
            },
        });

        await tx.unifiedNotification.create({
            data: {
                userId: request.student.userId,
                source: "AFFAIRS",
                title: status === "APPROVED" ? "Cố vấn học tập đã xác nhận đơn" : "Cố vấn học tập từ chối đơn",
                content: note || (status === "APPROVED" ? "Đơn của bạn đã được chuyển lên CTSV xử lý." : "Đơn chưa đủ điều kiện xác nhận."),
                linkTab: "affairs",
                refId: updated.id,
            },
        });

        return updated;
    });
};
