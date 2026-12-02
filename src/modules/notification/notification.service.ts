import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";

export const createNotification = async (data: {
    userId: string;
    source: string;
    title: string;
    content: string;
    linkTab?: string;
    refId?: string;
}) => {
    return prisma.unifiedNotification.create({
        data: {
            userId: data.userId,
            source: data.source,
            title: data.title,
            content: data.content,
            linkTab: data.linkTab ?? null,
            refId: data.refId ?? null,
        },
    });
};

export const getUnifiedNotifications = async (
    userId: string,
    query: { source?: string; isRead?: boolean; page?: number; limit?: number }
) => {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { userId };
    if (query.source) where.source = query.source;
    if (query.isRead !== undefined) where.isRead = query.isRead;

    const [items, total, unreadCount] = await Promise.all([
        prisma.unifiedNotification.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.unifiedNotification.count({ where }),
        prisma.unifiedNotification.count({ where: { userId, isRead: false } }),
    ]);

    return {
        items,
        unreadCount,
        meta: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        },
    };
};

export const markNotificationRead = async (userId: string, id: string) => {
    const existing = await prisma.unifiedNotification.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Không tìm thấy thông báo.");
    if (existing.userId !== userId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không có quyền thao tác thông báo của người khác.");
    }
    return prisma.unifiedNotification.update({
        where: { id },
        data: { isRead: true },
    });
};

export const markAllNotificationsRead = async (userId: string, source?: string) => {
    const where: any = { userId, isRead: false };
    if (source) where.source = source;
    const res = await prisma.unifiedNotification.updateMany({
        where,
        data: { isRead: true },
    });
    return { updatedCount: res.count };
};
