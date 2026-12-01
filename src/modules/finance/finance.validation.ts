import { z } from "zod";

export const createTuitionConfigSchema = z.object({
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    majorId: z.string().uuid().nullable().optional(),
    cohort: z.string().nullable().optional(),
    pricePerCredit: z.number().positive("Đơn giá tín chỉ phải lớn hơn 0"),
});

export const updateTuitionConfigSchema = z.object({
    pricePerCredit: z.number().positive("Đơn giá tín chỉ phải lớn hơn 0").optional(),
    majorId: z.string().uuid().nullable().optional(),
    cohort: z.string().nullable().optional(),
});

export const extraFeeSchema = z.object({
    name: z.string().min(1),
    amount: z.number().positive(),
    type: z.enum(["HEALTH_INSURANCE", "LIBRARY", "EXAM_RETAKE", "OTHER"]).optional(),
});

export const generateInvoiceSchema = z.object({
    studentId: z.string().uuid(),
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    dueDate: z.string().min(4),
    extraFees: z.array(extraFeeSchema).optional(),
});

export const generateBatchInvoiceSchema = z.object({
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    dueDate: z.string().min(4),
    cohort: z.string().optional(),
    majorId: z.string().uuid().optional(),
    extraFees: z.array(extraFeeSchema).optional(),
});

export const processPaymentSchema = z.object({
    invoiceId: z.string().uuid(),
    amount: z.number().positive("Số tiền thanh toán phải lớn hơn 0"),
    paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "VNPAY", "MOMO"]),
    transactionRef: z.string().optional(),
});
