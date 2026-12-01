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

export const reviewTrainingPoint = async (
    advisorId: string,
    trainingPointId: string,
    advisorScore: number,
    role?: string
) => {
    const point = await prisma.trainingPoint.findUnique({
        where: { id: trainingPointId },
        include: { student: { include: { homeroomClass: true } } },
    });

    if (!point) throw new AppError(404, "TRAINING_POINT_NOT_FOUND", "Không tìm thấy phiếu điểm rèn luyện.");
    if (role !== "ADMIN" && point.student.homeroomClass?.advisorId !== advisorId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không có quyền duyệt điểm rèn luyện cho sinh viên này.");
    }

    let classification = "Kém";
    if (advisorScore >= 90) classification = "Xuất sắc";
    else if (advisorScore >= 80) classification = "Tốt";
    else if (advisorScore >= 65) classification = "Khá";
    else if (advisorScore >= 50) classification = "Trung bình";
    else if (advisorScore >= 35) classification = "Yếu";

    return prisma.trainingPoint.update({
        where: { id: trainingPointId },
        data: {
            advisorScore,
            finalScore: advisorScore,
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
        throw new AppError(403, "FORBIDDEN", "Bạn không có quyền duyệt đơn yêu cầu này.");
    }

    return prisma.studentRequest.update({
        where: { id: requestId },
        data: {
            status,
            note: note || request.note,
        },
    });
};
