import { z } from "zod";

export const createRegistrationPeriodSchema = z.object({
    name: z.string().min(2, "Tên đợt đăng ký không hợp lệ"),
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    startTime: z.string().datetime(),
    endTime: z.string().datetime(),
    minCredits: z.number().int().min(0).default(12),
    maxCredits: z.number().int().min(1).default(24),
    type: z.enum(["NORMAL", "RETAKE", "ADJUSTMENT"]).default("NORMAL"),
});

export const updateRegistrationPeriodStatusSchema = z.object({
    status: z.enum(["OPEN", "CLOSED"]),
});

export const autoEnrollBatchSchema = z.object({
    homeroomClassId: z.string().uuid(),
    classIds: z.array(z.string().uuid()).min(1),
});

export const enrollManualOverrideSchema = z.object({
    studentId: z.string().uuid(),
    classId: z.string().uuid(),
    practiceGroupId: z.string().uuid().optional(),
    reason: z.string().optional(),
});

export const enrollClassBodySchema = z.object({
    practiceGroupId: z.string().uuid("Mã nhóm thực hành không hợp lệ").optional(),
});

export const switchPracticeGroupSchema = z.object({
    practiceGroupId: z.string().uuid("Vui lòng chọn nhóm thực hành hợp lệ"),
});
