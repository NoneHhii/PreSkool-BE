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

        if (!positions.includes(req.user.teacher.position)) {
            return res.status(403).json({
                message: `Forbidden: Required position (${positions.join(" or ")})`,
            });
        }

        next();
    };
};
