import type { Request, Response } from "express";
import * as affairsService from "./affairs.service.ts";
import * as validation from "./affairs.validation.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const gradeTrainingPoint = async (req: Request, res: Response) => {
    try {
        const studentId = req.params.studentId as string;
        const academicYear = req.params.academicYear as string;
        const semester = req.params.semester as string;
        const user = (req as any).user;
        const result = validation.gradeTrainingPointSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu điểm rèn luyện không hợp lệ", errors: result.error.flatten() });
        }

        const point = await affairsService.gradeTrainingPoint(
            studentId,
            academicYear,
            parseInt(semester, 10),
            result.data.score,
            result.data.level,
            user
        );
        return res.status(200).json({ message: "Lưu điểm rèn luyện thành công", data: point });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getStudentTrainingPoints = async (req: Request, res: Response) => {
    try {
        const studentId = req.params.studentId as string;
        const user = (req as any).user;
        const points = await affairsService.getTrainingPoints(studentId, user);
        return res.status(200).json({ message: "Lấy điểm rèn luyện thành công", data: points });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyTrainingPoints = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới có thể xem điểm rèn luyện cá nhân" });
        }

        const points = await affairsService.getTrainingPoints(studentId);
        return res.status(200).json({ message: "Lấy điểm rèn luyện thành công", data: points });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createStudentRequest = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới được tạo đơn yêu cầu" });
        }

        const result = validation.createRequestSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu đơn yêu cầu không hợp lệ", errors: result.error.flatten() });
        }

        const request = await affairsService.createStudentRequest({ studentId, ...result.data });
        return res.status(201).json({ message: "Gửi đơn yêu cầu thành công", data: request });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyRequests = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới có thể xem đơn của mình" });
        }

        const requests = await affairsService.getStudentRequests(studentId);
        return res.status(200).json({ message: "Lấy danh sách đơn yêu cầu thành công", data: requests });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getAllRequests = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const status = req.query.status as string | undefined;
        const requests = await affairsService.getAllStudentRequests(user, status);
        return res.status(200).json({ message: "Lấy danh sách đơn yêu cầu thành công", data: requests });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateStudentRequest = async (req: Request, res: Response) => {
    try {
        const requestId = req.params.requestId as string;
        const user = (req as any).user;
        const result = validation.updateRequestSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu xử lý đơn không hợp lệ", errors: result.error.flatten() });
        }

        const updated = await affairsService.updateStudentRequest(requestId, result.data, user);
        return res.status(200).json({ message: "Cập nhật trạng thái đơn yêu cầu thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
