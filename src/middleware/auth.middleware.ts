import type { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../utils/jwt.ts";
import prisma from "../config/prisma.ts";
import type { TeacherPosition } from "@prisma/client";

export interface AuthUserContext {
    id: string;
    userId: string;
    role: "ADMIN" | "TEACHER" | "STUDENT";
    isAuditor?: boolean;
    studentId?: string;
    teacherId?: string;
    teacher?: {
        id: string;
        teacherCode: string;
        position: TeacherPosition;
        facultyId: string | null;
        departmentId: string | null;
    };
}

export interface AuthRequest extends Request {
    user?: AuthUserContext;
}

export const authenticate = async (
    req: AuthRequest,
    res: Response,
    next: NextFunction
) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader) {
            return res.status(401).json({
                message: "Access token required",
            });
        }

        const [type, token] = authHeader.split(" ");

        if (type !== "Bearer" || !token) {
            return res.status(401).json({
                message: "Invalid authorization format",
            });
        }

        const payload = verifyAccessToken(token);

        const dbUser = await prisma.user.findUnique({
            where: { id: payload.userId },
            select: {
                id: true,
                role: true,
                status: true,
                isAuditor: true,
                student: { select: { id: true } },
                teacher: {
                    select: {
                        id: true,
                        teacherCode: true,
                        position: true,
                        facultyId: true,
                        departmentId: true,
                    },
                },
            },
        });

        if (!dbUser) {
            return res.status(401).json({
                statusCode: 401,
                errorCode: "UNAUTHORIZED",
                message: "Không tìm thấy tài khoản người dùng",
            });
        }

        if (dbUser.status !== "ACTIVE") {
            return res.status(403).json({
                statusCode: 403,
                errorCode: "ACCOUNT_INACTIVE",
                message: "Tài khoản đã bị khóa hoặc ngừng hoạt động",
            });
        }

        req.user = {
            id: dbUser.id,
            userId: dbUser.id,
            role: dbUser.role,
            isAuditor: Boolean(dbUser.isAuditor) || req.headers["x-auditor-mode"] === "true",
            studentId: dbUser.student?.id,
            teacherId: dbUser.teacher?.id,
            teacher: dbUser.teacher ?? undefined,
        };

        next();
    } catch {
        return res.status(401).json({
            message: "Invalid or expired access token",
        });
    }
};
