import type { Request, Response } from "express";
import * as affairsService from "./affairs.service.ts";
import * as affairsExtensions from "./affairs.extensions.service.ts";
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
            user,
            result.data.note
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

// =============================================================================
// SCHOLARSHIPS, DISCIPLINE & TEACHER EVALUATION CONTROLLERS (CTSV P2)
// =============================================================================
export const listScholarships = async (req: Request, res: Response) => {
    try {
        const academicYear = req.query.academicYear as string | undefined;
        const semester = req.query.semester ? parseInt(req.query.semester as string, 10) : undefined;
        const isActive = req.query.isActive !== undefined ? req.query.isActive === "true" : undefined;
        const data = await affairsExtensions.listScholarships({ academicYear, semester, isActive });
        return res.status(200).json({ message: "Lấy danh sách học bổng thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createScholarship = async (req: Request, res: Response) => {
    try {
        const result = validation.createScholarshipSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu học bổng không hợp lệ", errors: result.error.flatten() });
        }
        const created = await affairsExtensions.createScholarship(result.data);
        return res.status(201).json({ message: "Tạo quỹ học bổng thành công", data: created });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateScholarship = async (req: Request, res: Response) => {
    try {
        const result = validation.updateScholarshipSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật học bổng không hợp lệ", errors: result.error.flatten() });
        }
        const updated = await affairsExtensions.updateScholarship(req.params.id as string, result.data);
        return res.status(200).json({ message: "Cập nhật quỹ học bổng thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getEligibleStudentsForScholarship = async (req: Request, res: Response) => {
    try {
        const data = await affairsExtensions.getEligibleStudentsForScholarship(req.params.id as string);
        return res.status(200).json({ message: "Lấy danh sách sinh viên đủ điều kiện học bổng thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const grantScholarship = async (req: Request, res: Response) => {
    try {
        const result = validation.grantScholarshipSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cấp học bổng không hợp lệ", errors: result.error.flatten() });
        }
        const data = await affairsExtensions.grantScholarship(req.params.id as string, result.data);
        return res.status(201).json({ message: `Đã trao học bổng cho ${data.grantedCount} sinh viên.`, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const listDisciplineRecords = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const studentId = user.role === "STUDENT" ? user.studentId : (req.query.studentId as string | undefined);
        const data = await affairsExtensions.listDisciplineRecords(studentId);
        return res.status(200).json({ message: "Lấy danh sách quyết định kỷ luật thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createDisciplineRecord = async (req: Request, res: Response) => {
    try {
        const result = validation.createDisciplineSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu quyết định kỷ luật không hợp lệ", errors: result.error.flatten() });
        }
        const userId = (req as any).user.userId;
        const created = await affairsExtensions.createDisciplineRecord(result.data, userId);
        return res.status(201).json({ message: "Tạo quyết định kỷ luật thành công", data: created });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteDisciplineRecord = async (req: Request, res: Response) => {
    try {
        const data = await affairsExtensions.deleteDisciplineRecord(req.params.id as string);
        return res.status(200).json({ message: "Xóa quyết định kỷ luật thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const listEvaluationSurveys = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const onlyOpen = user.role === "STUDENT" || req.query.onlyOpen === "true";
        const data = await affairsExtensions.listEvaluationSurveys(onlyOpen);
        return res.status(200).json({ message: "Lấy danh sách đợt khảo sát giảng viên thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createEvaluationSurvey = async (req: Request, res: Response) => {
    try {
        const result = validation.createEvaluationSurveySchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu đợt khảo sát không hợp lệ", errors: result.error.flatten() });
        }
        const created = await affairsExtensions.createEvaluationSurvey(result.data);
        return res.status(201).json({ message: "Tạo đợt khảo sát giảng viên thành công", data: created });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateEvaluationSurvey = async (req: Request, res: Response) => {
    try {
        const result = validation.updateEvaluationSurveySchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật khảo sát không hợp lệ", errors: result.error.flatten() });
        }
        const updated = await affairsExtensions.updateEvaluationSurvey(req.params.id as string, result.data);
        return res.status(200).json({ message: "Cập nhật đợt khảo sát thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const submitEvaluation = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user?.studentId;
        if (!studentId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới được gửi phiếu đánh giá giảng viên." });
        }
        const result = validation.submitEvaluationSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu đánh giá không hợp lệ", errors: result.error.flatten() });
        }
        const created = await affairsExtensions.submitEvaluation(req.params.surveyId as string, studentId, result.data);
        return res.status(201).json({ message: "Gửi đánh giá giảng viên thành công", data: created });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getEvaluationSurveyResults = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const teacherFilter = user.role === "TEACHER" ? user.teacherId : undefined;
        const data = await affairsExtensions.getEvaluationSurveyResults(req.params.surveyId as string, teacherFilter);
        return res.status(200).json({ message: "Lấy kết quả khảo sát giảng viên thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteEvaluationSurvey = async (req: Request, res: Response) => {
    try {
        const data = await affairsExtensions.deleteEvaluationSurvey(req.params.id as string);
        return res.status(200).json({ message: "Đã xóa đợt khảo sát giảng viên thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
