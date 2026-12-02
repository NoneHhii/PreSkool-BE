import { z } from "zod";

export const reviewTrainingPointSchema = z.object({
    trainingPointId: z.string().uuid().optional(),
    studentId: z.string().uuid().optional(),
    academicYear: z.string().optional(),
    semester: z.coerce.number().int().min(1).max(3).optional(),
    advisorScore: z.number().int().min(0).max(100),
}).refine(
    (data) => Boolean(data.trainingPointId || (data.studentId && data.academicYear && data.semester)),
    { message: "Cần truyền trainingPointId hoặc bộ (studentId, academicYear, semester)." }
);

export const reviewRequestSchema = z.object({
    requestId: z.string().uuid(),
    status: z.enum(["APPROVED", "REJECTED"]),
    note: z.string().optional(),
    feedback: z.string().optional(),
});
