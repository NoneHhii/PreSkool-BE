import crypto from "crypto";
import prisma from "../../config/prisma.ts";
import { comparePassword } from "../../utils/password.ts";
import {
    generateAccessToken,
    generateRefreshToken,
    verifyRefreshToken,
} from "../../utils/jwt.ts";
import { AppError } from "../../utils/errors.ts";
import { resolveEffectiveTeacherLeadership } from "../../utils/prisma-select.ts";

const hashToken = (token: string) => {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
};

export const login = async (username: string, password: string) => {
    const user = await prisma.user.findFirst({
        where: {
            OR: [{ username }, { email: username }],
        },
        include: {
            profile: true,
            student: {
                include: {
                    major: { select: { id: true, code: true, name: true } },
                    homeroomClass: { select: { id: true, code: true, name: true } },
                },
            },
            teacher: {
                include: {
                    faculty: { select: { id: true, code: true, name: true } },
                    department: { select: { id: true, code: true, name: true } },
                    deanOfFaculty: { select: { id: true, code: true, name: true } },
                    viceDeanOfFaculty: { select: { id: true, code: true, name: true } },
                    headedDepartment: { select: { id: true, code: true, name: true, facultyId: true } },
                },
            },
        },
    });

    if (!user) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Tên đăng nhập hoặc mật khẩu không chính xác.");
    }

    if (user.status !== "ACTIVE") {
        throw new AppError(403, "ACCOUNT_INACTIVE", "Tài khoản đã bị khóa hoặc ngừng hoạt động.");
    }

    const isPasswordValid = await comparePassword(password, user.passwordHash);

    if (!isPasswordValid) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Tên đăng nhập hoặc mật khẩu không chính xác.");
    }

    const payload = {
        userId: user.id,
        role: user.role,
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);
    const refreshTokenHash = hashToken(refreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
        data: {
            tokenHash: refreshTokenHash,
            userId: user.id,
            expiresAt,
        },
    });

    const resolvedTeacher = user.teacher
        ? {
              ...user.teacher,
              ...resolveEffectiveTeacherLeadership(user.teacher),
              faculty: user.teacher.deanOfFaculty ?? user.teacher.viceDeanOfFaculty ?? user.teacher.faculty,
          }
        : null;

    return {
        accessToken,
        refreshToken,
        user: {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role,
            status: user.status,
            profile: user.profile,
            student: user.student,
            teacher: resolvedTeacher,
        },
    };
};

export const refreshAccessToken = async (refreshToken: string) => {
    if (!refreshToken) {
        throw new AppError(400, "REFRESH_TOKEN_REQUIRED", "Thiếu refreshToken.");
    }

    let decoded: { userId: string; role: "ADMIN" | "TEACHER" | "STUDENT" };
    try {
        decoded = verifyRefreshToken(refreshToken);
    } catch {
        throw new AppError(401, "REFRESH_TOKEN_EXPIRED", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: true },
    });

    if (!stored || stored.revokedAt !== null || stored.expiresAt < new Date()) {
        throw new AppError(401, "REFRESH_TOKEN_EXPIRED", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
    }

    if (stored.user.status !== "ACTIVE") {
        throw new AppError(403, "ACCOUNT_INACTIVE", "Tài khoản đã bị khóa hoặc ngừng hoạt động.");
    }

    const payload = {
        userId: stored.user.id,
        role: stored.user.role,
    };

    const newAccessToken = generateAccessToken(payload);
    const newRefreshToken = generateRefreshToken(payload);
    const newHash = hashToken(newRefreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.$transaction([
        prisma.refreshToken.update({
            where: { id: stored.id },
            data: { revokedAt: new Date() },
        }),
        prisma.refreshToken.create({
            data: {
                tokenHash: newHash,
                userId: stored.user.id,
                expiresAt,
            },
        }),
    ]);

    return {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
    };
};

export const logout = async (refreshToken?: string, userId?: string) => {
    if (refreshToken) {
        const tokenHash = hashToken(refreshToken);
        await prisma.refreshToken.updateMany({
            where: { tokenHash, revokedAt: null },
            data: { revokedAt: new Date() },
        });
    } else if (userId) {
        await prisma.refreshToken.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
        });
    }
    return true;
};
