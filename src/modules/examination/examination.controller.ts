import type { Request, Response } from "express";
import * as examinationService from "./examination.service.ts";
import * as validation from "./examination.validation.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const getExams = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const exams = await examinationService.getExams(user);
        return res.status(200).json({ message: "Lấy danh sách lịch thi thành công", data: exams });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createExam = async (req: Request, res: Response) => {
    try {
        const result = validation.createExamSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu lịch thi không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const exam = await examinationService.createExam(result.data);
        return res.status(201).json({ message: "Tạo lịch thi thành công", data: exam });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const assignRooms = async (req: Request, res: Response) => {
    try {
        const examId = req.params.examId as string;
        const result = validation.assignRoomsSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu phòng thi không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const assignRes = await examinationService.assignRoomsAndStudents(examId, result.data.rooms);
        return res.status(200).json({ message: assignRes.message, data: assignRes });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getClassGrades = async (req: Request, res: Response) => {
    try {
        const classId = req.params.classId as string;
        const user = (req as any).user;
        const data = await examinationService.getClassGrades(classId, user);
        return res.status(200).json({ message: "Lấy bảng điểm lớp học phần thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyGrades = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user?.studentId;
        if (!studentId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ sinh viên mới có thể xem bảng điểm cá nhân",
            });
        }
        const { academicYear, semester } = req.query;
        const data = await examinationService.getMyGrades(studentId, {
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
        });
        return res.status(200).json({ message: "Lấy bảng điểm cá nhân thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const enterGrade = async (req: Request, res: Response) => {
    try {
        const classId = req.params.classId as string;
        const studentId = req.params.studentId as string;
        const teacherId = (req as any).user?.teacherId;
        const result = validation.updateGradeSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Điểm nhập phải nằm trong khoảng 0 - 10",
                errors: result.error.flatten(),
            });
        }

        const grade = await examinationService.enterGrades(classId, studentId, result.data, teacherId);
        return res.status(200).json({ message: "Lưu điểm thành công", data: grade });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const lockClassGrades = async (req: Request, res: Response) => {
    try {
        const classId = req.params.classId as string;
        const teacherId = (req as any).user?.teacherId;
        if (!teacherId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên mới được khóa điểm" });
        }
        const data = await examinationService.lockClassGrades(classId, teacherId);
        return res.status(200).json({ message: `Đã chốt khóa điểm cho ${data.lockedCount} sinh viên`, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const publishClassGrades = async (req: Request, res: Response) => {
    try {
        const classId = req.params.classId as string;
        const data = await examinationService.publishClassGrades(classId);
        return res.status(200).json({ message: `Đã công bố điểm chính thức cho ${data.publishedCount} sinh viên`, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const adminEditGrade = async (req: Request, res: Response) => {
    try {
        const adminUserId = (req as any).user.userId;
        const classId = req.params.classId as string;
        const studentId = req.params.studentId as string;

        const result = validation.adminUpdateGradeSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu sửa điểm không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const grade = await examinationService.adminEditGrades(classId, studentId, result.data, adminUserId);
        return res.status(200).json({ message: "Cập nhật điểm và ghi nhận kiểm toán thành công", data: grade });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createQuestion = async (req: Request, res: Response) => {
    try {
        const result = validation.createQuestionSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });

        const question = await examinationService.createQuestion(result.data);
        return res.status(201).json({ message: "Question added to bank", data: question });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getQuestions = async (req: Request, res: Response) => {
    try {
        const courseId = req.params.courseId as string;
        const questions = await examinationService.getQuestionsByCourse(courseId);
        return res.status(200).json({ message: "Success", data: questions });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const submitRescoreRequest = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới được gửi đơn phúc khảo" });
        }

        const result = validation.submitRescoreRequestSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu đơn phúc khảo không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const request = await examinationService.submitRescoreRequest(studentId, result.data.gradeId, result.data.reason);
        return res.status(201).json({ message: "Đã gửi yêu cầu phúc khảo thành công", data: request });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getRescoreRequests = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const requests = await examinationService.getRescoreRequests(user);
        return res.status(200).json({ message: "Lấy danh sách đơn phúc khảo thành công", data: requests });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const resolveRescoreRequest = async (req: Request, res: Response) => {
    try {
        const requestId = req.params.requestId as string;
        const adminUserId = (req as any).user.userId;
        const result = validation.resolveRescoreRequestSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu xử lý phúc khảo không hợp lệ",
                errors: result.error.flatten(),
            });
        }
        const updated = await examinationService.resolveRescoreRequest(requestId, adminUserId, result.data);
        return res.status(200).json({ message: "Đã xử lý đơn phúc khảo thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateExam = async (req: Request, res: Response) => {
    try {
        const result = validation.updateExamSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật ca thi không hợp lệ", errors: result.error.flatten() });
        const data = await examinationService.updateExam(req.params.examId as string, result.data);
        return res.status(200).json({ message: "Cập nhật lịch thi thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteExam = async (req: Request, res: Response) => {
    try {
        await examinationService.deleteExam(req.params.examId as string);
        return res.status(200).json({ message: "Xóa lịch thi thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getExamSeating = async (req: Request, res: Response) => {
    try {
        const data = await examinationService.getExamSeating(req.params.examId as string, (req as any).user);
        return res.status(200).json({ message: "Lấy sơ đồ phòng thi thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getMyExams = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user?.studentId;
        if (!studentId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới có lịch thi cá nhân" });
        const data = await examinationService.getMyExams(studentId);
        return res.status(200).json({ message: "Lấy lịch thi cá nhân thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateClassWeights = async (req: Request, res: Response) => {
    try {
        const result = validation.updateClassWeightsSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Trọng số điểm không hợp lệ", errors: result.error.flatten() });
        const data = await examinationService.updateClassWeights(req.params.classId as string, result.data, (req as any).user);
        return res.status(200).json({ message: "Cập nhật trọng số điểm thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const batchEnterGrades = async (req: Request, res: Response) => {
    try {
        const result = validation.batchEnterGradeSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu nhập điểm hàng loạt không hợp lệ", errors: result.error.flatten() });
        const data = await examinationService.batchEnterGrades(req.params.classId as string, result.data.records, (req as any).user);
        return res.status(200).json({ message: `Đã lưu điểm cho ${data.savedCount} sinh viên`, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const unlockClassGrades = async (req: Request, res: Response) => {
    try {
        const result = validation.unlockGradesSchema.safeParse(req.body ?? {});
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu mở khóa không hợp lệ", errors: result.error.flatten() });
        const data = await examinationService.unlockClassGrades(req.params.classId as string, result.data.reason);
        return res.status(200).json({ message: `Đã mở khóa ${data.unlockedCount} bản ghi điểm`, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const teacherReviewRescore = async (req: Request, res: Response) => {
    try {
        const teacherId = (req as any).user?.teacherId;
        if (!teacherId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ giảng viên mới được chấm phúc khảo" });
        const result = validation.teacherReviewRescoreSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu chấm phúc khảo không hợp lệ", errors: result.error.flatten() });
        const data = await examinationService.teacherReviewRescoreRequest(req.params.requestId as string, teacherId, result.data);
        return res.status(200).json({ message: "Đã ghi nhận kết quả chấm lại của giảng viên", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
