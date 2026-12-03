import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";
import { SAFE_USER_SELECT } from "../../utils/prisma-select.ts";

const computeTpClassification = (score: number) => {
    if (score >= 90) return "Xuất sắc";
    if (score >= 80) return "Tốt";
    if (score >= 65) return "Khá";
    if (score >= 50) return "Trung bình";
    if (score >= 35) return "Yếu";
    return "Kém";
};

export const gradeTrainingPoint = async (
    studentId: string,
    academicYear: string,
    semester: number,
    score: number,
    level: "SELF" | "CLASS" | "ADVISOR" | "FINAL" | "CTSV_FINAL",
    requester?: { userId?: string; role: string; studentId?: string; teacherId?: string },
    note?: string
) => {
    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: { homeroomClass: true },
    });
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên.");

    if (requester?.role === "STUDENT") {
        if (level === "SELF") {
            if (requester.studentId !== studentId) {
                throw new AppError(403, "FORBIDDEN", "Bạn chỉ được tự chấm điểm rèn luyện cho chính mình.");
            }
        } else if (level === "CLASS") {
            const me = requester.studentId
                ? await prisma.student.findUnique({ where: { id: requester.studentId }, select: { homeroomClassId: true } })
                : null;
            if (!me || !student.homeroomClassId || me.homeroomClassId !== student.homeroomClassId) {
                throw new AppError(403, "FORBIDDEN", "Bạn chỉ có thể chấm cấp lớp cho sinh viên cùng lớp sinh hoạt.");
            }
        } else {
            throw new AppError(403, "FORBIDDEN", "Sinh viên không có quyền chấm điểm rèn luyện ở cấp độ này.");
        }
    }

    if (level === "ADVISOR" && requester?.role !== "ADMIN") {
        if (student.homeroomClass?.advisorId !== requester?.teacherId) {
            throw new AppError(
                403,
                "ADVISOR_NOT_HOMEROOM_OWNER",
                "Bạn không phải cố vấn học tập của lớp sinh hoạt sinh viên này."
            );
        }
    }

    if ((level === "FINAL" || level === "CTSV_FINAL") && requester?.role !== "ADMIN") {
        throw new AppError(403, "FORBIDDEN", "Chỉ CTSV / Quản trị viên mới có quyền chốt điểm rèn luyện cuối kỳ.");
    }

    const updateData: any = {};

    switch (level) {
        case "SELF":
            updateData.selfScore = score;
            updateData.status = "CLASS_GRADING";
            break;
        case "CLASS":
            updateData.classScore = score;
            updateData.status = "ADVISOR_GRADING";
            break;
        case "ADVISOR":
            updateData.advisorScore = score;
            updateData.classification = computeTpClassification(score);
            updateData.status = "ADVISOR_APPROVED";
            break;
        case "FINAL":
        case "CTSV_FINAL":
            updateData.ctsvScore = score;
            updateData.ctsvNote = note ?? null;
            updateData.ctsvFinalizedById = requester?.userId ?? null;
            updateData.ctsvFinalizedAt = new Date();
            updateData.finalScore = score;
            updateData.classification = computeTpClassification(score);
            updateData.status = "APPROVED";
            break;
    }

    const point = await prisma.trainingPoint.upsert({
        where: { studentId_academicYear_semester: { studentId, academicYear, semester } },
        update: updateData,
        create: {
            studentId,
            academicYear,
            semester,
            ...updateData,
        },
    });

    if (level === "FINAL" || level === "CTSV_FINAL") {
        await prisma.unifiedNotification.create({
            data: {
                userId: student.userId,
                source: "AFFAIRS",
                title: `Đã chốt điểm rèn luyện HK${semester} (${academicYear})`,
                content: `Điểm rèn luyện chính thức: ${score} (${point.classification}).`,
                linkTab: "affairs",
                refId: point.id,
            },
        });
    }

    return point;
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

