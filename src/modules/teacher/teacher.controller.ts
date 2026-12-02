import type { Request, Response } from "express";
import * as teacherService from "./teacher.service.ts";
import * as validation from "./teacher.validation.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const getMySchedule = async (req: Request, res: Response) => {
    try {
        const teacherId = (req as any).user.teacherId;
        if (!teacherId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên mới có thể xem lịch giảng dạy." });
        
        const startDate = req.query.startDate as string;
        const endDate = req.query.endDate as string;
        const includeTentative = req.query.includeTentative === "true";

        const schedule = await teacherService.getMySchedule(teacherId, startDate, endDate, includeTentative);
        return res.status(200).json({ message: "Lấy lịch giảng dạy thành công", data: schedule });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getAssignedClasses = async (req: Request, res: Response) => {
    try {
        const teacherId = (req as any).user.teacherId;
        if (!teacherId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên mới có thể thực hiện thao tác này." });

        const classes = await teacherService.getAssignedClasses(teacherId);
        return res.status(200).json({ message: "Lấy danh sách lớp được phân công thành công", data: classes });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getClassRoster = async (req: Request, res: Response) => {
    try {
        const classId = req.params.classId as string;
        const roster = await teacherService.getClassRoster(classId);
        return res.status(200).json({ message: "Lấy danh sách sinh viên lớp học phần thành công", data: roster });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const submitRescheduleRequest = async (req: Request, res: Response) => {
    try {
        const teacherId = (req as any).user.teacherId;
        if (!teacherId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên mới có thể gửi yêu cầu dời lịch." });

        const result = validation.rescheduleRequestSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu đề xuất dời lịch không hợp lệ.", errors: result.error.flatten() });

        const request = await teacherService.createRescheduleRequest(teacherId, result.data);
        return res.status(201).json({ message: "Đã gửi yêu cầu dời lịch / dạy bù.", data: request });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyRescheduleRequests = async (req: Request, res: Response) => {
    try {
        const teacherId = (req as any).user.teacherId;
        if (!teacherId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên mới có thể xem yêu cầu dời lịch." });

        const requests = await teacherService.getMyRescheduleRequests(teacherId);
        return res.status(200).json({ message: "Lấy danh sách yêu cầu dời lịch thành công", data: requests });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const performRollCall = async (req: Request, res: Response) => {
    try {
        const result = validation.rollCallSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu điểm danh không hợp lệ.", errors: result.error.flatten() });

        const teacherId = (req as any).user?.teacherId;
        const attendance = await teacherService.rollCall(result.data.scheduleId, result.data.attendances, teacherId);
        return res.status(200).json({ message: "Lưu điểm danh thành công", data: attendance });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const submitTeachingLog = async (req: Request, res: Response) => {
    try {
        const result = validation.teachingLogSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu sổ đầu bài không hợp lệ.", errors: result.error.flatten() });

        const log = await teacherService.saveTeachingLog(result.data.scheduleId, result.data.content, result.data.remarks);
        return res.status(200).json({ message: "Lưu nhật ký giảng dạy thành công", data: log });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getAbsenceWarning = async (req: Request, res: Response) => {
    try {
        const classId = req.params.classId as string;
        const stats = await teacherService.getStudentAbsenceStats(classId);
        return res.status(200).json({ message: "Lấy cảnh báo vắng học thành công", data: stats });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
