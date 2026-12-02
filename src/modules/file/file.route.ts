import fs from "fs";
import path from "path";
import { Router } from "express";
import prisma from "../../config/prisma.ts";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireNotAuditor } from "../../middleware/role.middleware.ts";
import {
    handleOptionalCourseFileUpload,
    LMS_UPLOAD_DIR,
    persistUploadedFile,
} from "../../config/upload.ts";
import {
    deleteFromCloudinary,
    inferCloudinaryResourceType,
} from "../../config/cloudinary.ts";
import { AppError, handleControllerError } from "../../utils/errors.ts";

const router = Router();

router.use(authenticate);

// Upload tệp (tự động đẩy lên Cloudinary nếu đã cấu hình env, fallback local/tmp)
router.post("/upload", requireNotAuditor, handleOptionalCourseFileUpload, async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "FILE_REQUIRED",
                message: "Vui lòng chọn tệp cần tải lên (field: file).",
            });
        }
        const userId = (req as any).user.userId;
        const scope = (req.body?.scope || req.query.scope || "GENERAL") as string;
        const saved = await persistUploadedFile(req, req.file, userId, scope);
        return res.status(201).json({
            message: "Tải tệp lên hệ thống thành công",
            data: saved,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
});

// Lấy danh sách tệp đã tải lên
router.get("/", async (req, res) => {
    try {
        const user = (req as any).user;
        const scope = req.query.scope as string | undefined;
        const mine = req.query.mine === "true";

        const where: any = {};
        if (scope) where.scope = scope;
        if (user.role !== "ADMIN" || mine) {
            where.uploadedById = user.userId;
        }

        const files = await prisma.uploadedFile.findMany({
            where,
            orderBy: { createdAt: "desc" },
            take: 100,
        });

        return res.status(200).json({
            message: "Lấy danh sách tệp thành công",
            data: files,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
});

// Lấy thông tin / URL của 1 tệp theo ID
router.get("/:id", async (req, res) => {
    try {
        const file = await prisma.uploadedFile.findUnique({
            where: { id: req.params.id as string },
        });
        if (!file) {
            throw new AppError(404, "FILE_NOT_FOUND", "Không tìm thấy tệp.");
        }
        return res.status(200).json({
            message: "Lấy thông tin tệp thành công",
            data: file,
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
});

// Tải xuống / chuyển hướng tới URL Cloudinary hoặc file local
router.get("/:id/download", async (req, res) => {
    try {
        const file = await prisma.uploadedFile.findUnique({
            where: { id: req.params.id as string },
        });
        if (!file) {
            throw new AppError(404, "FILE_NOT_FOUND", "Không tìm thấy tệp.");
        }

        if (file.url.includes("res.cloudinary.com") || (!file.url.includes("/uploads/") && file.url.startsWith("http"))) {
            return res.redirect(302, file.url);
        }

        const localPath = path.join(LMS_UPLOAD_DIR, file.storageKey);
        if (!fs.existsSync(localPath)) {
            throw new AppError(404, "FILE_NOT_FOUND", "Tệp không còn tồn tại trên máy chủ.");
        }
        return res.download(localPath, file.originalName);
    } catch (error) {
        return handleControllerError(res, error);
    }
});

// Xóa tệp (trên Cloudinary hoặc local disk + xóa DB)
router.delete("/:id", requireNotAuditor, async (req, res) => {
    try {
        const user = (req as any).user;
        const file = await prisma.uploadedFile.findUnique({
            where: { id: req.params.id as string },
        });
        if (!file) {
            throw new AppError(404, "FILE_NOT_FOUND", "Không tìm thấy tệp.");
        }
        if (user.role !== "ADMIN" && file.uploadedById !== user.userId) {
            throw new AppError(403, "FORBIDDEN", "Bạn không có quyền xóa tệp của người khác.");
        }

        if (file.url.includes("res.cloudinary.com")) {
            const resourceType = inferCloudinaryResourceType(file.mimeType, file.originalName);
            await deleteFromCloudinary(file.storageKey, resourceType);
        } else {
            const localPath = path.join(LMS_UPLOAD_DIR, file.storageKey);
            if (fs.existsSync(localPath)) {
                fs.unlinkSync(localPath);
            }
        }

        await prisma.uploadedFile.delete({ where: { id: file.id } });
        return res.status(200).json({
            message: "Đã xóa tệp thành công",
            data: { deletedId: file.id },
        });
    } catch (error) {
        return handleControllerError(res, error);
    }
});

export default router;
