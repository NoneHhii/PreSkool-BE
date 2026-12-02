import type { Request, Response } from "express";
import * as notificationService from "./notification.service.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const getUnifiedNotifications = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const source = req.query.source as string | undefined;
        const isRead =
            req.query.isRead !== undefined ? req.query.isRead === "true" : undefined;
        const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
        const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

        const data = await notificationService.getUnifiedNotifications(userId, {
            source,
            isRead,
            page,
            limit,
        });
        return res.status(200).json({
            message: "Lấy danh sách thông báo tổng hợp thành công",
            data: {
                notifications: data.items,
                unreadCount: data.unreadCount,
            },
            meta: data.meta,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const markNotificationRead = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const updated = await notificationService.markNotificationRead(userId, req.params.id as string);
        return res.status(200).json({
            message: "Đã đánh dấu thông báo đã đọc",
            data: updated,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};

export const markAllNotificationsRead = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const source = (req.body?.source || req.query.source) as string | undefined;
        const data = await notificationService.markAllNotificationsRead(userId, source);
        return res.status(200).json({
            message: "Đã đánh dấu tất cả thông báo đã đọc",
            data,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
};
