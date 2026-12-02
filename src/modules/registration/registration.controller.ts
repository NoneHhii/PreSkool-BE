import type { Request, Response } from "express";
import * as registrationService from "./registration.service.ts";
import * as validation from "./registration.validation.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const getRegistrationPeriods = async (_req: Request, res: Response) => {
    try {
        const periods = await registrationService.getRegistrationPeriods();
        return res.status(200).json({ message: "Lấy danh sách đợt đăng ký thành công", data: periods });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const createRegistrationPeriod = async (req: Request, res: Response) => {
    try {
        const result = validation.createRegistrationPeriodSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu đợt đăng ký không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const period = await registrationService.createRegistrationPeriod(result.data);
        return res.status(201).json({ message: "Tạo đợt đăng ký thành công", data: period });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updatePeriodStatus = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const result = validation.updateRegistrationPeriodStatusSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Trạng thái không hợp lệ (chấp nhận OPEN hoặc CLOSED)",
                errors: result.error.flatten(),
            });
        }

        const updated = await registrationService.updatePeriodStatus(id, result.data.status);
        return res.status(200).json({ message: "Cập nhật trạng thái đợt đăng ký thành công", data: updated });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const getAvailableClasses = async (req: Request, res: Response) => {
    try {
        const user = (req as any).user;
        const { academicYear, semester, search, courseId } = req.query;
        const data = await registrationService.getAvailableClasses(user, {
            academicYear: academicYear as string | undefined,
            semester: semester ? parseInt(semester as string, 10) : undefined,
            search: search as string | undefined,
            courseId: courseId as string | undefined,
        });
        return res.status(200).json({ message: "Lấy danh sách lớp học phần mở thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const autoEnrollBatch = async (req: Request, res: Response) => {
    try {
        const result = validation.autoEnrollBatchSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu ghi danh hàng loạt không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const enrolled = await registrationService.autoEnrollBatch(result.data.homeroomClassId, result.data.classIds);
        return res.status(200).json({ message: "Ghi danh hàng loạt thành công", data: enrolled });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const enrollStudent = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ sinh viên mới được phép tự đăng ký học phần",
            });
        }

        const parsedBody = validation.enrollClassBodySchema.safeParse(req.body ?? {});
        if (!parsedBody.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu đăng ký học phần không hợp lệ",
                errors: parsedBody.error.flatten(),
            });
        }

        const classId = req.params.classId as string;
        const result = await registrationService.enrollStudent(
            studentId,
            classId,
            false,
            parsedBody.data?.practiceGroupId
        );
        return res.status(201).json({
            message: `Đăng ký lớp ${result.classCode}${result.practiceGroupCode ? ` (${result.practiceGroupCode})` : ""} thành công`,
            data: {
                classId: result.classId,
                practiceGroupId: result.practiceGroupId,
                practiceGroupCode: result.practiceGroupCode,
                enrolledCount: result.enrolledCount,
                currentEnrolledCredits: result.currentEnrolledCredits,
            },
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const switchPracticeGroup = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ sinh viên mới được phép đổi nhóm thực hành",
            });
        }

        const result = validation.switchPracticeGroupSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Mã nhóm thực hành không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const classId = req.params.classId as string;
        const data = await registrationService.switchPracticeGroup(
            studentId,
            classId,
            result.data.practiceGroupId
        );
        return res.status(200).json({
            message: `Đã chuyển sang ${data.practiceGroupName} của lớp ${data.classCode}`,
            data,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const unenrollStudent = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "FORBIDDEN",
                message: "Chỉ sinh viên mới được phép hủy đăng ký học phần",
            });
        }

        const classId = req.params.classId as string;
        const result = await registrationService.unenrollStudent(studentId, classId, false);
        return res.status(200).json({
            message: `Hủy đăng ký lớp ${result.classCode} thành công`,
            data: result,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const updateRegistrationPeriod = async (req: Request, res: Response) => {
    try {
        const result = validation.updateRegistrationPeriodSchema.safeParse(req.body);
        if (!result.success) return res.status(400).json({ statusCode: 400, errorCode: "VALIDATION_ERROR", message: "Dữ liệu cập nhật đợt đăng ký không hợp lệ", errors: result.error.flatten() });
        const data = await registrationService.updateRegistrationPeriod(req.params.id as string, result.data);
        return res.status(200).json({ message: "Cập nhật đợt đăng ký thành công", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const deleteRegistrationPeriod = async (req: Request, res: Response) => {
    try {
        await registrationService.deleteRegistrationPeriod(req.params.id as string);
        return res.status(200).json({ message: "Xóa đợt đăng ký thành công" });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const withdrawCourseOfficial = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới được phép rút học phần" });
        const enforceMinCredits = Boolean(req.body?.enforceMinCredits);
        const data = await registrationService.withdrawCourseOfficial(studentId, req.params.classId as string, enforceMinCredits);
        return res.status(200).json({ message: `Đã rút học phần ${data.classCode} (điểm W)`, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const joinWaitlist = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới được đăng ký hàng chờ" });
        const data = await registrationService.joinWaitlist(studentId, req.params.classId as string);
        return res.status(201).json({ message: `Đã thêm vào danh sách chờ vị trí #${data.waitlistPosition}`, data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const leaveWaitlist = async (req: Request, res: Response) => {
    try {
        const studentId = (req as any).user.studentId;
        if (!studentId) return res.status(403).json({ statusCode: 403, errorCode: "FORBIDDEN", message: "Chỉ sinh viên mới được rời hàng chờ" });
        const data = await registrationService.leaveWaitlist(studentId, req.params.classId as string);
        return res.status(200).json({ message: "Đã rời khỏi danh sách chờ", data });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const manualOverrideEnroll = async (req: Request, res: Response) => {
    try {
        const result = validation.enrollManualOverrideSchema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "VALIDATION_ERROR",
                message: "Dữ liệu ghi danh cưỡng chế không hợp lệ",
                errors: result.error.flatten(),
            });
        }

        const enrolled = await registrationService.enrollStudent(
            result.data.studentId,
            result.data.classId,
            true,
            result.data.practiceGroupId
        );
        return res.status(200).json({ message: "Ghi danh cưỡng chế thành công", data: enrolled });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
