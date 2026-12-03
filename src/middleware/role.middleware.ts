import type { NextFunction, Response } from "express";
import type { TeacherPosition } from "@prisma/client";
import type { AuthRequest } from "./auth.middleware.ts";

export const requireRole = (
    ...roles: ("ADMIN" | "TEACHER" | "STUDENT")[]
) => {
    return (
        req: AuthRequest,
        res: Response,
        next: NextFunction
    ) => {
        if (!req.user) {
            return res.status(401).json({
                message: "Unauthorized",
            });
        }

        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Forbidden",
            });
        }

        next();
    };
};

/**
 * Middleware checking specific TeacherPosition(s) such as HEAD_OF_DEPARTMENT, VICE_DEAN, DEAN.
 */
export const requireTeacherPosition = (
    ...positions: TeacherPosition[]
) => {
    return (
        req: AuthRequest,
        res: Response,
        next: NextFunction
    ) => {
        if (!req.user) {
            return res.status(401).json({
                message: "Unauthorized",
            });
        }

        if (req.user.role !== "TEACHER" || !req.user.teacher) {
            return res.status(403).json({
                message: "Forbidden: Only teachers with the required position can access this resource",
            });
        }

        const userPositions = req.user.teacher.effectivePositions?.length
            ? req.user.teacher.effectivePositions
            : [req.user.teacher.position];

        if (!userPositions.some((p) => positions.includes(p))) {
            return res.status(403).json({
                message: `Forbidden: Required position (${positions.join(" or ")})`,
            });
        }

        next();
    };
};

/**
 * Blocks write operations when user is an Auditor (read-only).
 */
export const requireNotAuditor = (
    req: AuthRequest,
    res: Response,
    next: NextFunction
) => {
    if (req.user?.isAuditor) {
        return res.status(403).json({
            statusCode: 403,
            errorCode: "AUDITOR_READ_ONLY",
            message: "Tài khoản ở chế độ Auditor chỉ được xem, không có quyền ghi.",
        });
    }
    next();
};

/**
 * Allows ADMIN or TEACHER with specific TeacherPosition(s).
 */
export const requireAdminOrPosition = (
    ...positions: TeacherPosition[]
) => {
    return (
        req: AuthRequest,
        res: Response,
        next: NextFunction
    ) => {
        if (!req.user) {
            return res.status(401).json({
                statusCode: 401,
                errorCode: "UNAUTHORIZED",
                message: "Vui lòng đăng nhập để tiếp tục.",
            });
        }

        if (req.user.role === "ADMIN") {
            return next();
        }

        if (
            req.user.role === "TEACHER" &&
            req.user.teacher &&
            (req.user.teacher.effectivePositions?.length
                ? req.user.teacher.effectivePositions
                : [req.user.teacher.position]
            ).some((p) => positions.includes(p))
        ) {
            return next();
        }

        return res.status(403).json({
            statusCode: 403,
            errorCode: "FORBIDDEN",
            message: `Bạn không có quyền truy cập chức năng này (yêu cầu ADMIN hoặc ${positions.join(", ")}).`,
        });
    };
};
