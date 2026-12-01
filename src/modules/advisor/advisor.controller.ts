import type { Request, Response } from "express";
import * as advisorService from "./advisor.service.ts";
import * as validation from "./advisor.validation.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const getAdvisedClasses = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const advisorId = user?.teacherId;
        if (user?.role !== "ADMIN" && !advisorId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên cố vấn mới có quyền truy cập" });
        }

        const classes = await advisorService.getAdvisedClasses(advisorId, user?.role);
        return res.status(200).json({ message: "Lấy danh sách lớp chủ nhiệm thành công", data: classes });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getHomeroomStats = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const advisorId = user?.teacherId;
        if (user?.role !== "ADMIN" && !advisorId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên cố vấn mới có quyền truy cập" });
        }

        const homeroomClassId = req.params.homeroomClassId as string;
        const stats = await advisorService.getHomeroomStudentsStats(homeroomClassId, advisorId, user?.role);
        return res.status(200).json({ message: "Lấy thống kê lớp chủ nhiệm thành công", data: stats });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const reviewTrainingPoint = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const advisorId = user?.teacherId;
        if (user?.role !== "ADMIN" && !advisorId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên cố vấn mới có quyền duyệt điểm rèn luyện" });
        }

        const result = validation.reviewTrainingPointSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu không hợp lệ", errors: result.error.flatten() });
        }

        const reviewed = await advisorService.reviewTrainingPoint(
            advisorId || "",
            result.data.trainingPointId,
            result.data.advisorScore,
            user?.role
        );
        return res.status(200).json({ message: "Duyệt điểm rèn luyện thành công", data: reviewed });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const reviewRequest = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const advisorId = user?.teacherId;
        if (user?.role !== "ADMIN" && !advisorId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên cố vấn mới có quyền duyệt đơn" });
        }

        const result = validation.reviewRequestSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu không hợp lệ", errors: result.error.flatten() });
        }

        const reviewed = await advisorService.reviewStudentRequest(
            advisorId || "",
            result.data.requestId,
            result.data.status,
            result.data.note,
            user?.role
        );
        return res.status(200).json({ message: "Xử lý yêu cầu sinh viên thành công", data: reviewed });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
