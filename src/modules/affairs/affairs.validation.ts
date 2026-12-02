import { z } from "zod";

export const gradeTrainingPointSchema = z.object({
    score: z.number().int().min(0).max(100),
    level: z.enum(["SELF", "CLASS", "ADVISOR", "FINAL", "CTSV_FINAL"]),
    note: z.string().optional(),
});

export const createRequestSchema = z.object({
    requestType: z.enum([
        "CERTIFICATE",
        "INTERNSHIP_REFERRAL",
        "ID_CARD_REPLACEMENT",
        "TRANSCRIPT",
        "MILITARY_DEFERRAL",
        "LEAVE_OF_ABSENCE",
        "RESERVATION",
        "CLASS_LEAVE",
        "OTHER",
    ]),
    note: z.string().optional(),
    scheduleId: z.string().uuid().optional(),
});

export const updateRequestSchema = z.object({
    status: z.enum(["PENDING", "PROCESSING", "APPROVED", "REJECTED"]),
    feedback: z.string().optional(),
    resultAttachmentUrl: z.string().optional(),
    syncStudentStatus: z.boolean().optional(),
});

export const createScholarshipSchema = z.object({
    code: z.string().min(2).max(50),
    name: z.string().min(2),
    academicYear: z.string().min(4),
    semester: z.coerce.number().int().min(1).max(3),
    amount: z.coerce.number().positive(),
    minGpa: z.coerce.number().min(0).max(4).optional(),
    minTrainingPt: z.coerce.number().min(0).max(100).optional(),
    quota: z.coerce.number().int().positive().optional(),
    isActive: z.boolean().optional(),
});

export const updateScholarshipSchema = createScholarshipSchema.partial();

export const grantScholarshipSchema = z.object({
    studentIds: z.array(z.string().uuid()).min(1),
    amount: z.coerce.number().positive().optional(),
    decisionNo: z.string().optional(),
});

export const createDisciplineSchema = z.object({
    studentId: z.string().uuid(),
    academicYear: z.string().min(4),
    semester: z.coerce.number().int().min(1).max(3),
    level: z.enum(["REPRIMAND", "WARNING", "SUSPENSION", "EXPULSION"]),
    decisionNumber: z.string().min(2),
    effectiveDate: z.string().min(4),
    reason: z.string().min(3),
});

export const createEvaluationSurveySchema = z.object({
    academicYear: z.string().min(4),
    semester: z.coerce.number().int().min(1).max(3),
    title: z.string().min(3),
    isOpen: z.boolean().optional(),
    questions: z.array(
        z.object({
            id: z.string().optional(),
            question: z.string().min(2),
            maxScore: z.number().int().min(1).max(10).optional(),
        })
    ).min(1),
});

export const updateEvaluationSurveySchema = createEvaluationSurveySchema.partial();

export const submitEvaluationSchema = z.object({
    classId: z.string().uuid(),
    ratings: z.record(z.string(), z.number().min(1).max(10)),
    comment: z.string().optional(),
});
