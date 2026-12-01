import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";

export const gradeTrainingPoint = async (
    studentId: string,
    academicYear: string,
    semester: number,
    score: number,
    level: "SELF" | "CLASS" | "ADVISOR" | "FINAL",
    requester?: { role: string; studentId?: string; teacherId?: string }
) => {
    if (requester?.role === "STUDENT") {
        if (requester.studentId !== studentId) {
            throw new AppError(403, "FORBIDDEN", "Bạn chỉ được chấm điểm rèn luyện cho chính mình.");
        }
        if (level !== "SELF") {
            throw new AppError(403, "FORBIDDEN", "Sinh viên chỉ được phép gửi điểm tự chấm (SELF).");
        }
    }

    const student = await prisma.student.findUnique({ where: { id: studentId } });
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên.");

    let updateData: any = {};
    let status = "";

    switch (level) {
        case "SELF":
            updateData.selfScore = score;
            status = "CLASS_GRADING";
            break;
        case "CLASS":
            updateData.classScore = score;
            status = "ADVISOR_GRADING";
            break;
        case "ADVISOR":
            updateData.advisorScore = score;
            status = "APPROVED";
            updateData.finalScore = score;
            break;
        case "FINAL":
            updateData.finalScore = score;
            status = "APPROVED";
            break;
    }

    if (updateData.finalScore !== undefined) {
        if (updateData.finalScore >= 90) updateData.classification = "Xuất sắc";
        else if (updateData.finalScore >= 80) updateData.classification = "Tốt";
        else if (updateData.finalScore >= 65) updateData.classification = "Khá";
        else if (updateData.finalScore >= 50) updateData.classification = "Trung bình";
        else if (updateData.finalScore >= 35) updateData.classification = "Yếu";
        else updateData.classification = "Kém";
    }

    updateData.status = status;

    return prisma.trainingPoint.upsert({
        where: { studentId_academicYear_semester: { studentId, academicYear, semester } },
        update: updateData,
        create: {
            studentId,
            academicYear,
            semester,
            ...updateData,
        },
    });
};

export const getTrainingPoints = async (
    studentId: string,
    requester?: { role: string; studentId?: string; teacherId?: string }
) => {
    if (requester?.role === "STUDENT" && requester.studentId !== studentId) {
        throw new AppError(403, "FORBIDDEN", "Bạn chỉ có thể xem điểm rèn luyện của chính mình.");
    }
    return prisma.trainingPoint.findMany({
        where: { studentId },
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }],
    });
};

export const createStudentRequest = async (data: { studentId: string; requestType: any; note?: string }) => {
    return prisma.studentRequest.create({
        data: {
            ...data,
            status: "PENDING",
        },
        include: {
            student: {
                include: {
                    user: { include: { profile: true } },
                    homeroomClass: { select: { id: true, code: true, name: true } },
                },
            },
        },
    });
};

export const getStudentRequests = async (studentId: string) => {
    return prisma.studentRequest.findMany({
        where: { studentId },
        include: {
            student: { include: { user: { include: { profile: true } } } },
        },
        orderBy: { createdAt: "desc" },
    });
};

export const getAllStudentRequests = async (
    user: { role: string; studentId?: string; teacherId?: string },
    status?: any
) => {
    const where: any = status ? { status } : {};

    if (user.role === "STUDENT") {
        if (!user.studentId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ sinh viên.");
        where.studentId = user.studentId;
    } else if (user.role === "TEACHER") {
        if (!user.teacherId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ giảng viên.");
        where.student = {
            homeroomClass: { advisorId: user.teacherId },
        };
    }

    return prisma.studentRequest.findMany({
        where,
        include: {
            student: {
                include: {
                    user: { include: { profile: true } },
                    homeroomClass: { select: { id: true, code: true, name: true } },
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });
};

export const updateStudentRequest = async (
    requestId: string,
    data: { status: any; resultAttachmentUrl?: string },
    user?: { role: string; teacherId?: string }
) => {
    const request = await prisma.studentRequest.findUnique({
        where: { id: requestId },
        include: { student: { include: { homeroomClass: true } } },
    });
    if (!request) throw new AppError(404, "REQUEST_NOT_FOUND", "Không tìm thấy đơn yêu cầu.");

    if (user?.role === "TEACHER" && request.student.homeroomClass?.advisorId !== user.teacherId) {
        throw new AppError(403, "FORBIDDEN", "Bạn chỉ có quyền xử lý đơn của sinh viên lớp chủ nhiệm.");
    }

    return prisma.studentRequest.update({
        where: { id: requestId },
        data,
        include: {
            student: { include: { user: { include: { profile: true } } } },
        },
    });
};
