import { z } from "zod";

export const createExamSchema = z.object({
    classId: z.string().uuid(),
    examDate: z.string().datetime(),
    examType: z.enum(["MULTIPLE_CHOICE", "ESSAY", "ORAL", "PROJECT"]),
    durationMinutes: z.number().int().min(15).default(90),
    shift: z.string().optional(),
    room: z.string().optional(),
    proctorIds: z.array(z.string().uuid()).optional(),
});

export const updateExamSchema = createExamSchema.omit({ classId: true }).partial();

export const assignRoomsSchema = z.object({
    rooms: z.array(z.object({
        roomName: z.string().min(1),
        capacity: z.number().int().positive(),
    })).min(1),
});

export const updateClassWeightsSchema = z.object({
    processWeight: z.number().min(0).max(100),
    midtermWeight: z.number().min(0).max(100),
    finalWeight: z.number().min(0).max(100),
});

export const batchEnterGradeSchema = z.object({
    records: z.array(z.object({
        studentId: z.string().uuid(),
        processScore: z.number().min(0).max(10).optional(),
        midtermScore: z.number().min(0).max(10).optional(),
        finalScore: z.number().min(0).max(10).optional(),
    })).min(1),
});

export const unlockGradesSchema = z.object({
    reason: z.string().optional(),
});

export const teacherReviewRescoreSchema = z.object({
    teacherReviewScore: z.number().min(0).max(10),
    teacherReviewNote: z.string().min(3),
});

export const updateGradeSchema = z.object({
    processScore: z.number().min(0).max(10).optional(),
    midtermScore: z.number().min(0).max(10).optional(),
    finalScore: z.number().min(0).max(10).optional(),
});

export const adminUpdateGradeSchema = z.object({
    processScore: z.number().min(0).max(10).optional(),
    midtermScore: z.number().min(0).max(10).optional(),
    finalScore: z.number().min(0).max(10).optional(),
    reason: z.string().min(5, "Vui lòng nhập lý do sửa điểm (tối thiểu 5 ký tự)"),
});

export const createQuestionSchema = z.object({
    courseId: z.string().uuid(),
    title: z.string().min(1),
    type: z.enum(["MULTIPLE_CHOICE", "ESSAY", "ORAL", "PROJECT"]),
    difficulty: z.enum(["EASY", "MEDIUM", "HARD"]),
    content: z.string().min(1),
    options: z.any().optional(),
    answer: z.string().min(1),
});

export const submitRescoreRequestSchema = z.object({
    gradeId: z.string().uuid(),
    reason: z.string().min(10, "Lý do phúc khảo phải có ít nhất 10 ký tự"),
});

export const resolveRescoreRequestSchema = z.object({
    status: z.enum(["APPROVED", "REJECTED"]),
    newScore: z.number().min(0).max(10).optional(),
    resolutionNote: z.string().min(3, "Vui lòng nhập ghi chú kết quả xử lý"),
});
