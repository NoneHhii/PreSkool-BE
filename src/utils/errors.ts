import type { Response } from "express";

export class AppError extends Error {
    statusCode: number;
    errorCode: string;
    details?: unknown;

    constructor(statusCode: number, errorCode: string, message: string, details?: unknown) {
        super(message);
        this.statusCode = statusCode;
        this.errorCode = errorCode;
        this.details = details;
        this.name = "AppError";
    }
}

export const handleControllerError = (
    res: Response,
    error: unknown,
    fallbackStatus: number = 400,
    fallbackCode: string = "BAD_REQUEST"
) => {
    if (error instanceof AppError) {
        return res.status(error.statusCode).json({
            statusCode: error.statusCode,
            errorCode: error.errorCode,
            message: error.message,
            ...(error.details !== undefined ? { details: error.details } : {}),
        });
    }

    const message = error instanceof Error ? error.message : "Đã xảy ra lỗi không xác định";
    return res.status(fallbackStatus).json({
        statusCode: fallbackStatus,
        errorCode: fallbackCode,
        message,
    });
};