export const createStudentRequest = async (data: {
    studentId: string;
    requestType: any;
    note?: string;
    scheduleId?: string;
}) => {
    if (data.requestType === "TRANSCRIPT") {
        const openInvoices = await prisma.invoice.findMany({
            where: {
                studentId: data.studentId,
                status: { in: ["UNPAID", "PARTIAL"] },
            },
            select: { id: true, totalAmount: true, paidAmount: true },
        });
        const debt = openInvoices.reduce((acc, inv) => acc + Math.max(0, inv.totalAmount - inv.paidAmount), 0);
        if (debt > 0) {
            throw new AppError(
                400,
                "TUITION_DEBT_BLOCKED",
                `Sinh viên còn công nợ học phí (${debt.toLocaleString("vi-VN")} VNĐ) chưa hoàn tất, không thể yêu cầu cấp bảng điểm.`,
                { remainingDebt: debt }
            );
        }
    }

    if (data.scheduleId) {
        const schedule = await prisma.schedule.findUnique({ where: { id: data.scheduleId } });
        if (!schedule) {
            throw new AppError(404, "SCHEDULE_NOT_FOUND", "Không tìm thấy buổi học đính kèm đơn xin nghỉ.");
        }
    }

    return prisma.studentRequest.create({
        data: {
            studentId: data.studentId,
            requestType: data.requestType,
            note: data.note,
            scheduleId: data.scheduleId ?? null,
            status: "PENDING",
        },
        include: {
            student: {
                include: {
                    user: { select: SAFE_USER_SELECT },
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
            student: { include: { user: { select: SAFE_USER_SELECT } } },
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
                    user: { select: SAFE_USER_SELECT },
                    homeroomClass: { select: { id: true, code: true, name: true } },
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });
};

export const updateStudentRequest = async (
    requestId: string,
    data: { status: any; feedback?: string; resultAttachmentUrl?: string; syncStudentStatus?: boolean },
    user?: { role: string; teacherId?: string }
) => {
    const request = await prisma.studentRequest.findUnique({
        where: { id: requestId },
        include: { student: { include: { homeroomClass: true } } },
    });
    if (!request) throw new AppError(404, "REQUEST_NOT_FOUND", "Không tìm thấy đơn yêu cầu.");

    if (user?.role === "TEACHER" && request.student.homeroomClass?.advisorId !== user.teacherId) {
        throw new AppError(403, "ADVISOR_NOT_HOMEROOM_OWNER", "Bạn chỉ có quyền xử lý đơn của sinh viên lớp chủ nhiệm.");
    }

    return prisma.$transaction(async (tx) => {
        const updated = await tx.studentRequest.update({
            where: { id: requestId },
            data: {
                status: data.status,
                ...(data.feedback !== undefined ? { feedback: data.feedback } : {}),
                ...(data.resultAttachmentUrl !== undefined ? { resultAttachmentUrl: data.resultAttachmentUrl } : {}),
            },
            include: {
                student: { include: { user: { select: SAFE_USER_SELECT } } },
            },
        });

        if (data.status === "APPROVED") {
            if (
                (request.requestType === "RESERVATION" || request.requestType === "LEAVE_OF_ABSENCE") &&
                data.syncStudentStatus !== false
            ) {
                await tx.student.update({
                    where: { id: request.studentId },
                    data: { status: "SUSPENDED" },
                });
            }

            if (request.requestType === "CLASS_LEAVE" && request.scheduleId) {
                await tx.attendance.upsert({
                    where: {
                        scheduleId_studentId: {
                            scheduleId: request.scheduleId,
                            studentId: request.studentId,
                        },
                    },
                    update: {
                        status: "EXCUSED",
                        notes: data.feedback || "Nghỉ học có phép (đơn được CTSV duyệt)",
                    },
                    create: {
                        scheduleId: request.scheduleId,
                        studentId: request.studentId,
                        status: "EXCUSED",
                        notes: data.feedback || "Nghỉ học có phép (đơn được CTSV duyệt)",
                    },
                });
            }
        }

        await tx.unifiedNotification.create({
            data: {
                userId: request.student.userId,
                source: "AFFAIRS",
                title: `Cập nhật đơn ${request.requestType}: ${data.status}`,
                content: data.feedback || `Trạng thái đơn của bạn đã chuyển sang ${data.status}.`,
                linkTab: "affairs",
                refId: updated.id,
            },
        });

        return updated;
    });
};
