import type { Request, Response } from "express";
import * as financeService from "./finance.service.ts";
import * as validation from "./finance.validation.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const getTuitionConfigs = async (req: Request, res: Response) => {
    try {
        const { academicYear, semester, cohort, majorId } = req.query;
        const configs = await financeService.getTuitionConfigs({
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
            cohort: cohort as string | undefined,
            majorId: majorId as string | undefined,
        });
        return res.status(200).json({ message: "Lấy danh sách cấu hình học phí thành công", data: configs });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createTuitionConfig = async (req: Request, res: Response) => {
    try {
        const result = validation.createTuitionConfigSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu cấu hình học phí không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const config = await financeService.createTuitionConfig(result.data);
        return res.status(201).json({ message: "Tạo cấu hình học phí thành công", data: config });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateTuitionConfig = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.updateTuitionConfigSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu cập nhật cấu hình không hợp lệ",
                errors: result.error.flatten(),
            });
        }
        const updated = await financeService.updateTuitionConfig(id, result.data);
        return res.status(200).json({ message: "Cập nhật cấu hình học phí thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteTuitionConfig = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        await financeService.deleteTuitionConfig(id);
        return res.status(200).json({ message: "Xóa cấu hình học phí thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const generateInvoice = async (req: Request, res: Response) => {
    try {
        const result = validation.generateInvoiceSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu phát hành hóa đơn không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const outcome = await financeService.generateInvoice(result.data);
        return res.status(outcome.action === "CREATED" ? 201 : 200).json({
            message: outcome.action === "CREATED" ? "Phát hành hóa đơn học phí thành công" : "Đã cập nhật lại hóa đơn theo tín chỉ mới nhất",
            data: outcome.invoice,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const generateBatchInvoices = async (req: Request, res: Response) => {
    try {
        const result = validation.generateBatchInvoiceSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu phát hành hóa đơn hàng loạt không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const data = await financeService.generateBatchInvoices(result.data);
        return res.status(200).json({
            message: `Đã xử lý phát hành hóa đơn hàng loạt: ${data.generatedCount} mới, ${data.updatedCount} cập nhật, ${data.skippedCount} bỏ qua`,
            data,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getInvoices = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const { studentId, academicYear, semester, status, cohort, majorId } = req.query;
        const invoices = await financeService.getInvoices(user, {
            studentId: studentId as string | undefined,
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
            status: status as string | undefined,
            cohort: cohort as string | undefined,
            majorId: majorId as string | undefined,
        });
        return res.status(200).json({ message: "Lấy danh sách hóa đơn thành công", data: invoices });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyInvoices = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ sinh viên mới có thể xem hóa đơn cá nhân",
            });
        }

        const invoices = await financeService.getInvoicesByStudent(studentId);
        return res.status(200).json({ message: "Lấy danh sách hóa đơn thành công", data: invoices });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const processPayment = async (req: Request, res: Response) => {
    try {
        const result = validation.processPaymentSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu thanh toán không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const user = (req as any).user;
        const paymentResult = await financeService.processPayment(result.data, user);
        return res.status(200).json({
            message: "Thanh toán học phí thành công",
            data: paymentResult,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createStudentPaymentIntent = async (req: Request, res: Response) => {
    try {
        const result = validation.studentPaymentIntentSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu yêu cầu thanh toán không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const user = (req as any).user;
        const intentResult = await financeService.createStudentPaymentIntent(result.data, user);
        return res.status(201).json({
            message: "Đã ghi nhận lệnh thanh toán chờ đối soát tài chính.",
            data: intentResult,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const listPolicyExemptions = async (req: Request, res: Response) => {
    try {
        const onlyActive = req.query.onlyActive === "true";
        const data = await financeService.listPolicyExemptions(onlyActive);
        return res.status(200).json({ message: "Lấy danh sách chính sách miễn giảm thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createPolicyExemption = async (req: Request, res: Response) => {
    try {
        const result = validation.createPolicyExemptionSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu chính sách miễn giảm không hợp lệ", errors: result.error.flatten() });
        }
        const created = await financeService.createPolicyExemption(result.data);
        return res.status(201).json({ message: "Tạo chính sách miễn giảm thành công", data: created });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updatePolicyExemption = async (req: Request, res: Response) => {
    try {
        const result = validation.updatePolicyExemptionSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật chính sách không hợp lệ", errors: result.error.flatten() });
        }
        const updated = await financeService.updatePolicyExemption(req.params.id as string, result.data);
        return res.status(200).json({ message: "Cập nhật chính sách miễn giảm thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deletePolicyExemption = async (req: Request, res: Response) => {
    try {
        const data = await financeService.deletePolicyExemption(req.params.id as string);
        return res.status(200).json({ message: "Xóa chính sách miễn giảm thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const syncInvoiceCredits = async (req: Request, res: Response) => {
    try {
        const data = await financeService.syncInvoiceCredits(req.params.invoiceId as string);
        return res.status(200).json({ message: "Đồng bộ tín chỉ và học phí hóa đơn thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const listPayments = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const data = await financeService.listPayments(
            {
                status: req.query.status as string | undefined,
                studentId: req.query.studentId as string | undefined,
                invoiceId: req.query.invoiceId as string | undefined,
            },
            user
        );
        return res.status(200).json({ message: "Lấy danh sách giao dịch thanh toán thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const confirmPayment = async (req: Request, res: Response) => {
    try {
        const adminUserId = (req as any).user.userId;
        const data = await financeService.confirmPayment(req.params.paymentId as string, adminUserId);
        return res.status(200).json({ message: "Xác nhận giao dịch thanh toán thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const rejectPayment = async (req: Request, res: Response) => {
    try {
        const result = validation.rejectPaymentSchema.safeParse(req.body || {});
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu từ chối thanh toán không hợp lệ", errors: result.error.flatten() });
        }
        const adminUserId = (req as any).user.userId;
        const data = await financeService.rejectPayment(req.params.paymentId as string, result.data.reason, adminUserId);
        return res.status(200).json({ message: "Từ chối giao dịch thanh toán thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getPaymentReceipt = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const data = await financeService.getPaymentReceipt(req.params.paymentId as string, user);
        return res.status(200).json({ message: "Lấy biên lai thanh toán thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
